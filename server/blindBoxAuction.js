import crypto from 'node:crypto';
import { formatGuestPublicProfile } from './db.js';
import { getAllEventPhases, updateEventPhase } from './gamificationDb.js';
import {
  POINT_RULES,
  PointsError,
  awardMissionPoints,
  spendCoins,
} from './pointsEngine.js';
import {
  DEFAULT_CHECKLIST,
  SecretSantaError,
  claimRecipient,
  computeEligibleRecipients,
  listAllDecryptedAssignments,
} from './secretSanta.js';

function safeParseArray(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(String(raw));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Tạo bản ghi assignment mã hóa AES-256-GCM trực tiếp (dùng khi chốt 1-1 tự động sau Túi Mù / Đấu Giá).
 * @param {import('node:sqlite').DatabaseSync} db Kết nối SQLite
 * @param {object} cryptoCtx Ngữ cảnh mã hóa
 * @param {number} giverId ID người tặng
 * @param {number} recipientId ID người nhận
 * @param {'manual' | 'random'} method Phương thức
 */
export function createEncryptedPairingDirect(
  db,
  cryptoCtx,
  giverId,
  recipientId,
  method = 'manual'
) {
  if (Number(giverId) === Number(recipientId)) {
    throw new SecretSantaError(400, 'Không thể tự ghép cặp với chính mình.');
  }
  const giverHmac = cryptoCtx.blindIndex('giver', giverId);
  const recipientHmac = cryptoCtx.blindIndex('recipient', recipientId);

  let giftCode = '';
  let giftCodeHmac = '';
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidateCode = cryptoCtx.generateGiftCode();
    const candidateHmac = cryptoCtx.blindIndex('giftCode', candidateCode);
    const dup = db
      .prepare('SELECT id FROM assignments WHERE gift_code_hmac = ?')
      .get(candidateHmac);
    if (!dup) {
      giftCode = candidateCode;
      giftCodeHmac = candidateHmac;
      break;
    }
  }
  if (!giftCode) {
    throw new Error('Không thể sinh mã hộp quà duy nhất.');
  }

  const now = new Date().toISOString();
  const payloadEnc = cryptoCtx.encryptJson({
    giverId: Number(giverId),
    recipientId: Number(recipientId),
    giftCode,
    method,
    checklist: { ...DEFAULT_CHECKLIST },
    createdAt: now,
  });

  db.prepare(
    `INSERT INTO assignments (
      giver_hmac, recipient_hmac, gift_code_hmac, payload_enc,
      gift_dropped_off, dropped_off_at, created_at
    ) VALUES (?, ?, ?, ?, 0, NULL, ?)`
  ).run(giverHmac, recipientHmac, giftCodeHmac, payloadEnc, now);

  return giftCode;
}

/**
 * Sinh thứ tự 38 Túi Mù cố định riêng cho từng người chơi (mỗi người thấy một trật tự khác nhau
 * để ngồi cạnh nhau cũng không lộ Túi số #05 là ai, và không lộ guestId ra network).
 * @param {Array<Record<string, unknown>>} activeGuests Danh sách khách đang active
 * @param {number} giverId ID người chơi
 */
export function computeShuffledBoxesForGiver(activeGuests, giverId) {
  const others = activeGuests.filter((g) => Number(g.id) !== Number(giverId));
  const decorated = others.map((row) => {
    const digest = crypto
      .createHash('sha256')
      .update(`blindbox-order-v1:${giverId}:${row.id}`)
      .digest('hex');
    return { row, digest };
  });
  decorated.sort((a, b) => a.digest.localeCompare(b.digest));
  return decorated.map((item, idx) => ({
    slotIndex: idx + 1,
    guestRow: item.row,
    profile: formatGuestPublicProfile(item.row),
  }));
}

function getOrCreateBlindBoxState(db, giverId) {
  let row = db
    .prepare('SELECT * FROM blind_box_states WHERE giver_id = ?')
    .get(giverId);
  if (!row) {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO blind_box_states (
        giver_id, purchased_tags_json, preview_recipient_id, seen_recipient_ids_json,
        reroll_count, locked_target_id, locked_at, bid_coins, bid_at, auction_outcome, updated_at
      ) VALUES (?, '[]', NULL, '[]', 0, NULL, NULL, NULL, NULL, 'pending', ?)`
    ).run(giverId, now);
    row = db
      .prepare('SELECT * FROM blind_box_states WHERE giver_id = ?')
      .get(giverId);
  }
  return { ...row };
}

/**
 * Xây dựng dữ liệu Sàn Túi Mù + Đấu Giá Kín + Chọn Bù cho một người chơi.
 * @param {import('node:sqlite').DatabaseSync} db Kết nối SQLite
 * @param {object} cryptoCtx Ngữ cảnh mã hóa
 * @param {number} giverId ID người chơi
 */
export function getBlindBoxArenaPayload(db, cryptoCtx, giverId) {
  const phases = getAllEventPhases(db);
  const blindBoxOpen = phases.blind_box?.status === 'open';
  const auctionOpen = !blindBoxOpen && phases.auction?.status === 'open';
  const auctionResolved = !blindBoxOpen && Boolean(phases.auction?.config?.resolved);
  const fallbackOpen = !blindBoxOpen && Boolean(phases.auction?.config?.fallbackOpen);

  const activeGuests = db
    .prepare('SELECT * FROM guests WHERE active = 1 ORDER BY id ASC')
    .all()
    .map((r) => ({ ...r }));
  const activeIds = new Set(activeGuests.map((g) => Number(g.id)));

  const assignments = listAllDecryptedAssignments(db, cryptoCtx).filter(
    (a) => activeIds.has(a.giverId) && activeIds.has(a.recipientId)
  );
  const settledRecipientIds = new Set(assignments.map((a) => a.recipientId));
  const hasFinalAssignment = assignments.some(
    (a) => a.giverId === Number(giverId)
  );

  const allStates = db.prepare('SELECT * FROM blind_box_states').all();
  const interestedCountMap = new Map();
  const lockedContenderCountMap = new Map();

  for (const st of allStates) {
    const gid = Number(st.giver_id);
    if (!activeIds.has(gid)) continue;
    const lockedId = st.locked_target_id ? Number(st.locked_target_id) : null;
    const previewId = st.preview_recipient_id
      ? Number(st.preview_recipient_id)
      : null;
    const activeTarget = lockedId || previewId;
    if (activeTarget && !settledRecipientIds.has(activeTarget)) {
      interestedCountMap.set(
        activeTarget,
        (interestedCountMap.get(activeTarget) || 0) + 1
      );
    }
    if (lockedId && !settledRecipientIds.has(lockedId)) {
      lockedContenderCountMap.set(
        lockedId,
        (lockedContenderCountMap.get(lockedId) || 0) + 1
      );
    }
  }

  const myRawState = getOrCreateBlindBoxState(db, giverId);
  const purchasedTags = safeParseArray(myRawState.purchased_tags_json).map((t) =>
    String(t)
  );
  const purchasedSet = new Set(purchasedTags);

  const shuffled = computeShuffledBoxesForGiver(activeGuests, giverId);
  const fallbackEligibleSet = fallbackOpen && !hasFinalAssignment
    ? new Set(
        computeEligibleRecipients(db, cryptoCtx, giverId).eligible.map((g) =>
          Number(g.id)
        )
      )
    : new Set();

  const boxes = shuffled.map((slot) => {
    const rid = Number(slot.profile.id);
    const settled = settledRecipientIds.has(rid);
    const matchedPurchasedTags = slot.profile.hobbiesTags.filter((t) =>
      purchasedSet.has(t)
    );
    const canPickInFallback =
      fallbackOpen && !hasFinalAssignment && fallbackEligibleSet.has(rid);
    const lockedByDeadlockGuard =
      fallbackOpen && !hasFinalAssignment && !settled && !canPickInFallback;

    return {
      slotIndex: slot.slotIndex,
      label: `Hồ sơ #${String(slot.slotIndex).padStart(2, '0')}`,
      settled,
      lockedByDeadlockGuard,
      canPickInFallback,
      interestedCount: settled ? 0 : interestedCountMap.get(rid) || 0,
      hobbiesTags: slot.profile.hobbiesTags,
      hobbiesNote: slot.profile.hobbiesNote,
      wishlistCount: slot.profile.wishlist.length,
      matchedPurchasedTags,
    };
  });

  const findSlotByRecipientId = (rid) =>
    shuffled.find((s) => Number(s.profile.id) === Number(rid)) || null;

  const previewSlot =
    !myRawState.locked_target_id && myRawState.preview_recipient_id
      ? findSlotByRecipientId(myRawState.preview_recipient_id)
      : null;
  const lockedSlot = myRawState.locked_target_id
    ? findSlotByRecipientId(myRawState.locked_target_id)
    : null;

  const rerollCount = Number(myRawState.reroll_count || 0);
  const nextRerollCost =
    rerollCount === 0
      ? POINT_RULES.COST_REROLL_1
      : rerollCount === 1
        ? POINT_RULES.COST_REROLL_2
        : null;

  return {
    blindBoxOpen,
    auctionOpen,
    auctionResolved,
    fallbackOpen,
    hasFinalAssignment,
    filterTagCost: POINT_RULES.COST_FILTER_TAG,
    boxes,
    myState: {
      purchasedTags,
      rerollCount,
      maxRerolls: 2,
      nextRerollCost,
      previewCandidate: previewSlot
        ? {
            ...previewSlot.profile,
            slotIndex: previewSlot.slotIndex,
            contenderCount:
              interestedCountMap.get(Number(previewSlot.profile.id)) || 1,
          }
        : null,
      lockedCandidate: lockedSlot
        ? {
            ...lockedSlot.profile,
            slotIndex: lockedSlot.slotIndex,
            contenderCount:
              lockedContenderCountMap.get(Number(lockedSlot.profile.id)) || 1,
          }
        : null,
      bidCoins:
        myRawState.bid_coins !== null && myRawState.bid_coins !== undefined
          ? Number(myRawState.bid_coins)
          : null,
      auctionOutcome: String(myRawState.auction_outcome || 'pending'),
    },
  };
}

/**
 * Mua bộ lọc 1 Tag sở thích (30 Xu) để làm sáng các Túi Mù có sở thích đó.
 * Nếu không có túi trống nào khớp Tag, không trừ Xu.
 */
export function purchaseTagFilterForBlindBox(db, cryptoCtx, giverId, rawTag) {
  const phases = getAllEventPhases(db);
  const blindBoxOpen = phases.blind_box?.status === 'open';
  const fallbackOpen = !blindBoxOpen && Boolean(phases.auction?.config?.fallbackOpen);
  if (!blindBoxOpen && !fallbackOpen) {
    throw new SecretSantaError(
      403,
      'Vòng Quay Secret Santa hiện chưa mở hoặc đã khép lại.'
    );
  }
  const tag = String(rawTag || '').trim();
  if (!tag) {
    throw new SecretSantaError(400, 'Vui lòng chọn một thẻ sở thích để lọc.');
  }

  const state = getOrCreateBlindBoxState(db, giverId);
  if (state.locked_target_id) {
    throw new SecretSantaError(
      409,
      'Bạn đã chốt đăng ký mục tiêu rồi nên không cần mua thêm bộ lọc.'
    );
  }

  const purchased = safeParseArray(state.purchased_tags_json).map(String);
  if (purchased.includes(tag)) {
    return { charged: 0, matchedCount: 0, alreadyOwned: true };
  }

  const activeGuests = db
    .prepare('SELECT * FROM guests WHERE active = 1 ORDER BY id ASC')
    .all()
    .map((r) => ({ ...r }));
  const settledIds = new Set(
    listAllDecryptedAssignments(db, cryptoCtx).map((a) => a.recipientId)
  );
  const fallbackEligibleSet = fallbackOpen
    ? new Set(
        computeEligibleRecipients(db, cryptoCtx, giverId).eligible.map((g) =>
          Number(g.id)
        )
      )
    : null;
  const shuffled = computeShuffledBoxesForGiver(activeGuests, giverId);
  const matchedCount = shuffled.filter((s) => {
    const rid = Number(s.profile.id);
    if (settledIds.has(rid)) return false;
    if (fallbackEligibleSet && !fallbackEligibleSet.has(rid)) return false;
    return s.profile.hobbiesTags.includes(tag);
  }).length;

  if (matchedCount === 0) {
    return { charged: 0, matchedCount: 0, alreadyOwned: false };
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    spendCoins(db, {
      guestId: giverId,
      eventKey: 'blind_box_filter',
      coinsCost: POINT_RULES.COST_FILTER_TAG,
      reason: `Mua bộ lọc Túi Mù theo sở thích "${tag}"`,
    });
    const nextTags = [...purchased, tag];
    db.prepare(
      'UPDATE blind_box_states SET purchased_tags_json = ?, updated_at = ? WHERE giver_id = ?'
    ).run(JSON.stringify(nextTags), new Date().toISOString(), giverId);
    db.exec('COMMIT');
    return {
      charged: POINT_RULES.COST_FILTER_TAG,
      matchedCount,
      alreadyOwned: false,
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

/**
 * Xé thử 1 Túi Mù (lần đầu 0 Xu) hoặc Reroll đổi sang Túi Mù khác (lần 1: 50 Xu, lần 2: 80 Xu).
 */
export function openOrRerollBlindBox(
  db,
  cryptoCtx,
  giverId,
  { slotIndex, isReroll = false, activeFilterTags = [] }
) {
  const phases = getAllEventPhases(db);
  const blindBoxOpen = phases.blind_box?.status === 'open';
  const fallbackOpen = !blindBoxOpen && Boolean(phases.auction?.config?.fallbackOpen);
  if (!blindBoxOpen && !fallbackOpen) {
    throw new SecretSantaError(
      403,
      'Vòng Quay Secret Santa hiện chưa được BTC mở hoặc đã khép lại.'
    );
  }

  const state = getOrCreateBlindBoxState(db, giverId);
  if (state.locked_target_id) {
    throw new SecretSantaError(
      409,
      'Bạn đã chốt mục tiêu rồi, không thể quay thêm.'
    );
  }

  const purchasedSet = new Set(
    safeParseArray(state.purchased_tags_json).map(String)
  );
  const requestedTags = Array.isArray(activeFilterTags)
    ? activeFilterTags
        .map((t) => String(t || '').trim())
        .filter((t) => t && purchasedSet.has(t))
    : [];

  const activeGuests = db
    .prepare('SELECT * FROM guests WHERE active = 1 ORDER BY id ASC')
    .all()
    .map((r) => ({ ...r }));
  const assignments = listAllDecryptedAssignments(db, cryptoCtx);
  if (assignments.some((a) => a.giverId === Number(giverId))) {
    throw new SecretSantaError(409, 'Bạn đã có người nhận chính thức rồi.');
  }
  const settledIds = new Set(assignments.map((a) => a.recipientId));
  const fallbackEligibleSet = fallbackOpen
    ? new Set(
        computeEligibleRecipients(db, cryptoCtx, giverId).eligible.map((g) =>
          Number(g.id)
        )
      )
    : null;
  const shuffled = computeShuffledBoxesForGiver(activeGuests, giverId);
  let availableSlots = shuffled.filter((s) => {
    const rid = Number(s.profile.id);
    if (settledIds.has(rid)) return false;
    if (fallbackEligibleSet && !fallbackEligibleSet.has(rid)) return false;
    return true;
  });

  if (requestedTags.length > 0) {
    availableSlots = availableSlots.filter((s) =>
      requestedTags.every((tag) => s.profile.hobbiesTags.includes(tag))
    );
  }

  if (availableSlots.length === 0) {
    throw new SecretSantaError(
      400,
      'Không có hồ sơ trống nào khớp tổ hợp Tag đang lọc trên Vòng Quay — hãy tắt bớt 1 Tag lọc nhé!'
    );
  }

  const hasCurrentPreview = Boolean(state.preview_recipient_id);
  if (hasCurrentPreview && !isReroll) {
    throw new SecretSantaError(
      409,
      'Bạn đang mở xem 1 Túi Mù. Hãy bấm Chốt mục tiêu này hoặc dùng Xu bấm Reroll sang túi khác.'
    );
  }

  const rerollCount = Number(state.reroll_count || 0);
  if (hasCurrentPreview && rerollCount >= 2) {
    throw new SecretSantaError(
      400,
      'Bạn đã dùng hết tối đa 2 lượt Reroll. Hãy bấm Chốt mục tiêu hiện tại nhé!'
    );
  }

  const seenIds = safeParseArray(state.seen_recipient_ids_json).map(Number);
  let targetSlot = null;

  if (slotIndex !== undefined && slotIndex !== null) {
    targetSlot =
      availableSlots.find((s) => s.slotIndex === Number(slotIndex)) || null;
    if (!targetSlot) {
      throw new SecretSantaError(
        400,
        'Túi Mù này không hợp lệ hoặc đã chốt chủ nhân.'
      );
    }
    if (
      hasCurrentPreview &&
      Number(targetSlot.profile.id) === Number(state.preview_recipient_id)
    ) {
      throw new SecretSantaError(
        400,
        'Bạn đang mở chính Túi Mù này rồi — hãy chọn một Túi Mù khác để Reroll.'
      );
    }
  } else {
    const unseen = availableSlots.filter(
      (s) =>
        !seenIds.includes(Number(s.profile.id)) &&
        Number(s.profile.id) !== Number(state.preview_recipient_id)
    );
    const pool =
      unseen.length > 0
        ? unseen
        : availableSlots.filter(
            (s) => Number(s.profile.id) !== Number(state.preview_recipient_id)
          );
    if (pool.length === 0) {
      throw new SecretSantaError(409, 'Không còn Túi Mù khác để Reroll.');
    }
    targetSlot = pool[crypto.randomInt(pool.length)];
  }

  const cost = hasCurrentPreview
    ? rerollCount === 0
      ? POINT_RULES.COST_REROLL_1
      : POINT_RULES.COST_REROLL_2
    : 0;

  db.exec('BEGIN IMMEDIATE');
  try {
    if (cost > 0) {
      spendCoins(db, {
        guestId: giverId,
        eventKey: 'blind_box_reroll',
        coinsCost: cost,
        reason: `Reroll đổi Túi Mù lần ${rerollCount + 1}`,
      });
    }
    const nextSeen = Array.from(
      new Set([...seenIds, Number(targetSlot.profile.id)])
    );
    db.prepare(
      `UPDATE blind_box_states
       SET preview_recipient_id = ?,
           seen_recipient_ids_json = ?,
           reroll_count = ?,
           updated_at = ?
       WHERE giver_id = ?`
    ).run(
      Number(targetSlot.profile.id),
      JSON.stringify(nextSeen),
      hasCurrentPreview ? rerollCount + 1 : rerollCount,
      new Date().toISOString(),
      giverId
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
}

/**
 * Chốt đăng ký mục tiêu Túi Mù đang mở xem ở Nhịp 2A (+50 Điểm & +50 Xu).
 */
export function lockCurrentBlindBoxTarget(db, giverId) {
  const phases = getAllEventPhases(db);
  if (phases.blind_box?.status !== 'open') {
    throw new SecretSantaError(
      403,
      'Sàn Túi Mù hiện không mở để chốt mục tiêu.'
    );
  }
  const state = getOrCreateBlindBoxState(db, giverId);
  if (state.locked_target_id) {
    throw new SecretSantaError(409, 'Bạn đã chốt mục tiêu Túi Mù trước đó rồi.');
  }
  if (!state.preview_recipient_id) {
    throw new SecretSantaError(
      400,
      'Vui lòng chọn và xé 1 Túi Mù trước khi bấm Chốt.'
    );
  }

  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `UPDATE blind_box_states
       SET locked_target_id = ?, locked_at = ?, auction_outcome = 'pending', updated_at = ?
       WHERE giver_id = ?`
    ).run(Number(state.preview_recipient_id), now, now, giverId);

    awardMissionPoints(db, {
      guestId: giverId,
      eventKey: 'blind_box_lock',
      xp: POINT_RULES.BLIND_BOX_LOCK.xp,
      coins: POINT_RULES.BLIND_BOX_LOCK.coins,
      reason: 'Hoàn thành chốt mục tiêu tại Sàn Túi Mù',
      dedupeKey: `blind_box_lock:${giverId}`,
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
}

/**
 * Admin chuyển từ Sàn Túi Mù (2A) sang Phiên Đấu Giá Kín (2B):
 * - Cặp 1-1 không đụng hàng: tự động khóa cứng thành công (0 mất thêm Xu).
 * - Mục tiêu có >= 2 Santa cùng chọn: đưa vào trạng thái 'in_auction'.
 */
export function startAuctionPhaseAdmin(db, cryptoCtx) {
  db.exec('BEGIN IMMEDIATE');
  try {
    updateEventPhase(db, 'blind_box', { status: 'closed' });

    const activeIds = new Set(
      db
        .prepare('SELECT id FROM guests WHERE active = 1')
        .all()
        .map((r) => Number(r.id))
    );
    const assignments = listAllDecryptedAssignments(db, cryptoCtx);
    const assignedGivers = new Set(assignments.map((a) => a.giverId));
    const settledRecipients = new Set(assignments.map((a) => a.recipientId));

    const lockedRows = db
      .prepare(
        'SELECT * FROM blind_box_states WHERE locked_target_id IS NOT NULL ORDER BY locked_at ASC, giver_id ASC'
      )
      .all()
      .filter(
        (r) =>
          activeIds.has(Number(r.giver_id)) &&
          activeIds.has(Number(r.locked_target_id)) &&
          !assignedGivers.has(Number(r.giver_id))
      );

    const byTarget = new Map();
    for (const row of lockedRows) {
      const tid = Number(row.locked_target_id);
      if (!byTarget.has(tid)) byTarget.set(tid, []);
      byTarget.get(tid).push(row);
    }

    let autoLockedCount = 0;
    let contestedTargetsCount = 0;
    let auctionBiddersCount = 0;
    const now = new Date().toISOString();

    for (const [targetId, contenders] of byTarget.entries()) {
      if (settledRecipients.has(targetId)) {
        for (const c of contenders) {
          db.prepare(
            "UPDATE blind_box_states SET auction_outcome = 'lost_auction', locked_target_id = NULL, preview_recipient_id = NULL, updated_at = ? WHERE giver_id = ?"
          ).run(now, Number(c.giver_id));
        }
        continue;
      }

      if (contenders.length === 1) {
        const sole = contenders[0];
        createEncryptedPairingDirect(
          db,
          cryptoCtx,
          Number(sole.giver_id),
          targetId,
          'manual'
        );
        settledRecipients.add(targetId);
        db.prepare(
          "UPDATE blind_box_states SET auction_outcome = 'won_uncontested', updated_at = ? WHERE giver_id = ?"
        ).run(now, Number(sole.giver_id));
        autoLockedCount += 1;
      } else {
        contestedTargetsCount += 1;
        auctionBiddersCount += contenders.length;
        for (const c of contenders) {
          db.prepare(
            "UPDATE blind_box_states SET auction_outcome = 'in_auction', updated_at = ? WHERE giver_id = ?"
          ).run(now, Number(c.giver_id));
        }
      }
    }

    const noContests = contestedTargetsCount === 0;
    updateEventPhase(db, 'auction', {
      status: 'open',
      configPatch: {
        resolved: noContests,
        fallbackOpen: noContests,
      },
    });

    db.exec('COMMIT');
    return {
      autoLockedCount,
      contestedTargetsCount,
      auctionBiddersCount,
      autoOpenedFallback: noContests,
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

/**
 * Người chơi đang trong diện trùng mục tiêu đặt giá Xu kín (Sealed Bid).
 */
export function submitSealedBid(db, giverId, rawBidCoins) {
  const phases = getAllEventPhases(db);
  if (
    phases.auction?.status !== 'open' ||
    Boolean(phases.auction?.config?.resolved)
  ) {
    throw new SecretSantaError(
      403,
      'Phiên Đấu Giá Kín hiện chưa mở hoặc đã kết thúc.'
    );
  }

  const state = getOrCreateBlindBoxState(db, giverId);
  if (state.auction_outcome !== 'in_auction' || !state.locked_target_id) {
    throw new SecretSantaError(
      400,
      'Bạn không nằm trong danh sách cần đấu giá mục tiêu.'
    );
  }

  const bid = Math.trunc(Number(rawBidCoins));
  if (!Number.isFinite(bid) || bid < 0) {
    throw new PointsError(400, 'Số Xu đặt đấu giá phải là số nguyên từ 0 trở lên.');
  }

  const guestRow = db
    .prepare('SELECT coins_balance FROM guests WHERE id = ?')
    .get(giverId);
  const balance = Number(guestRow?.coins_balance || 0);
  if (bid > balance) {
    throw new PointsError(
      400,
      `Bạn chỉ có tối đa ${balance} Xu khả dụng để đặt đấu giá.`
    );
  }

  const now = new Date().toISOString();
  db.prepare(
    'UPDATE blind_box_states SET bid_coins = ?, bid_at = ?, updated_at = ? WHERE giver_id = ?'
  ).run(bid, now, now, giverId);

  return { bidCoins: bid };
}

/**
 * Admin chốt Phiên Đấu Giá Kín -> Xác định người thắng (trừ Xu đã bid), hoàn 100% Xu cho người thua và mở Vòng Chọn Bù 1-1.
 */
export function resolveAuctionAdmin(db, cryptoCtx) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const assignments = listAllDecryptedAssignments(db, cryptoCtx);
    const settledRecipients = new Set(assignments.map((a) => a.recipientId));
    const assignedGivers = new Set(assignments.map((a) => a.giverId));

    const rows = db
      .prepare(
        `SELECT b.*, g.coins_balance
         FROM blind_box_states b
         JOIN guests g ON g.id = b.giver_id
         WHERE b.auction_outcome = 'in_auction'
           AND b.locked_target_id IS NOT NULL
           AND g.active = 1`
      )
      .all();

    const byTarget = new Map();
    for (const r of rows) {
      if (assignedGivers.has(Number(r.giver_id))) continue;
      const tid = Number(r.locked_target_id);
      if (!byTarget.has(tid)) byTarget.set(tid, []);
      byTarget.get(tid).push(r);
    }

    let winnersCount = 0;
    let losersCount = 0;
    const now = new Date().toISOString();

    for (const [targetId, contenders] of byTarget.entries()) {
      if (settledRecipients.has(targetId) || contenders.length === 0) {
        for (const c of contenders) {
          db.prepare(
            "UPDATE blind_box_states SET auction_outcome = 'lost_auction', locked_target_id = NULL, preview_recipient_id = NULL, updated_at = ? WHERE giver_id = ?"
          ).run(now, Number(c.giver_id));
          losersCount += 1;
        }
        continue;
      }

      const withEffectiveBid = contenders.map((c) => ({
        ...c,
        effectiveBid: Math.max(
          0,
          Math.min(Number(c.bid_coins || 0), Number(c.coins_balance || 0))
        ),
      }));

      withEffectiveBid.sort((a, b) => {
        if (b.effectiveBid !== a.effectiveBid) {
          return b.effectiveBid - a.effectiveBid;
        }
        const timeA = String(a.locked_at || '');
        const timeB = String(b.locked_at || '');
        if (timeA !== timeB) return timeA.localeCompare(timeB);
        return Number(a.giver_id) - Number(b.giver_id);
      });

      const winner = withEffectiveBid[0];
      const losers = withEffectiveBid.slice(1);

      if (winner.effectiveBid > 0) {
        spendCoins(db, {
          guestId: Number(winner.giver_id),
          eventKey: 'auction_win',
          coinsCost: winner.effectiveBid,
          reason: `Thắng đấu giá kín mục tiêu Secret Santa (${winner.effectiveBid} Xu)`,
        });
      }

      createEncryptedPairingDirect(
        db,
        cryptoCtx,
        Number(winner.giver_id),
        targetId,
        'manual'
      );
      settledRecipients.add(targetId);

      db.prepare(
        "UPDATE blind_box_states SET auction_outcome = 'won_auction', updated_at = ? WHERE giver_id = ?"
      ).run(now, Number(winner.giver_id));
      winnersCount += 1;

      for (const loser of losers) {
        db.prepare(
          "UPDATE blind_box_states SET auction_outcome = 'lost_auction', locked_target_id = NULL, preview_recipient_id = NULL, updated_at = ? WHERE giver_id = ?"
        ).run(now, Number(loser.giver_id));
        losersCount += 1;
      }
    }

    updateEventPhase(db, 'auction', {
      status: 'open',
      configPatch: { resolved: true, fallbackOpen: true },
    });

    db.exec('COMMIT');
    return { winnersCount, losersCount };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  }
}

/**
 * Người thua đấu giá (hoặc người chưa kịp chọn ở 2A) bấm chọn trực tiếp 1 Túi Mù chưa bị Disable ở Vòng Chọn Bù 1-1.
 */
export function claimFallbackBlindBox(db, cryptoCtx, giverId, slotIndex) {
  const phases = getAllEventPhases(db);
  if (!phases.auction?.config?.fallbackOpen) {
    throw new SecretSantaError(
      403,
      'Vòng Chọn Bù 1-1 hiện chưa mở. Vui lòng đợi BTC chốt phiên Đấu Giá.'
    );
  }

  const activeGuests = db
    .prepare('SELECT * FROM guests WHERE active = 1 ORDER BY id ASC')
    .all()
    .map((r) => ({ ...r }));
  const shuffled = computeShuffledBoxesForGiver(activeGuests, giverId);
  const slot = shuffled.find((s) => s.slotIndex === Number(slotIndex));
  if (!slot) {
    throw new SecretSantaError(400, 'Túi Mù đã chọn không tồn tại.');
  }

  const assignment = claimRecipient(
    db,
    cryptoCtx,
    giverId,
    'manual',
    Number(slot.profile.id)
  );

  const now = new Date().toISOString();
  getOrCreateBlindBoxState(db, giverId);
  db.prepare(
    "UPDATE blind_box_states SET auction_outcome = 'fallback_picked', preview_recipient_id = NULL, locked_target_id = ?, updated_at = ? WHERE giver_id = ?"
  ).run(Number(slot.profile.id), now, giverId);

  awardMissionPoints(db, {
    guestId: giverId,
    eventKey: 'blind_box_lock',
    xp: POINT_RULES.BLIND_BOX_LOCK.xp,
    coins: POINT_RULES.BLIND_BOX_LOCK.coins,
    reason: 'Hoàn thành chọn Túi Mù ở Vòng Chọn Bù',
    dedupeKey: `blind_box_lock:${giverId}`,
  });

  return assignment;
}

/**
 * Admin tự động ghép ngẫu nhiên 1-1 (derangement không ai trùng chính mình) cho toàn bộ những người còn sót cuối giờ.
 */
export function autoMatchRemainingStragglersAdmin(db, cryptoCtx) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const activeGuests = db
      .prepare('SELECT id FROM guests WHERE active = 1 ORDER BY id ASC')
      .all()
      .map((r) => Number(r.id));
    const activeSet = new Set(activeGuests);

    const assignments = listAllDecryptedAssignments(db, cryptoCtx).filter(
      (a) => activeSet.has(a.giverId) && activeSet.has(a.recipientId)
    );
    const assignedGivers = new Set(assignments.map((a) => a.giverId));
    const claimedRecipients = new Set(assignments.map((a) => a.recipientId));

    const givers = activeGuests.filter((id) => !assignedGivers.has(id));
    const recipients = activeGuests.filter((id) => !claimedRecipients.has(id));

    if (givers.length === 0) {
      db.exec('COMMIT');
      return { matchedCount: 0 };
    }
    if (givers.length !== recipients.length) {
      throw new SecretSantaError(
        409,
        'Số người chưa tặng và số người chưa nhận không khớp nhau. Hãy kiểm tra lại danh sách active.'
      );
    }
    if (givers.length === 1 && givers[0] === recipients[0]) {
      throw new SecretSantaError(
        409,
        'Chỉ còn 1 người duy nhất tự trùng với chính mình — cần reset 1 lượt chọn bất kỳ để đảo cặp.'
      );
    }

    // Xáo ngẫu nhiên danh sách người nhận rồi sửa điểm tự trùng (derangement)
    const pool = [...recipients];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = crypto.randomInt(i + 1);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    for (let i = 0; i < givers.length; i++) {
      if (givers[i] === pool[i]) {
        const swapIdx = i === 0 ? 1 : 0;
        [pool[i], pool[swapIdx]] = [pool[swapIdx], pool[i]];
      }
    }

    for (let i = 0; i < givers.length; i++) {
      createEncryptedPairingDirect(db, cryptoCtx, givers[i], pool[i], 'random');
    }

    db.exec('COMMIT');
    return { matchedCount: givers.length };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  }
}
