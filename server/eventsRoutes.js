import { formatGuestPublicProfile } from './db.js';
import { getAllEventPhases } from './gamificationDb.js';
import {
  POINT_RULES,
  PointsError,
  awardMissionPoints,
  giftCoinsToGuest,
  spendCoins,
} from './pointsEngine.js';
import {
  directPickBlindBoxTarget,
  getBlindBoxArenaPayload,
  lockCurrentBlindBoxTarget,
  openOrRerollBlindBox,
  purchaseTagFilterForBlindBox,
} from './blindBoxAuction.js';
import { registerAdminEventsRoutes } from './adminEventsRoutes.js';
import { registerDetectiveAndFortuneRoutes } from './detectiveRoutes.js';
import {
  SecretSantaError,
  getAssignmentForGiver,
  listAllDecryptedAssignments,
} from './secretSanta.js';

const VALID_CARD_THEMES = new Set(['warm_pine', 'crimson_wax', 'golden_star']);

function safeParseArray(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(String(raw));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function computeFortuneCommentary(pct, sharedCount) {
  if (sharedCount >= 3 || pct >= 60) {
    return 'Tâm đầu ý hợp hiếm có — Santa này gần như đọc được suy nghĩ của bạn!';
  }
  if (sharedCount === 2 || pct >= 35) {
    return 'Duyên ngầm đồng điệu — Hai người có chung tần số thú vị bất ngờ!';
  }
  if (sharedCount === 1) {
    return 'Một điểm chạm tinh tế — Có đúng 1 sở thích giao thoa làm chìa khóa phá án!';
  }
  return 'Trái dấu hút nhau (0 sở thích trùng) — Manh mối vàng để loại trừ những người giống hệt bạn!';
}

/**
 * Tìm bản ghi của Santa đang tặng quà cho recipientId (chỉ xử lý nội bộ trên server, tuyệt đối không lộ tên Santa).
 */
function findIncomingSantaRow(db, cryptoCtx, recipientId) {
  const all = listAllDecryptedAssignments(db, cryptoCtx);
  const match = all.find((a) => Number(a.recipientId) === Number(recipientId));
  if (!match) return null;
  const row = db
    .prepare('SELECT * FROM guests WHERE id = ? AND active = 1')
    .get(Number(match.giverId));
  return row ? { ...row } : null;
}

function getOrCreateDetectiveRow(db, recipientId) {
  let row = db
    .prepare('SELECT * FROM santa_detective WHERE recipient_id = ?')
    .get(recipientId);
  if (!row) {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO santa_detective (
        recipient_id, fortune_drawn, unlocked_tags_json, unlocked_dislikes,
        suspect1_id, suspect2_id, guessed_at, scored_xp, updated_at
      ) VALUES (?, 0, '[]', 0, NULL, NULL, NULL, NULL, ?)`
    ).run(recipientId, now);
    row = db
      .prepare('SELECT * FROM santa_detective WHERE recipient_id = ?')
      .get(recipientId);
  }
  return { ...row };
}

/**
 * Tổng hợp toàn bộ dữ liệu Chuỗi Sự Kiện cho người chơi đang đăng nhập (gắn vào /api/me).
 */
export function buildMyEventsBundle(db, cryptoCtx, guestRow) {
  const guestId = Number(guestRow.id);
  const phases = getAllEventPhases(db);
  const myProfile = formatGuestPublicProfile(guestRow);

  // 1. Sàn Túi Mù & Đấu Giá
  const arena = getBlindBoxArenaPayload(db, cryptoCtx, guestId);

  // 2. Đơn đặt nước Santa đặt cho người nhận của mình + Thông báo ly VIP người nhận được hưởng
  const myDrinkOrderRow = db
    .prepare('SELECT * FROM drink_orders WHERE giver_id = ?')
    .get(guestId);
  const myDrinkOrder = myDrinkOrderRow
    ? {
        drinkName: String(myDrinkOrderRow.drink_name),
        sugarLevel: String(myDrinkOrderRow.sugar_level),
        iceLevel: String(myDrinkOrderRow.ice_level),
        toppingNote: String(myDrinkOrderRow.topping_note || ''),
        cupMessage: String(myDrinkOrderRow.cup_message || ''),
        isVip: Boolean(myDrinkOrderRow.is_vip),
        updatedAt: String(myDrinkOrderRow.updated_at),
      }
    : null;

  const incomingDrinkRow = db
    .prepare('SELECT is_vip FROM drink_orders WHERE recipient_id = ?')
    .get(guestId);
  const incomingDrink = incomingDrinkRow
    ? { hasOrder: true, isVip: Boolean(incomingDrinkRow.is_vip) }
    : { hasOrder: false, isVip: false };

  // 3. Thiệp hai chiều: Santa -> Người nhận & Người nhận -> Santa (-25 Xu, bảo mật tuyệt đối giver_id đối với Người nhận!)
  const formatWhisperRow = (w) => ({
    id: Number(w.id),
    cardTheme: String(w.card_theme),
    alias: String(w.alias),
    message: String(w.message),
    isPublic: Boolean(w.is_public),
    replyMessage: String(w.reply_message || ''),
    repliedAt: w.replied_at ? String(w.replied_at) : null,
    createdAt: String(w.created_at),
  });

  const sentWhispers = db
    .prepare(
      "SELECT id, card_theme, alias, message, is_public, reply_message, replied_at, created_at FROM secret_whispers WHERE giver_id = ? AND direction = 'santa_to_recipient' ORDER BY id DESC"
    )
    .all(guestId)
    .map(formatWhisperRow);

  const inboxWhispers = db
    .prepare(
      "SELECT id, card_theme, alias, message, is_public, reply_message, replied_at, created_at FROM secret_whispers WHERE recipient_id = ? AND direction = 'santa_to_recipient' ORDER BY id DESC"
    )
    .all(guestId)
    .map(formatWhisperRow);

  const lettersToMySanta = db
    .prepare(
      "SELECT id, card_theme, alias, message, is_public, reply_message, replied_at, created_at FROM secret_whispers WHERE recipient_id = ? AND direction = 'recipient_to_santa' ORDER BY id DESC"
    )
    .all(guestId)
    .map(formatWhisperRow);

  const lettersFromMyRecipient = db
    .prepare(
      `SELECT w.id, w.card_theme, w.alias, w.message, w.is_public, w.reply_message, w.replied_at, w.created_at, g.name AS sender_name
       FROM secret_whispers w
       JOIN guests g ON g.id = w.recipient_id
       WHERE w.giver_id = ? AND w.direction = 'recipient_to_santa'
       ORDER BY w.id DESC`
    )
    .all(guestId)
    .map((w) => ({
      ...formatWhisperRow(w),
      senderName: String(w.sender_name || ''),
    }));

  // 4. Quẻ Bói Hợp Cạ & Thám Tử Đoán Santa
  const santaRow = findIncomingSantaRow(db, cryptoCtx, guestId);
  const detRow = getOrCreateDetectiveRow(db, guestId);
  const hasIncomingSanta = Boolean(santaRow);

  let fortunePayload = null;
  let remainingHiddenTagsCount = 0;
  let santaDislikesText = null;

  if (santaRow) {
    const santaProfile = formatGuestPublicProfile(santaRow);
    const myTagSet = new Set(myProfile.hobbiesTags);
    const sharedTags = santaProfile.hobbiesTags.filter((t) => myTagSet.has(t));
    const unsharedSantaTags = santaProfile.hobbiesTags.filter(
      (t) => !myTagSet.has(t)
    );
    const unlockedTags = safeParseArray(detRow.unlocked_tags_json).map(String);
    const validUnlocked = unlockedTags.filter((t) =>
      unsharedSantaTags.includes(t)
    );
    remainingHiddenTagsCount = Math.max(
      0,
      unsharedSantaTags.length - validUnlocked.length
    );

    if (detRow.fortune_drawn) {
      const denom = Math.max(
        1,
        new Set([...myProfile.hobbiesTags, ...santaProfile.hobbiesTags]).size
      );
      const compatibilityPct = Math.min(
        99,
        Math.round((sharedTags.length / denom) * 100)
      );
      fortunePayload = {
        compatibilityPct,
        sharedTags,
        santaTotalHobbiesCount: santaProfile.hobbiesTags.length,
        commentary: computeFortuneCommentary(
          compatibilityPct,
          sharedTags.length
        ),
      };
    }

    if (detRow.unlocked_dislikes) {
      santaDislikesText =
        santaProfile.dislikes || 'Santa này chưa ghi mục điều không thích.';
    }
  }

  // Khi cổng Đoán Santa đang mở (hoặc đã chấm điểm), mở Sổ tay sở thích 38 đồng nghiệp để đối chiếu
  const guessPhaseOpenOrScored =
    phases.guess_santa?.status === 'open' ||
    Boolean(phases.guess_santa?.config?.scored);
  const suspectDirectory = guessPhaseOpenOrScored
    ? db
        .prepare(
          'SELECT id, name, nickname, hobbies_tags_json, dislikes FROM guests WHERE active = 1 AND id != ? ORDER BY id ASC'
        )
        .all(guestId)
        .map((r) => ({
          id: Number(r.id),
          name: String(r.name),
          nickname: String(r.nickname || ''),
          hobbiesTags: safeParseArray(r.hobbies_tags_json).map(String),
          dislikes: detRow.unlocked_dislikes ? String(r.dislikes || '') : undefined,
        }))
    : [];

  return {
    phases,
    arena,
    drinkOrder: {
      open: phases.drink_order?.status === 'open',
      shopName: String(phases.drink_order?.config?.shopName || ''),
      menuItems: Array.isArray(phases.drink_order?.config?.menuItems)
        ? phases.drink_order.config.menuItems.map(String)
        : [],
      vipUpgradeCost: POINT_RULES.COST_VIP_DRINK_UPGRADE,
      myOrder: myDrinkOrder,
      incomingDrink,
    },
    whispers: {
      open: phases.secret_whisper?.status === 'open',
      hasIncomingSanta,
      messageToSantaCost: POINT_RULES.COST_MESSAGE_TO_SANTA,
      sent: sentWhispers,
      inbox: inboxWhispers,
      lettersToMySanta,
      lettersFromMyRecipient,
    },
    detective: {
      fortuneOpen: phases.fortune_match?.status === 'open',
      guessOpen: phases.guess_santa?.status === 'open',
      scored: Boolean(phases.guess_santa?.config?.scored),
      hasIncomingSanta,
      fortuneDrawn: Boolean(detRow.fortune_drawn),
      fortune: fortunePayload,
      unlockedExtraTags: safeParseArray(detRow.unlocked_tags_json).map(String),
      remainingHiddenTagsCount,
      unlockedDislikes: Boolean(detRow.unlocked_dislikes),
      santaDislikesText,
      tagHintCost: POINT_RULES.COST_DETECTIVE_TAG,
      dislikesHintCost: POINT_RULES.COST_DETECTIVE_DISLIKES,
      radarCost: POINT_RULES.COST_DETECTIVE_RADAR,
      radarBatchSize: POINT_RULES.DETECTIVE_RADAR_BATCH,
      radarUses: Number(detRow.radar_uses || 0),
      radarMaxUses: POINT_RULES.DETECTIVE_RADAR_MAX_USES,
      eliminatedIds: safeParseArray(detRow.eliminated_ids_json).map(Number),
      suspect1Id: detRow.suspect1_id ? Number(detRow.suspect1_id) : null,
      suspect2Id: detRow.suspect2_id ? Number(detRow.suspect2_id) : null,
      scoredXp:
        detRow.scored_xp !== null && detRow.scored_xp !== undefined
          ? Number(detRow.scored_xp)
          : null,
      suspectDirectory,
    },
  };
}

/**
 * Đăng ký toàn bộ route API cho Chuỗi Sự Kiện Người Chơi và Trung Tâm Điều Phối Admin.
 */
export function registerGamificationRoutes({
  app,
  db,
  cryptoCtx,
  requireGuest,
  requireAdmin,
  buildMePayload,
  getPublicHints,
}) {
  function refreshGuestPayload(guestId) {
    const row = db.prepare('SELECT * FROM guests WHERE id = ?').get(guestId);
    return buildMePayload(row);
  }

  function handleDomainError(err, res) {
    if (err instanceof SecretSantaError || err instanceof PointsError) {
      return res.status(err.status).json({ error: err.message });
    }
    throw err;
  }

  // --- Sàn Túi Mù, Đấu Giá Kín & Chọn Bù ---
  app.post('/api/events/blind-box/filter', requireGuest, (req, res) => {
    try {
      const result = purchaseTagFilterForBlindBox(
        db,
        cryptoCtx,
        req.guest.id,
        req.body?.tag
      );
      return res.json({
        ...refreshGuestPayload(req.guest.id),
        filterResult: result,
      });
    } catch (err) {
      return handleDomainError(err, res);
    }
  });

  app.post('/api/events/blind-box/open', requireGuest, (req, res) => {
    try {
      openOrRerollBlindBox(db, cryptoCtx, req.guest.id, {
        slotIndex: req.body?.slotIndex,
        isReroll: Boolean(req.body?.isReroll),
        activeFilterTags: Array.isArray(req.body?.activeFilterTags)
          ? req.body.activeFilterTags
          : [],
      });
      return res.json(refreshGuestPayload(req.guest.id));
    } catch (err) {
      return handleDomainError(err, res);
    }
  });

  app.post('/api/events/blind-box/lock', requireGuest, (req, res) => {
    try {
      lockCurrentBlindBoxTarget(db, cryptoCtx, req.guest.id);
      return res.json(refreshGuestPayload(req.guest.id));
    } catch (err) {
      return handleDomainError(err, res);
    }
  });

  app.post('/api/events/blind-box/direct-pick', requireGuest, (req, res) => {
    try {
      directPickBlindBoxTarget(db, cryptoCtx, req.guest.id, {
        recipientId: req.body?.recipientId,
        slotIndex: req.body?.slotIndex,
      });
      return res.json(refreshGuestPayload(req.guest.id));
    } catch (err) {
      return handleDomainError(err, res);
    }
  });

  app.post('/api/events/gift-coins', requireGuest, (req, res) => {
    try {
      const giftResult = giftCoinsToGuest(db, {
        senderId: req.guest.id,
        recipientId: req.body?.recipientId,
        amount: req.body?.amount,
        isAnonymous: Boolean(req.body?.isAnonymous),
        message: req.body?.message,
      });
      return res.json({
        ...refreshGuestPayload(req.guest.id),
        giftResult,
      });
    } catch (err) {
      return handleDomainError(err, res);
    }
  });

  // --- Event 3: Đặt Nước Hợp Gu Cho Người Nhận Bí Mật ---
  app.post('/api/events/drink-order', requireGuest, (req, res) => {
    const phases = getAllEventPhases(db);
    if (phases.drink_order?.status !== 'open') {
      return res.status(403).json({
        error: 'Cổng Event Đặt Nước hiện chưa mở hoặc đã chốt đơn.',
      });
    }
    const assignment = getAssignmentForGiver(db, cryptoCtx, req.guest.id);
    if (!assignment) {
      return res.status(409).json({
        error: 'Bạn cần có Người nhận Secret Santa chính thức trước khi đặt nước.',
      });
    }

    const menuItems = Array.isArray(phases.drink_order?.config?.menuItems)
      ? phases.drink_order.config.menuItems.map(String)
      : [];
    const drinkName = String(req.body?.drinkName ?? '').trim().slice(0, 120);
    if (!drinkName) {
      return res.status(400).json({ error: 'Vui lòng chọn một món nước trong menu.' });
    }
    if (menuItems.length > 0 && !menuItems.includes(drinkName)) {
      return res.status(400).json({
        error: 'Món nước đã chọn không nằm trong danh sách Menu của BTC.',
      });
    }

    const sugarLevel =
      String(req.body?.sugarLevel ?? '50% đường').trim().slice(0, 40) ||
      '50% đường';
    const iceLevel =
      String(req.body?.iceLevel ?? 'Đá bình thường').trim().slice(0, 40) ||
      'Đá bình thường';
    const toppingNote = String(req.body?.toppingNote ?? '').trim().slice(0, 160);
    const cupMessage = String(req.body?.cupMessage ?? '').trim().slice(0, 200);
    const requestVip = Boolean(req.body?.upgradeVip);
    const now = new Date().toISOString();

    try {
      db.exec('BEGIN IMMEDIATE');
      try {
        const existingOrd = db
          .prepare('SELECT is_vip FROM drink_orders WHERE giver_id = ?')
          .get(req.guest.id);
        const alreadyVip = Boolean(existingOrd?.is_vip);
        const nextIsVip = alreadyVip || requestVip;

        awardMissionPoints(db, {
          guestId: req.guest.id,
          eventKey: 'drink_order',
          xp: POINT_RULES.DRINK_ORDER.xp,
          coins: POINT_RULES.DRINK_ORDER.coins,
          reason: 'Hoàn thành đặt nước hợp gu cho Người nhận bí mật',
          dedupeKey: `drink_order:${req.guest.id}`,
        });

        if (requestVip && !alreadyVip) {
          spendCoins(db, {
            guestId: req.guest.id,
            eventKey: 'drink_vip_upgrade',
            coinsCost: POINT_RULES.COST_VIP_DRINK_UPGRADE,
            reason: `Nâng cấp Ly Nước VIP (Full Topping / Upsize) cho ${assignment.recipient.name}`,
          });
        }

        db.prepare(
          `INSERT INTO drink_orders (
            giver_id, recipient_id, drink_name, sugar_level, ice_level, topping_note, cup_message, is_vip, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(giver_id) DO UPDATE SET
            recipient_id = excluded.recipient_id,
            drink_name = excluded.drink_name,
            sugar_level = excluded.sugar_level,
            ice_level = excluded.ice_level,
            topping_note = excluded.topping_note,
            cup_message = excluded.cup_message,
            is_vip = excluded.is_vip,
            updated_at = excluded.updated_at`
        ).run(
          req.guest.id,
          assignment.recipient.id,
          drinkName,
          sugarLevel,
          iceLevel,
          toppingNote,
          cupMessage,
          nextIsVip ? 1 : 0,
          now,
          now
        );

        db.exec('COMMIT');
      } catch (err) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        throw err;
      }

      return res.json(refreshGuestPayload(req.guest.id));
    } catch (err) {
      return handleDomainError(err, res);
    }
  });

  // --- Event 4: Thiệp Thông Điệp Bí Mật & Hồi Âm ---
  app.post('/api/events/whisper', requireGuest, (req, res) => {
    const phases = getAllEventPhases(db);
    if (phases.secret_whisper?.status !== 'open') {
      return res.status(403).json({
        error: 'Cổng Event Gửi Thiệp Thông Điệp hiện chưa được BTC mở.',
      });
    }
    const assignment = getAssignmentForGiver(db, cryptoCtx, req.guest.id);
    if (!assignment) {
      return res.status(409).json({
        error: 'Bạn cần có Người nhận Secret Santa chính thức trước khi gửi thiệp.',
      });
    }

    const cardTheme = VALID_CARD_THEMES.has(req.body?.cardTheme)
      ? req.body.cardTheme
      : 'warm_pine';
    const alias =
      String(req.body?.alias ?? '').trim().slice(0, 50) ||
      'Ông Già Noel Bí Mật';
    const message = String(req.body?.message ?? '').trim().slice(0, 400);
    const shareToWall = Boolean(req.body?.shareToWall);

    if (!message) {
      return res
        .status(400)
        .json({ error: 'Vui lòng nhập nội dung lời chúc hoặc mật thư.' });
    }

    const sentCount = db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM secret_whispers WHERE giver_id = ? AND direction = 'santa_to_recipient'"
      )
      .get(req.guest.id);
    if (Number(sentCount?.cnt || 0) >= 10) {
      return res
        .status(400)
        .json({ error: 'Mỗi Santa gửi tối đa 10 thiệp mật thư.' });
    }

    const now = new Date().toISOString();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `INSERT INTO secret_whispers (
          giver_id, recipient_id, direction, card_theme, alias, message, is_public, reply_message, replied_at, created_at
        ) VALUES (?, ?, 'santa_to_recipient', ?, ?, ?, ?, '', NULL, ?)`
      ).run(
        req.guest.id,
        assignment.recipient.id,
        cardTheme,
        alias,
        message,
        shareToWall ? 1 : 0,
        now
      );

      if (shareToWall) {
        const giverHmac = cryptoCtx.blindIndex('giver', req.guest.id);
        db.prepare(
          'INSERT INTO secret_hints (giver_hmac, recipient_id, alias, message, created_at) VALUES (?, ?, ?, ?, ?)'
        ).run(giverHmac, assignment.recipient.id, alias, message.slice(0, 280), now);
      }

      awardMissionPoints(db, {
        guestId: req.guest.id,
        eventKey: 'whisper_send',
        xp: POINT_RULES.WHISPER_SEND.xp,
        coins: POINT_RULES.WHISPER_SEND.coins,
        reason: 'Gửi Thiệp Thông Điệp Bí Mật cho người nhận',
        dedupeKey: `whisper_send:${req.guest.id}`,
      });
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      throw err;
    }

    return res.status(201).json({
      ...refreshGuestPayload(req.guest.id),
      hints: getPublicHints(db),
    });
  });

  app.post('/api/events/whisper/:id/reply', requireGuest, (req, res) => {
    const id = Number(req.params.id);
    const replyMessage = String(req.body?.replyMessage ?? '')
      .trim()
      .slice(0, 300);
    if (!Number.isInteger(id) || !replyMessage) {
      return res
        .status(400)
        .json({ error: 'Vui lòng nhập lời hồi âm gửi lại cho Santa của bạn.' });
    }

    const row = db
      .prepare(
        "SELECT * FROM secret_whispers WHERE id = ? AND recipient_id = ? AND direction = 'santa_to_recipient'"
      )
      .get(id, req.guest.id);
    if (!row) {
      return res
        .status(404)
        .json({ error: 'Không tìm thấy thiệp thông điệp này trong hộp thư của bạn.' });
    }

    const now = new Date().toISOString();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        'UPDATE secret_whispers SET reply_message = ?, replied_at = ? WHERE id = ?'
      ).run(replyMessage, now, id);

      awardMissionPoints(db, {
        guestId: req.guest.id,
        eventKey: 'whisper_reply',
        xp: POINT_RULES.WHISPER_REPLY.xp,
        coins: POINT_RULES.WHISPER_REPLY.coins,
        reason: 'Gửi lời hồi âm ẩn danh cho Santa của mình',
        dedupeKey: `whisper_reply:${req.guest.id}`,
      });
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      throw err;
    }

    return res.json(refreshGuestPayload(req.guest.id));
  });

  // --- Tiêu Xu gửi tin nhắn trực tiếp đến Santa của chính mình (-25 Xu / lượt) ---
  app.post('/api/events/message-to-santa', requireGuest, (req, res) => {
    try {
      const santaRow = findIncomingSantaRow(db, cryptoCtx, req.guest.id);
      if (!santaRow) {
        return res.status(409).json({
          error:
            'Hiện chưa có Ông Già Noel nào khóa chọn bạn — hãy đợi vòng bốc thăm diễn ra xong nhé!',
        });
      }

      const cardTheme = VALID_CARD_THEMES.has(req.body?.cardTheme)
        ? req.body.cardTheme
        : 'warm_pine';
      const message = String(req.body?.message ?? '').trim().slice(0, 400);
      const shareToWall = Boolean(req.body?.shareToWall);
      if (!message) {
        return res.status(400).json({
          error: 'Vui lòng nhập nội dung tin nhắn bạn muốn gửi tới Santa của mình.',
        });
      }

      const sentCount = db
        .prepare(
          "SELECT COUNT(*) AS cnt FROM secret_whispers WHERE recipient_id = ? AND direction = 'recipient_to_santa'"
        )
        .get(req.guest.id);
      if (Number(sentCount?.cnt || 0) >= 15) {
        return res.status(400).json({
          error: 'Bạn đã gửi tối đa 15 bức thư tới Santa của mình.',
        });
      }

      const senderName = String(req.guest.name || 'Người nhận quà');
      const now = new Date().toISOString();
      db.exec('BEGIN IMMEDIATE');
      try {
        spendCoins(db, {
          guestId: req.guest.id,
          eventKey: 'message_to_santa',
          coinsCost: POINT_RULES.COST_MESSAGE_TO_SANTA,
          reason: shareToWall
            ? 'Gửi thư tới Ông Già Noel của mình (kèm đăng công khai lên Tường chung)'
            : 'Gửi thư riêng tới Ông Già Noel của mình',
        });

        db.prepare(
          `INSERT INTO secret_whispers (
            giver_id, recipient_id, direction, card_theme, alias, message, is_public, reply_message, replied_at, created_at
          ) VALUES (?, ?, 'recipient_to_santa', ?, ?, ?, ?, '', NULL, ?)`
        ).run(
          Number(santaRow.id),
          Number(req.guest.id),
          cardTheme,
          senderName,
          message,
          shareToWall ? 1 : 0,
          now
        );

        if (shareToWall) {
          const senderHmac = cryptoCtx.blindIndex('letter_to_santa', req.guest.id);
          db.prepare(
            'INSERT INTO secret_hints (giver_hmac, recipient_id, target_label, alias, message, created_at) VALUES (?, ?, ?, ?, ?, ?)'
          ).run(
            senderHmac,
            Number(req.guest.id),
            `Ông Già Noel của ${senderName}`,
            senderName,
            message.slice(0, 280),
            now
          );
        }

        db.exec('COMMIT');
      } catch (err) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        throw err;
      }

      return res.status(201).json({
        ...refreshGuestPayload(req.guest.id),
        hints: getPublicHints(db),
      });
    } catch (err) {
      return handleDomainError(err, res);
    }
  });

  // --- Santa trả lời ẩn danh bức thư mà Người nhận chủ động gửi cho mình (0 Xu) ---
  app.post('/api/events/santa-letter/:id/reply', requireGuest, (req, res) => {
    const id = Number(req.params.id);
    const replyMessage = String(req.body?.replyMessage ?? '')
      .trim()
      .slice(0, 300);
    if (!Number.isInteger(id) || !replyMessage) {
      return res.status(400).json({
        error: 'Vui lòng nhập lời nhắn phản hồi ẩn danh gửi cho người nhận của bạn.',
      });
    }

    const row = db
      .prepare(
        "SELECT * FROM secret_whispers WHERE id = ? AND giver_id = ? AND direction = 'recipient_to_santa'"
      )
      .get(id, req.guest.id);
    if (!row) {
      return res.status(404).json({
        error: 'Không tìm thấy bức thư này từ người nhận của bạn.',
      });
    }

    db.prepare(
      'UPDATE secret_whispers SET reply_message = ?, replied_at = ? WHERE id = ?'
    ).run(replyMessage, new Date().toISOString(), id);

    return res.json(refreshGuestPayload(req.guest.id));
  });

  registerDetectiveAndFortuneRoutes({
    app,
    db,
    cryptoCtx,
    requireGuest,
    findIncomingSantaRow,
    getOrCreateDetectiveRow,
    refreshGuestPayload,
    handleDomainError,
  });

  registerAdminEventsRoutes({
    app,
    db,
    cryptoCtx,
    requireAdmin,
    handleDomainError,
  });
}
