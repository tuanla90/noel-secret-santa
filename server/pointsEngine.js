import { getAllEventPhases } from './gamificationDb.js';

/**
 * Bảng hằng số Điểm Xếp Hạng (XP) và Xu Noel (Coins) thống nhất toàn hệ thống.
 */
export const POINT_RULES = {
  PROFILE_TIERS: [
    { maxRank: 5, xp: 200, coins: 200, label: 'Top 1–5 Hoàn thành sớm' },
    { maxRank: 15, xp: 160, coins: 160, label: 'Top 6–15 Hoàn thành sớm' },
    { maxRank: 28, xp: 130, coins: 130, label: 'Top 16–28 Hoàn thành sớm' },
    { maxRank: 9999, xp: 100, coins: 100, label: 'Hoàn thành Hồ sơ chuẩn' },
  ],
  BLIND_BOX_LOCK: { xp: 50, coins: 50 },
  DRINK_ORDER: { xp: 100, coins: 100 },
  WHISPER_SEND: { xp: 80, coins: 80 },
  WHISPER_REPLY: { xp: 40, coins: 40 },
  CABINET_APPROVED_1: { xp: 100, coins: 100 },
  CABINET_APPROVED_2: { xp: 80, coins: 80 },
  CABINET_APPROVED_EXTRA: { xp: 50, coins: 50, maxCount: 5 },
  CABINET_CREATIVE: { xp: 60, coins: 60 },
  MAIN_GIFT_DROPOFF: { xp: 100, coins: 100 },
  FORTUNE_DRAW: { xp: 50, coins: 50 },
  GUESS_SUSPECT_1: { xp: 250, coins: 0 },
  GUESS_SUSPECT_2: { xp: 120, coins: 0 },

  COST_FILTER_TAG: 30,
  COST_REROLL_1: 50,
  COST_REROLL_2: 80,
  COST_DIRECT_PICK: 120,
  COST_VIP_DRINK_UPGRADE: 50,
  COST_MESSAGE_TO_SANTA: 25,
  COST_DETECTIVE_TAG: 45,
  COST_DETECTIVE_DISLIKES: 60,
  COST_DETECTIVE_RADAR: 60,
  DETECTIVE_RADAR_BATCH: 5,
  DETECTIVE_RADAR_MAX_USES: 3,
};

export class PointsError extends Error {
  /**
   * @param {number} status Mã HTTP
   * @param {string} message Thông báo tiếng Việt
   */
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/**
 * Cộng Điểm Xếp Hạng (chỉ tăng) và Xu Noel cho thành viên một cách an toàn (chống cộng trùng nhờ dedupeKey).
 * @param {import('node:sqlite').DatabaseSync} db Kết nối SQLite
 * @param {{ guestId: number, eventKey: string, xp: number, coins: number, reason: string, dedupeKey?: string }} params
 * @returns {{ granted: boolean, xpAdded: number, coinsAdded: number }}
 */
export function awardMissionPoints(
  db,
  { guestId, eventKey, xp, coins, reason, dedupeKey }
) {
  const cleanXp = Math.max(0, Math.trunc(Number(xp) || 0));
  const cleanCoins = Math.max(0, Math.trunc(Number(coins) || 0));
  const now = new Date().toISOString();

  if (dedupeKey) {
    const existing = db
      .prepare('SELECT id FROM point_transactions WHERE dedupe_key = ?')
      .get(dedupeKey);
    if (existing) {
      return { granted: false, xpAdded: 0, coinsAdded: 0 };
    }
  }

  db.prepare(
    `INSERT INTO point_transactions (
      guest_id, event_key, xp_delta, coins_delta, reason, dedupe_key, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    guestId,
    eventKey,
    cleanXp,
    cleanCoins,
    reason,
    dedupeKey || null,
    now
  );

  db.prepare(
    'UPDATE guests SET xp_total = xp_total + ?, coins_balance = coins_balance + ? WHERE id = ?'
  ).run(cleanXp, cleanCoins, guestId);

  return { granted: true, xpAdded: cleanXp, coinsAdded: cleanCoins };
}

/**
 * Trừ Xu Noel khi thành viên mua tính năng (Lọc tag, Reroll, Đấu giá, Mua Hint).
 * Tuyệt đối KHÔNG trừ vào xp_total trên Leaderboard.
 * @param {import('node:sqlite').DatabaseSync} db Kết nối SQLite
 * @param {{ guestId: number, eventKey: string, coinsCost: number, reason: string }} params
 * @returns {{ newCoinsBalance: number }}
 */
export function spendCoins(db, { guestId, eventKey, coinsCost, reason }) {
  const cost = Math.max(0, Math.trunc(Number(coinsCost) || 0));
  const row = db
    .prepare('SELECT coins_balance FROM guests WHERE id = ?')
    .get(guestId);
  if (!row) {
    throw new PointsError(404, 'Không tìm thấy tài khoản thành viên.');
  }

  const currentCoins = Number(row.coins_balance || 0);
  if (currentCoins < cost) {
    throw new PointsError(
      400,
      `Số dư Xu không đủ (cần ${cost} Xu, bạn hiện có ${currentCoins} Xu). Hãy hoàn thành thêm nhiệm vụ để kiếm Xu nhé!`
    );
  }

  if (cost > 0) {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO point_transactions (
        guest_id, event_key, xp_delta, coins_delta, reason, dedupe_key, created_at
      ) VALUES (?, ?, 0, ?, ?, NULL, ?)`
    ).run(guestId, eventKey, -cost, reason, now);

    db.prepare(
      'UPDATE guests SET coins_balance = coins_balance - ? WHERE id = ?'
    ).run(cost, guestId);
  }

  return { newCoinsBalance: currentCoins - cost };
}

/**
 * Ghi nhận thứ hạng hoàn thành Hồ sơ chuẩn (>= 3 sở thích + Chia sẻ thêm + Không thích) và cộng thưởng theo Mốc Top.
 * @param {import('node:sqlite').DatabaseSync} db Kết nối SQLite
 * @param {number} guestId ID khách mời
 * @returns {{ rewarded: boolean, rank: number | null, xpAdded: number, coinsAdded: number }}
 */
export function evaluateProfileQuestReward(db, guestId) {
  const guest = db
    .prepare(
      'SELECT id, profile_completed_rank, hobbies_tags_json, hobbies_note, dislikes FROM guests WHERE id = ?'
    )
    .get(guestId);
  if (!guest) return { rewarded: false, rank: null, xpAdded: 0, coinsAdded: 0 };

  if (guest.profile_completed_rank) {
    return {
      rewarded: false,
      rank: Number(guest.profile_completed_rank),
      xpAdded: 0,
      coinsAdded: 0,
    };
  }

  let tags = [];
  try {
    tags = JSON.parse(String(guest.hobbies_tags_json || '[]'));
  } catch {
    tags = [];
  }
  const hasNote = String(guest.hobbies_note || '').trim().length > 0;
  const hasDislikes = String(guest.dislikes || '').trim().length > 0;

  if (!Array.isArray(tags) || tags.length < 3 || !hasNote || !hasDislikes) {
    return { rewarded: false, rank: null, xpAdded: 0, coinsAdded: 0 };
  }

  const maxRow = db
    .prepare(
      'SELECT COALESCE(MAX(profile_completed_rank), 0) AS max_rank FROM guests'
    )
    .get();
  const nextRank = Number(maxRow?.max_rank || 0) + 1;
  const now = new Date().toISOString();

  db.prepare(
    'UPDATE guests SET profile_completed_rank = ?, profile_completed_at = ? WHERE id = ?'
  ).run(nextRank, now, guestId);

  const tier =
    POINT_RULES.PROFILE_TIERS.find((t) => nextRank <= t.maxRank) ||
    POINT_RULES.PROFILE_TIERS[POINT_RULES.PROFILE_TIERS.length - 1];

  const res = awardMissionPoints(db, {
    guestId,
    eventKey: 'profile_quest',
    xp: tier.xp,
    coins: tier.coins,
    reason: `Hoàn thành Hồ sơ chuẩn hạng #${nextRank} (${tier.label})`,
    dedupeKey: `profile_quest:${guestId}`,
  });

  return {
    rewarded: res.granted,
    rank: nextRank,
    xpAdded: res.xpAdded,
    coinsAdded: res.coinsAdded,
  };
}

/**
 * Đồng bộ điểm thưởng Tủ Quà Noel mỗi khi BTC duyệt ảnh/bill (trần tối đa 2 lượt chuẩn + 1 thưởng sáng tạo).
 * @param {import('node:sqlite').DatabaseSync} db Kết nối SQLite
 * @param {number} guestId ID khách mời
 */
export function syncCabinetApprovalRewards(db, guestId) {
  const approvedRows = db
    .prepare(
      "SELECT id, special_creative FROM cabinet_declarations WHERE guest_id = ? AND admin_status = 'approved' ORDER BY created_at ASC"
    )
    .all(guestId);

  if (approvedRows.length >= 1) {
    awardMissionPoints(db, {
      guestId,
      eventKey: 'cabinet',
      xp: POINT_RULES.CABINET_APPROVED_1.xp,
      coins: POINT_RULES.CABINET_APPROVED_1.coins,
      reason: 'BTC duyệt hoạt động Tủ quà Noel lần 1 (+100 Điểm/Xu)',
      dedupeKey: `cabinet_approved_1:${guestId}`,
    });
  }
  if (approvedRows.length >= 2) {
    awardMissionPoints(db, {
      guestId,
      eventKey: 'cabinet',
      xp: POINT_RULES.CABINET_APPROVED_2.xp,
      coins: POINT_RULES.CABINET_APPROVED_2.coins,
      reason: 'BTC duyệt hoạt động Tủ quà Noel lần 2 (+80 Điểm/Xu)',
      dedupeKey: `cabinet_approved_2:${guestId}`,
    });
  }
  const extraLimit = Math.min(
    approvedRows.length,
    POINT_RULES.CABINET_APPROVED_EXTRA.maxCount
  );
  for (let idx = 3; idx <= extraLimit; idx++) {
    awardMissionPoints(db, {
      guestId,
      eventKey: 'cabinet',
      xp: POINT_RULES.CABINET_APPROVED_EXTRA.xp,
      coins: POINT_RULES.CABINET_APPROVED_EXTRA.coins,
      reason: `BTC duyệt hoạt động Tủ quà Noel lần ${idx} (+50 Điểm/Xu)`,
      dedupeKey: `cabinet_approved_${idx}:${guestId}`,
    });
  }
  if (approvedRows.some((r) => Boolean(r.special_creative))) {
    awardMissionPoints(db, {
      guestId,
      eventKey: 'cabinet',
      xp: POINT_RULES.CABINET_CREATIVE.xp,
      coins: POINT_RULES.CABINET_CREATIVE.coins,
      reason: 'Thưởng hoạt động Tủ quà Noel sáng tạo đặc biệt (+60 Điểm/Xu)',
      dedupeKey: `cabinet_creative:${guestId}`,
    });
  }
}

/**
 * Lấy danh sách xếp hạng đầy đủ của tất cả thành viên đang hoạt động (dùng nội bộ & cho Admin).
 * @param {import('node:sqlite').DatabaseSync} db Kết nối SQLite
 */
export function computeFullLeaderboard(db) {
  const rows = db
    .prepare(
      `SELECT id, name, email, nickname, xp_total, coins_balance, profile_completed_rank, updated_at
       FROM guests
       WHERE active = 1
       ORDER BY xp_total DESC, COALESCE(profile_completed_rank, 9999) ASC, id ASC`
    )
    .all();

  return rows.map((r, index) => ({
    rank: index + 1,
    guestId: Number(r.id),
    name: String(r.name),
    email: String(r.email || ''),
    nickname: String(r.nickname || ''),
    xpTotal: Number(r.xp_total || 0),
    coinsBalance: Number(r.coins_balance || 0),
    profileCompletedRank: r.profile_completed_rank
      ? Number(r.profile_completed_rank)
      : null,
  }));
}

/**
 * Xuất Bảng Top 10 công khai: CHỈ gồm Thứ hạng (#1..#10) và Điểm (tuyệt đối ẩn Tên và ẩn Số Xu!).
 * Hỗ trợ chế độ Freeze (đóng băng điểm hiển thị công khai trước giờ trao giải).
 * @param {import('node:sqlite').DatabaseSync} db Kết nối SQLite
 * @returns {{ frozen: boolean, top10: Array<{ rank: number, xp: number }> }}
 */
export function getPublicAnonymousTop10(db) {
  const phases = getAllEventPhases(db);
  const lbConfig = phases.leaderboard?.config || {};
  const frozen = Boolean(lbConfig.frozen);

  if (frozen && Array.isArray(lbConfig.frozenTop10) && lbConfig.frozenTop10.length > 0) {
    return {
      frozen: true,
      top10: lbConfig.frozenTop10.slice(0, 10).map((item, idx) => ({
        rank: Number(item.rank || idx + 1),
        xp: Number(item.xp || 0),
      })),
    };
  }

  const full = computeFullLeaderboard(db);
  return {
    frozen,
    top10: full.slice(0, 10).map((entry) => ({
      rank: entry.rank,
      xp: entry.xpTotal,
    })),
  };
}

/**
 * Lấy thông tin ví Điểm, Xu, Thứ hạng cá nhân và lịch sử giao dịch của chính người đang đăng nhập.
 * @param {import('node:sqlite').DatabaseSync} db Kết nối SQLite
 * @param {number} guestId ID người đăng nhập
 */
export function getMyWalletSummary(db, guestId) {
  const full = computeFullLeaderboard(db);
  const mine = full.find((item) => item.guestId === Number(guestId));

  const txRows = db
    .prepare(
      `SELECT id, event_key, xp_delta, coins_delta, reason, created_at
       FROM point_transactions
       WHERE guest_id = ?
       ORDER BY id DESC
       LIMIT 30`
    )
    .all(guestId);

  return {
    xpTotal: mine ? mine.xpTotal : 0,
    coinsBalance: mine ? mine.coinsBalance : 0,
    myRank: mine ? mine.rank : null,
    totalPlayers: full.length,
    profileCompletedRank: mine ? mine.profileCompletedRank : null,
    transactions: txRows.map((t) => ({
      id: Number(t.id),
      eventKey: String(t.event_key),
      xpDelta: Number(t.xp_delta),
      coinsDelta: Number(t.coins_delta),
      reason: String(t.reason),
      createdAt: String(t.created_at),
    })),
  };
}

/**
 * Chuyển/tặng Xu chỉ định giữa 2 người chơi (chỉ chuyển Xu tiêu dùng, giữ nguyên 100% Điểm Xếp Hạng xp_total để chống bơm điểm Top 10).
 * Hỗ trợ chế độ hiện tên người tặng hoặc tặng ẩn danh kèm lời nhắn.
 * @param {import('node:sqlite').DatabaseSync} db Kết nối SQLite
 * @param {{ senderId: number, recipientId: number, amount: number, isAnonymous?: boolean, message?: string }} params
 */
export function giftCoinsToGuest(
  db,
  { senderId, recipientId, amount, isAnonymous = false, message = '' }
) {
  const sId = Number(senderId);
  const rId = Number(recipientId);
  const cleanAmount = Math.trunc(Number(amount));

  if (!Number.isInteger(rId) || rId <= 0) {
    throw new PointsError(400, 'Vui lòng chọn một đồng nghiệp để tặng Xu.');
  }
  if (sId === rId) {
    throw new PointsError(400, 'Bạn không thể tự tặng Xu cho chính mình.');
  }
  if (!Number.isInteger(cleanAmount) || cleanAmount < 1 || cleanAmount > 5000) {
    throw new PointsError(
      400,
      'Số Xu tặng mỗi lần phải là số nguyên từ 1 đến 5.000 Xu.'
    );
  }

  const cleanMsg = String(message ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 140);
  const anon = Boolean(isAnonymous);

  db.exec('BEGIN IMMEDIATE');
  try {
    const sender = db
      .prepare(
        'SELECT id, name, nickname, coins_balance, active FROM guests WHERE id = ?'
      )
      .get(sId);
    if (!sender || !sender.active) {
      throw new PointsError(404, 'Tài khoản người tặng không hợp lệ.');
    }

    const recipient = db
      .prepare('SELECT id, name, nickname, active FROM guests WHERE id = ?')
      .get(rId);
    if (!recipient || !recipient.active) {
      throw new PointsError(
        404,
        'Không tìm thấy đồng nghiệp nhận Xu hoặc tài khoản không hoạt động.'
      );
    }

    const currentCoins = Number(sender.coins_balance || 0);
    if (currentCoins < cleanAmount) {
      throw new PointsError(
        400,
        `Số dư Xu không đủ để tặng (cần ${cleanAmount} Xu, ví của bạn hiện có ${currentCoins} Xu).`
      );
    }

    const now = new Date().toISOString();

    db.prepare(
      'UPDATE guests SET coins_balance = coins_balance - ? WHERE id = ?'
    ).run(cleanAmount, sId);
    db.prepare(
      'UPDATE guests SET coins_balance = coins_balance + ? WHERE id = ?'
    ).run(cleanAmount, rId);

    const senderReason = `Tặng ${cleanAmount} Xu${anon ? ' (ẩn danh)' : ''} cho ${recipient.name}${cleanMsg ? ` — "${cleanMsg}"` : ''}`;
    const senderDisplay = sender.nickname
      ? `${sender.name} (${sender.nickname})`
      : String(sender.name);
    const recipientReason = anon
      ? `Nhận ${cleanAmount} Xu từ một đồng nghiệp bí mật${cleanMsg ? ` — "${cleanMsg}"` : ''}`
      : `Nhận ${cleanAmount} Xu từ ${senderDisplay}${cleanMsg ? ` — "${cleanMsg}"` : ''}`;

    const insertTx = db.prepare(
      `INSERT INTO point_transactions (
        guest_id, event_key, xp_delta, coins_delta, reason, dedupe_key, created_at
      ) VALUES (?, ?, 0, ?, ?, NULL, ?)`
    );

    insertTx.run(sId, 'coin_gift_sent', -cleanAmount, senderReason, now);
    insertTx.run(rId, 'coin_gift_received', cleanAmount, recipientReason, now);

    db.exec('COMMIT');
    return {
      amount: cleanAmount,
      recipientName: String(recipient.name),
      isAnonymous: anon,
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  }
}
