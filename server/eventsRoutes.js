import crypto from 'node:crypto';
import { formatGuestPublicProfile } from './db.js';
import {
  PHASE_KEYS,
  getAllEventPhases,
  updateEventPhase,
} from './gamificationDb.js';
import {
  POINT_RULES,
  PointsError,
  awardMissionPoints,
  computeFullLeaderboard,
  getPublicAnonymousTop10,
  spendCoins,
} from './pointsEngine.js';
import {
  autoMatchRemainingStragglersAdmin,
  claimFallbackBlindBox,
  getBlindBoxArenaPayload,
  lockCurrentBlindBoxTarget,
  openOrRerollBlindBox,
  purchaseTagFilterForBlindBox,
  resolveAuctionAdmin,
  startAuctionPhaseAdmin,
  submitSealedBid,
} from './blindBoxAuction.js';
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

function escapeCsvCell(value) {
  const str = String(value ?? '').replace(/\r?\n/g, ' ').trim();
  if (/[",;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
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

  // 2. Đơn đặt nước Santa đặt cho người nhận của mình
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
        updatedAt: String(myDrinkOrderRow.updated_at),
      }
    : null;

  // 3. Thiệp Thông Điệp đã gửi (vai Santa) & Hộp Thư Mật nhận được (vai Người nhận — ẩn tuyệt đối giver_id!)
  const sentWhispers = db
    .prepare(
      'SELECT id, card_theme, alias, message, reply_message, replied_at, created_at FROM secret_whispers WHERE giver_id = ? ORDER BY id DESC'
    )
    .all(guestId)
    .map((w) => ({
      id: Number(w.id),
      cardTheme: String(w.card_theme),
      alias: String(w.alias),
      message: String(w.message),
      replyMessage: String(w.reply_message || ''),
      repliedAt: w.replied_at ? String(w.replied_at) : null,
      createdAt: String(w.created_at),
    }));

  const inboxWhispers = db
    .prepare(
      'SELECT id, card_theme, alias, message, reply_message, replied_at, created_at FROM secret_whispers WHERE recipient_id = ? ORDER BY id DESC'
    )
    .all(guestId)
    .map((w) => ({
      id: Number(w.id),
      cardTheme: String(w.card_theme),
      alias: String(w.alias),
      message: String(w.message),
      replyMessage: String(w.reply_message || ''),
      repliedAt: w.replied_at ? String(w.replied_at) : null,
      createdAt: String(w.created_at),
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
      myOrder: myDrinkOrder,
    },
    whispers: {
      open: phases.secret_whisper?.status === 'open',
      sent: sentWhispers,
      inbox: inboxWhispers,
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
      lockCurrentBlindBoxTarget(db, req.guest.id);
      return res.json(refreshGuestPayload(req.guest.id));
    } catch (err) {
      return handleDomainError(err, res);
    }
  });

  app.post('/api/events/auction/bid', requireGuest, (req, res) => {
    try {
      submitSealedBid(db, req.guest.id, req.body?.bidCoins);
      return res.json(refreshGuestPayload(req.guest.id));
    } catch (err) {
      return handleDomainError(err, res);
    }
  });

  app.post('/api/events/blind-box/fallback-claim', requireGuest, (req, res) => {
    try {
      claimFallbackBlindBox(db, cryptoCtx, req.guest.id, req.body?.slotIndex);
      return res.json(refreshGuestPayload(req.guest.id));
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
    const now = new Date().toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `INSERT INTO drink_orders (
          giver_id, recipient_id, drink_name, sugar_level, ice_level, topping_note, cup_message, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(giver_id) DO UPDATE SET
          recipient_id = excluded.recipient_id,
          drink_name = excluded.drink_name,
          sugar_level = excluded.sugar_level,
          ice_level = excluded.ice_level,
          topping_note = excluded.topping_note,
          cup_message = excluded.cup_message,
          updated_at = excluded.updated_at`
      ).run(
        req.guest.id,
        assignment.recipient.id,
        drinkName,
        sugarLevel,
        iceLevel,
        toppingNote,
        cupMessage,
        now,
        now
      );

      awardMissionPoints(db, {
        guestId: req.guest.id,
        eventKey: 'drink_order',
        xp: POINT_RULES.DRINK_ORDER.xp,
        coins: POINT_RULES.DRINK_ORDER.coins,
        reason: 'Hoàn thành đặt nước hợp gu cho Người nhận bí mật',
        dedupeKey: `drink_order:${req.guest.id}`,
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
      .prepare('SELECT COUNT(*) AS cnt FROM secret_whispers WHERE giver_id = ?')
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
          giver_id, recipient_id, card_theme, alias, message, reply_message, replied_at, created_at
        ) VALUES (?, ?, ?, ?, ?, '', NULL, ?)`
      ).run(
        req.guest.id,
        assignment.recipient.id,
        cardTheme,
        alias,
        message,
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
      .prepare('SELECT * FROM secret_whispers WHERE id = ? AND recipient_id = ?')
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

  // --- Event 5: Quẻ Bói Độ Hợp Cạ Với Santa Của Bạn ---
  app.post('/api/events/fortune', requireGuest, (req, res) => {
    const phases = getAllEventPhases(db);
    if (phases.fortune_match?.status !== 'open') {
      return res.status(403).json({
        error: 'Event Quẻ Bói Độ Hợp Cạ hiện chưa được BTC mở.',
      });
    }
    const santaRow = findIncomingSantaRow(db, cryptoCtx, req.guest.id);
    if (!santaRow) {
      return res.status(409).json({
        error:
          'Hiện bạn chưa được ghép xong với một Ông Già Noel — hãy chờ vòng ghép cặp hoàn tất nhé!',
      });
    }

    const now = new Date().toISOString();
    getOrCreateDetectiveRow(db, req.guest.id);

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        'UPDATE santa_detective SET fortune_drawn = 1, updated_at = ? WHERE recipient_id = ?'
      ).run(now, req.guest.id);

      awardMissionPoints(db, {
        guestId: req.guest.id,
        eventKey: 'fortune_match',
        xp: POINT_RULES.FORTUNE_DRAW.xp,
        coins: POINT_RULES.FORTUNE_DRAW.coins,
        reason: 'Rút Quẻ Bói Độ Hợp Cạ với Santa bí mật',
        dedupeKey: `fortune_draw:${req.guest.id}`,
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

  // --- Event 6: Soi Ngược Sở Thích & Đoán Santa ---
  app.post('/api/events/detective/buy-tag', requireGuest, (req, res) => {
    try {
      const phases = getAllEventPhases(db);
      if (phases.guess_santa?.status !== 'open') {
        return res.status(403).json({
          error: 'Event Soi Ngược & Đoán Santa hiện chưa mở.',
        });
      }
      const santaRow = findIncomingSantaRow(db, cryptoCtx, req.guest.id);
      if (!santaRow) {
        return res.status(409).json({
          error: 'Chưa có dữ liệu Santa tặng quà cho bạn để mở Hint.',
        });
      }

      const myProfile = formatGuestPublicProfile(req.guest);
      const santaProfile = formatGuestPublicProfile(santaRow);
      const mySet = new Set(myProfile.hobbiesTags);
      const detRow = getOrCreateDetectiveRow(db, req.guest.id);
      const unlocked = safeParseArray(detRow.unlocked_tags_json).map(String);
      const unlockedSet = new Set(unlocked);

      const remaining = santaProfile.hobbiesTags.filter(
        (t) => !mySet.has(t) && !unlockedSet.has(t)
      );
      if (remaining.length === 0) {
        return res.status(400).json({
          error:
            'Bạn đã mở toàn bộ các Tag sở thích khác biệt của Santa rồi (không trừ thêm Xu)!',
        });
      }

      const pickedTag = remaining[crypto.randomInt(remaining.length)];
      const now = new Date().toISOString();

      db.exec('BEGIN IMMEDIATE');
      try {
        spendCoins(db, {
          guestId: req.guest.id,
          eventKey: 'detective_buy_tag',
          coinsCost: POINT_RULES.COST_DETECTIVE_TAG,
          reason: 'Mua 1 Hint Tag sở thích ẩn của Santa',
        });
        db.prepare(
          'UPDATE santa_detective SET unlocked_tags_json = ?, updated_at = ? WHERE recipient_id = ?'
        ).run(JSON.stringify([...unlocked, pickedTag]), now, req.guest.id);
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

  app.post('/api/events/detective/buy-dislikes', requireGuest, (req, res) => {
    try {
      const phases = getAllEventPhases(db);
      if (phases.guess_santa?.status !== 'open') {
        return res.status(403).json({
          error: 'Event Soi Ngược & Đoán Santa hiện chưa mở.',
        });
      }
      const santaRow = findIncomingSantaRow(db, cryptoCtx, req.guest.id);
      if (!santaRow) {
        return res.status(409).json({
          error: 'Chưa có dữ liệu Santa tặng quà cho bạn để mở Hint.',
        });
      }
      const detRow = getOrCreateDetectiveRow(db, req.guest.id);
      if (detRow.unlocked_dislikes) {
        return res.json(refreshGuestPayload(req.guest.id));
      }

      db.exec('BEGIN IMMEDIATE');
      try {
        spendCoins(db, {
          guestId: req.guest.id,
          eventKey: 'detective_buy_dislikes',
          coinsCost: POINT_RULES.COST_DETECTIVE_DISLIKES,
          reason: 'Mua Hint xem mục "Điều không thích" của Santa',
        });
        db.prepare(
          'UPDATE santa_detective SET unlocked_dislikes = 1, updated_at = ? WHERE recipient_id = ?'
        ).run(new Date().toISOString(), req.guest.id);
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

  app.post('/api/events/detective/guess', requireGuest, (req, res) => {
    const phases = getAllEventPhases(db);
    if (
      phases.guess_santa?.status !== 'open' ||
      Boolean(phases.guess_santa?.config?.scored)
    ) {
      return res.status(403).json({
        error: 'Cổng nộp dự đoán Santa hiện chưa mở hoặc đã được BTC chốt điểm.',
      });
    }

    const s1 = Number(req.body?.suspect1Id);
    const s2 = req.body?.suspect2Id ? Number(req.body.suspect2Id) : null;

    if (!Number.isInteger(s1) || s1 <= 0 || s1 === Number(req.guest.id)) {
      return res
        .status(400)
        .json({ error: 'Vui lòng chọn Nghi phạm #1 hợp lệ (khác chính bạn).' });
    }
    if (
      s2 !== null &&
      (!Number.isInteger(s2) || s2 <= 0 || s2 === Number(req.guest.id) || s2 === s1)
    ) {
      return res.status(400).json({
        error: 'Nghi phạm #2 (dự phòng) phải khác chính bạn và khác Nghi phạm #1.',
      });
    }

    getOrCreateDetectiveRow(db, req.guest.id);
    const now = new Date().toISOString();
    db.prepare(
      'UPDATE santa_detective SET suspect1_id = ?, suspect2_id = ?, guessed_at = ?, updated_at = ? WHERE recipient_id = ?'
    ).run(s1, s2, now, now, req.guest.id);

    return res.json(refreshGuestPayload(req.guest.id));
  });

  // =========================================================================
  // --- ADMIN EVENT ORCHESTRATION, AUCTION RESOLUTION, SCORING & EXPORTS ---
  // =========================================================================

  app.put('/api/admin/phases/:phaseKey', requireAdmin, (req, res) => {
    const phaseKey = String(req.params.phaseKey || '');
    if (!PHASE_KEYS.includes(phaseKey)) {
      return res.status(400).json({ error: 'Mã sự kiện không hợp lệ.' });
    }

    const b = req.body || {};
    const patch = {};
    if (b.status === 'open' || b.status === 'closed') {
      patch.status = b.status;
    }

    if (phaseKey === 'drink_order' && b.config) {
      const shopName = String(b.config.shopName ?? '').trim().slice(0, 140);
      const rawMenu = Array.isArray(b.config.menuItems) ? b.config.menuItems : [];
      const menuItems = rawMenu
        .map((m) => String(m ?? '').trim().slice(0, 120))
        .filter(Boolean)
        .slice(0, 50);
      patch.configPatch = { shopName, menuItems };
    } else if (phaseKey === 'leaderboard' && b.config) {
      const nextFrozen = Boolean(b.config.frozen);
      if (nextFrozen) {
        const snapshot = getPublicAnonymousTop10(db).top10;
        patch.configPatch = { frozen: true, frozenTop10: snapshot };
      } else {
        patch.configPatch = { frozen: false, frozenTop10: [] };
      }
    }

    updateEventPhase(db, phaseKey, patch);
    return res.json({ phases: getAllEventPhases(db) });
  });

  app.post('/api/admin/auction/start', requireAdmin, (_req, res) => {
    const result = startAuctionPhaseAdmin(db, cryptoCtx);
    return res.json({ ok: true, ...result, phases: getAllEventPhases(db) });
  });

  app.post('/api/admin/auction/resolve', requireAdmin, (_req, res) => {
    const result = resolveAuctionAdmin(db, cryptoCtx);
    return res.json({ ok: true, ...result, phases: getAllEventPhases(db) });
  });

  app.post('/api/admin/auction/auto-match', requireAdmin, (_req, res) => {
    try {
      const result = autoMatchRemainingStragglersAdmin(db, cryptoCtx);
      return res.json({ ok: true, ...result });
    } catch (err) {
      return handleDomainError(err, res);
    }
  });

  // Admin khóa cổng & chấm điểm hàng loạt Event Đoán Santa (không phạt người bị đoán trúng)
  app.post('/api/admin/detective/score', requireAdmin, (_req, res) => {
    const assignments = listAllDecryptedAssignments(db, cryptoCtx);
    const santaByRecipient = new Map(
      assignments.map((a) => [Number(a.recipientId), Number(a.giverId)])
    );

    const rows = db
      .prepare('SELECT * FROM santa_detective WHERE suspect1_id IS NOT NULL')
      .all();

    let hit1Count = 0;
    let hit2Count = 0;
    let missCount = 0;
    const now = new Date().toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      for (const r of rows) {
        const rid = Number(r.recipient_id);
        const realSantaId = santaByRecipient.get(rid);
        if (!realSantaId) continue;

        let xpAward = 0;
        if (Number(r.suspect1_id) === realSantaId) {
          xpAward = POINT_RULES.GUESS_SUSPECT_1.xp;
          hit1Count += 1;
          awardMissionPoints(db, {
            guestId: rid,
            eventKey: 'guess_santa',
            xp: xpAward,
            coins: 0,
            reason: 'Đoán chính xác Ông Già Noel ngay ở Nghi phạm #1!',
            dedupeKey: `guess_santa_score:${rid}`,
          });
        } else if (r.suspect2_id && Number(r.suspect2_id) === realSantaId) {
          xpAward = POINT_RULES.GUESS_SUSPECT_2.xp;
          hit2Count += 1;
          awardMissionPoints(db, {
            guestId: rid,
            eventKey: 'guess_santa',
            xp: xpAward,
            coins: 0,
            reason: 'Đoán trúng Ông Già Noel ở Nghi phạm #2!',
            dedupeKey: `guess_santa_score:${rid}`,
          });
        } else {
          missCount += 1;
        }

        db.prepare(
          'UPDATE santa_detective SET scored_xp = ?, updated_at = ? WHERE recipient_id = ?'
        ).run(xpAward, now, rid);
      }

      updateEventPhase(db, 'guess_santa', {
        status: 'closed',
        configPatch: { scored: true },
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

    return res.json({
      ok: true,
      hit1Count,
      hit2Count,
      missCount,
      phases: getAllEventPhases(db),
    });
  });

  // Xuất CSV UTF-8 BOM tổng hợp Đặt Nước (đủ 39 người nhận, ẩn tuyệt đối tên Santa đặt!)
  app.get('/api/admin/export/drinks.csv', requireAdmin, (_req, res) => {
    const activeGuests = db
      .prepare('SELECT id, name, nickname FROM guests WHERE active = 1 ORDER BY id ASC')
      .all();
    const orders = db.prepare('SELECT * FROM drink_orders').all();
    const orderByRecipient = new Map(
      orders.map((o) => [Number(o.recipient_id), o])
    );

    const header = [
      'STT',
      'Người nhận nước',
      'Trạng thái đơn',
      'Món nước được đặt',
      'Mức đường',
      'Mức đá',
      'Topping / Ghi chú',
      'Lời nhắn dán trên ly (từ Santa ẩn danh)',
    ];

    const lines = [header.map(escapeCsvCell).join(',')];
    activeGuests.forEach((g, idx) => {
      const ord = orderByRecipient.get(Number(g.id));
      const displayName = g.nickname ? `${g.name} (${g.nickname})` : g.name;
      if (ord) {
        lines.push(
          [
            idx + 1,
            displayName,
            'Đã có Santa đặt',
            ord.drink_name,
            ord.sugar_level,
            ord.ice_level,
            ord.topping_note,
            ord.cup_message,
          ]
            .map(escapeCsvCell)
            .join(',')
        );
      } else {
        lines.push(
          [
            idx + 1,
            displayName,
            'Chưa có đơn (BTC chọn món mặc định bù)',
            '',
            '',
            '',
            '',
            '',
          ]
            .map(escapeCsvCell)
            .join(',')
        );
      }
    });

    const csvContent = `\uFEFF${lines.join('\r\n')}`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="Tong-Hop-Dat-Nuoc-Secret-Santa.csv"'
    );
    return res.send(csvContent);
  });

  // Xuất CSV UTF-8 BOM Bảng Xếp Hạng Tổng Điểm đầy đủ cho BTC trao giải bên ngoài
  app.get('/api/admin/export/leaderboard.csv', requireAdmin, (_req, res) => {
    const full = computeFullLeaderboard(db);
    const header = [
      'Hạng',
      'Họ và tên',
      'Biệt danh',
      'Email NCB',
      'Tổng Điểm Xếp Hạng (XP)',
      'Xu còn lại',
      'Thứ tự hoàn thành Hồ sơ',
    ];
    const lines = [header.map(escapeCsvCell).join(',')];
    for (const row of full) {
      lines.push(
        [
          row.rank,
          row.name,
          row.nickname,
          row.email,
          row.xpTotal,
          row.coinsBalance,
          row.profileCompletedRank ? `#${row.profileCompletedRank}` : 'Chưa hoàn tất',
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }

    const csvContent = `\uFEFF${lines.join('\r\n')}`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="Bang-Xep-Hang-Secret-Santa-2026.csv"'
    );
    return res.send(csvContent);
  });
}
