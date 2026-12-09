import crypto from 'node:crypto';
import { formatGuestPublicProfile } from './db.js';
import { getAllEventPhases } from './gamificationDb.js';
import {
  POINT_RULES,
  awardMissionPoints,
  spendCoins,
} from './pointsEngine.js';
import {
  DEFAULT_CHECKLIST,
  SecretSantaError,
  claimRecipient,
  computeEligibleRecipients,
  getAssignmentForGiver,
  listAllDecryptedAssignments,
} from './secretSanta.js';

/**
 * Lấy mức Xu của tùy chọn Mua Chỉ Định Trực Tiếp (ưu tiên cấu hình BTC trong event_phases, mặc định 120 Xu).
 * @param {Record<string, { config?: Record<string, unknown> }>} phases Bản đồ cấu hình sự kiện
 */
export function getDirectPickCost(phases) {
  const raw = phases?.blind_box?.config?.directPickCost;
  if (raw !== undefined && raw !== null && Number.isFinite(Number(raw))) {
    return Math.max(0, Math.min(1000, Math.trunc(Number(raw))));
  }
  return POINT_RULES.COST_DIRECT_PICK;
}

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
 * Tạo bản ghi assignment mã hóa AES-256-GCM trực tiếp (dùng khi Admin ghép tự động cuối giờ).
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
 * Sinh thứ tự 38 Hồ Sơ cố định riêng cho từng người chơi (mỗi người thấy một trật tự khác nhau
 * để ngồi cạnh nhau cũng không lộ Hồ sơ #05 là ai, và không lộ guestId ra network).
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
 * Xây dựng dữ liệu Vòng Quay May Mắn + Bộ Lọc Sở Thích cho một người chơi.
 * Ai đã được người khác bấm Chấp Nhận sẽ khóa ngay (`settled = true`, hiển thị Disabled).
 * @param {import('node:sqlite').DatabaseSync} db Kết nối SQLite
 * @param {object} cryptoCtx Ngữ cảnh mã hóa
 * @param {number} giverId ID người chơi
 */
export function getBlindBoxArenaPayload(db, cryptoCtx, giverId) {
  const phases = getAllEventPhases(db);
  const blindBoxOpen = phases.blind_box?.status === 'open';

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

  const eligibleIdSet = !hasFinalAssignment
    ? new Set(
        computeEligibleRecipients(db, cryptoCtx, giverId).eligible.map((g) =>
          Number(g.id)
        )
      )
    : new Set();

  const myRawState = getOrCreateBlindBoxState(db, giverId);
  const purchasedTags = safeParseArray(myRawState.purchased_tags_json).map((t) =>
    String(t)
  );
  const purchasedSet = new Set(purchasedTags);

  const shuffled = computeShuffledBoxesForGiver(activeGuests, giverId);

  const boxes = shuffled.map((slot) => {
    const rid = Number(slot.profile.id);
    const settled = settledRecipientIds.has(rid);
    const lockedByDeadlockGuard =
      !hasFinalAssignment && !settled && !eligibleIdSet.has(rid);
    const matchedPurchasedTags = slot.profile.hobbiesTags.filter((t) =>
      purchasedSet.has(t)
    );

    return {
      slotIndex: slot.slotIndex,
      label: `Hồ sơ #${String(slot.slotIndex).padStart(2, '0')}`,
      settled,
      lockedByDeadlockGuard,
      hobbiesTags: slot.profile.hobbiesTags,
      hobbiesNote: slot.profile.hobbiesNote,
      wishlistCount: slot.profile.wishlist.length,
      matchedPurchasedTags,
    };
  });

  const findSlotByRecipientId = (rid) =>
    shuffled.find((s) => Number(s.profile.id) === Number(rid)) || null;

  const rawPreviewId = myRawState.preview_recipient_id
    ? Number(myRawState.preview_recipient_id)
    : null;
  const previewStillAvailable =
    rawPreviewId !== null && eligibleIdSet.has(rawPreviewId);

  const previewSlot =
    !hasFinalAssignment && previewStillAvailable
      ? findSlotByRecipientId(rawPreviewId)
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
    hasFinalAssignment,
    filterTagCost: POINT_RULES.COST_FILTER_TAG,
    directPickCost: getDirectPickCost(phases),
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
          }
        : null,
    },
  };
}

/**
 * Mua bộ lọc 1 Tag sở thích (30 Xu) để thu nhỏ số người trong Vòng Quay May Mắn.
 * Nếu không có hồ sơ hợp lệ nào khớp Tag, không trừ Xu.
 */
export function purchaseTagFilterForBlindBox(db, cryptoCtx, giverId, rawTag) {
  const phases = getAllEventPhases(db);
  if (phases.blind_box?.status !== 'open') {
    throw new SecretSantaError(
      403,
      'Vòng Quay Secret Santa hiện chưa mở hoặc đã khép lại.'
    );
  }
  const tag = String(rawTag || '').trim();
  if (!tag) {
    throw new SecretSantaError(400, 'Vui lòng chọn một thẻ sở thích để lọc.');
  }

  const assignments = listAllDecryptedAssignments(db, cryptoCtx);
  if (assignments.some((a) => a.giverId === Number(giverId))) {
    throw new SecretSantaError(
      409,
      'Bạn đã chốt người nhận rồi nên không cần mua thêm bộ lọc.'
    );
  }

  const state = getOrCreateBlindBoxState(db, giverId);
  const purchased = safeParseArray(state.purchased_tags_json).map(String);
  if (purchased.includes(tag)) {
    return { charged: 0, matchedCount: 0, alreadyOwned: true };
  }

  const eligibleIdSet = new Set(
    computeEligibleRecipients(db, cryptoCtx, giverId).eligible.map((g) =>
      Number(g.id)
    )
  );
  const activeGuests = db
    .prepare('SELECT * FROM guests WHERE active = 1 ORDER BY id ASC')
    .all()
    .map((r) => ({ ...r }));
  const shuffled = computeShuffledBoxesForGiver(activeGuests, giverId);
  const matchedCount = shuffled.filter(
    (s) =>
      eligibleIdSet.has(Number(s.profile.id)) &&
      s.profile.hobbiesTags.includes(tag)
  ).length;

  if (matchedCount === 0) {
    return { charged: 0, matchedCount: 0, alreadyOwned: false };
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    spendCoins(db, {
      guestId: giverId,
      eventKey: 'blind_box_filter',
      coinsCost: POINT_RULES.COST_FILTER_TAG,
      reason: `Mua bộ lọc Vòng Quay theo sở thích "${tag}"`,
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
 * Quay Vòng Quay May Mắn (lần đầu 0 Xu) hoặc Reroll đổi sang ứng viên khác (lần 1: 50 Xu, lần 2: 80 Xu).
 * Chỉ bốc trong các ứng viên chưa bị ai chốt và hợp lệ chống kẹt cặp cuối.
 */
export function openOrRerollBlindBox(
  db,
  cryptoCtx,
  giverId,
  { slotIndex, isReroll = false, activeFilterTags = [] }
) {
  const phases = getAllEventPhases(db);
  if (phases.blind_box?.status !== 'open') {
    throw new SecretSantaError(
      403,
      'Vòng Quay Secret Santa hiện chưa được BTC mở hoặc đã khép lại.'
    );
  }

  const assignments = listAllDecryptedAssignments(db, cryptoCtx);
  if (assignments.some((a) => a.giverId === Number(giverId))) {
    throw new SecretSantaError(409, 'Bạn đã khóa người nhận chính thức rồi.');
  }

  const state = getOrCreateBlindBoxState(db, giverId);
  const purchasedSet = new Set(
    safeParseArray(state.purchased_tags_json).map(String)
  );
  const requestedTags = Array.isArray(activeFilterTags)
    ? activeFilterTags
        .map((t) => String(t || '').trim())
        .filter((t) => t && purchasedSet.has(t))
    : [];

  const eligibleIdSet = new Set(
    computeEligibleRecipients(db, cryptoCtx, giverId).eligible.map((g) =>
      Number(g.id)
    )
  );
  const activeGuests = db
    .prepare('SELECT * FROM guests WHERE active = 1 ORDER BY id ASC')
    .all()
    .map((r) => ({ ...r }));
  const shuffled = computeShuffledBoxesForGiver(activeGuests, giverId);
  let availableSlots = shuffled.filter((s) =>
    eligibleIdSet.has(Number(s.profile.id))
  );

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

  // Nếu ứng viên đang preview vừa bị người khác nhanh tay khóa mất thì cho quay lại miễn phí (không tính là reroll)
  const currentPreviewId = state.preview_recipient_id
    ? Number(state.preview_recipient_id)
    : null;
  const hasCurrentPreview =
    currentPreviewId !== null && eligibleIdSet.has(currentPreviewId);

  if (hasCurrentPreview && !isReroll) {
    throw new SecretSantaError(
      409,
      'Bạn đang có kết quả vừa quay. Hãy bấm Chấp Nhận để khóa người nhận hoặc dùng Xu bấm Quay Lại.'
    );
  }

  const rerollCount = Number(state.reroll_count || 0);
  if (hasCurrentPreview && rerollCount >= 2) {
    throw new SecretSantaError(
      400,
      'Bạn đã dùng hết tối đa 2 lượt Quay Lại. Hãy bấm Chấp Nhận người nhận hiện tại nhé!'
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
        'Hồ sơ này không hợp lệ hoặc vừa được người khác chốt.'
      );
    }
    if (
      hasCurrentPreview &&
      Number(targetSlot.profile.id) === currentPreviewId
    ) {
      throw new SecretSantaError(
        400,
        'Bạn đang mở chính hồ sơ này rồi — hãy quay lại sang hồ sơ khác.'
      );
    }
  } else {
    const unseen = availableSlots.filter(
      (s) =>
        !seenIds.includes(Number(s.profile.id)) &&
        Number(s.profile.id) !== currentPreviewId
    );
    const pool =
      unseen.length > 0
        ? unseen
        : availableSlots.filter(
            (s) => Number(s.profile.id) !== currentPreviewId
          );
    if (pool.length === 0) {
      throw new SecretSantaError(409, 'Không còn hồ sơ khác để Quay Lại.');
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
        reason: `Quay lại Vòng Quay May Mắn lần ${rerollCount + 1}`,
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
 * Người chơi bấm "Chấp Nhận": Khóa cứng ngay cặp ghép 1-1 (`assignments`),
 * cộng +50 Điểm & +50 Xu, và vô hiệu hóa ứng viên này để người khác không chọn được nữa.
 */
export function lockCurrentBlindBoxTarget(db, cryptoCtx, giverId) {
  const phases = getAllEventPhases(db);
  if (phases.blind_box?.status !== 'open') {
    throw new SecretSantaError(
      403,
      'Vòng Quay Secret Santa hiện không mở để chốt người nhận.'
    );
  }

  const state = getOrCreateBlindBoxState(db, giverId);
  if (!state.preview_recipient_id) {
    throw new SecretSantaError(
      400,
      'Vui lòng bấm quay Vòng Quay May Mắn trước khi bấm Chấp Nhận.'
    );
  }

  const targetId = Number(state.preview_recipient_id);
  const { eligible } = computeEligibleRecipients(db, cryptoCtx, giverId);
  const stillAvailable = eligible.some((g) => Number(g.id) === targetId);
  if (!stillAvailable) {
    db.prepare(
      'UPDATE blind_box_states SET preview_recipient_id = NULL, updated_at = ? WHERE giver_id = ?'
    ).run(new Date().toISOString(), giverId);
    throw new SecretSantaError(
      409,
      'Đồng nghiệp này vừa được một Santa khác nhanh tay khóa trước! Hệ thống đã mở lại lượt quay miễn phí (không trừ Xu) để bạn quay người khác ngay.'
    );
  }

  const assignment = claimRecipient(db, cryptoCtx, giverId, 'manual', targetId);

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE blind_box_states
     SET preview_recipient_id = NULL,
         locked_target_id = ?,
         locked_at = ?,
         auction_outcome = 'locked',
         updated_at = ?
     WHERE giver_id = ?`
  ).run(targetId, now, now, giverId);

  awardMissionPoints(db, {
    guestId: giverId,
    eventKey: 'blind_box_lock',
    xp: POINT_RULES.BLIND_BOX_LOCK.xp,
    coins: POINT_RULES.BLIND_BOX_LOCK.coins,
    reason: 'Hoàn thành chốt người nhận tại Vòng Quay Secret Santa',
    dedupeKey: `blind_box_lock:${giverId}`,
  });

  return assignment;
}

/**
 * Người chơi dùng Xu Mua Chỉ Định Trực Tiếp 1 người nhận (theo ID tên thật hoặc theo Hồ sơ #slotIndex):
 * Trừ Xu chỉ định (không làm giảm Điểm Xếp Hạng), khóa cứng cặp 1-1 ngay lập tức và cộng thưởng chốt cặp (+50 Điểm & +50 Xu).
 */
export function directPickBlindBoxTarget(
  db,
  cryptoCtx,
  giverId,
  { recipientId, slotIndex }
) {
  const phases = getAllEventPhases(db);
  if (phases.blind_box?.status !== 'open') {
    throw new SecretSantaError(
      403,
      'Vòng Quay & Mua Chỉ Định Secret Santa hiện chưa được BTC mở hoặc đã khép lại.'
    );
  }

  const directPickCost = getDirectPickCost(phases);
  const activeGuests = db
    .prepare('SELECT * FROM guests WHERE active = 1 ORDER BY id ASC')
    .all()
    .map((r) => ({ ...r }));

  let targetId = null;
  if (recipientId !== undefined && recipientId !== null && recipientId !== '') {
    targetId = Number(recipientId);
  } else if (slotIndex !== undefined && slotIndex !== null && slotIndex !== '') {
    const shuffled = computeShuffledBoxesForGiver(activeGuests, giverId);
    const slot = shuffled.find((s) => s.slotIndex === Number(slotIndex));
    if (!slot) {
      throw new SecretSantaError(400, 'Hồ sơ chỉ định không tồn tại.');
    }
    targetId = Number(slot.profile.id);
  }

  if (!Number.isInteger(targetId) || targetId <= 0) {
    throw new SecretSantaError(
      400,
      'Vui lòng chọn một đồng nghiệp hoặc một hồ sơ hợp lệ để mua chỉ định.'
    );
  }
  if (targetId === Number(giverId)) {
    throw new SecretSantaError(400, 'Bạn không thể tự chọn chính mình.');
  }

  getOrCreateBlindBoxState(db, giverId);

  db.exec('BEGIN IMMEDIATE');
  try {
    const giverHmac = cryptoCtx.blindIndex('giver', giverId);
    const existingAssignment = db
      .prepare('SELECT id FROM assignments WHERE giver_hmac = ?')
      .get(giverHmac);
    if (existingAssignment) {
      throw new SecretSantaError(
        409,
        'Bạn đã khóa người nhận Secret Santa rồi. Mỗi người chỉ chọn 1 lần.'
      );
    }

    const { eligible } = computeEligibleRecipients(db, cryptoCtx, giverId);
    const chosen = eligible.find((g) => Number(g.id) === targetId);
    if (!chosen) {
      throw new SecretSantaError(
        409,
        'Đồng nghiệp này vừa được người khác khóa trước hoặc đang tạm khóa chống kẹt cặp cuối (Hệ thống KHÔNG trừ Xu của bạn!).'
      );
    }

    if (directPickCost > 0) {
      spendCoins(db, {
        guestId: giverId,
        eventKey: 'blind_box_direct_pick',
        coinsCost: directPickCost,
        reason: `Mua vé Chỉ Định Trực Tiếp người nhận Secret Santa (-${directPickCost} Xu)`,
      });
    }

    createEncryptedPairingDirect(db, cryptoCtx, giverId, targetId, 'manual');

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE blind_box_states
       SET preview_recipient_id = NULL,
           locked_target_id = ?,
           locked_at = ?,
           auction_outcome = 'direct_picked',
           updated_at = ?
       WHERE giver_id = ?`
    ).run(targetId, now, now, giverId);

    awardMissionPoints(db, {
      guestId: giverId,
      eventKey: 'blind_box_lock',
      xp: POINT_RULES.BLIND_BOX_LOCK.xp,
      coins: POINT_RULES.BLIND_BOX_LOCK.coins,
      reason: 'Hoàn thành chốt người nhận Secret Santa',
      dedupeKey: `blind_box_lock:${giverId}`,
    });

    db.exec('COMMIT');
    return getAssignmentForGiver(db, cryptoCtx, giverId);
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
 * Admin tự động ghép ngẫu nhiên 1-1 (derangement không ai trùng chính mình) cho toàn bộ những người chưa quay cuối giờ.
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
