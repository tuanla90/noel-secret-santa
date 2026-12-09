import crypto from 'node:crypto';
import { formatGuestPublicProfile } from './db.js';

export class SecretSantaError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const DEFAULT_CHECKLIST = {
  chooseGift: false,
  stickId: false,
  miniSurprise: false,
  keepSecret: false,
};

function sanitizeChecklist(raw) {
  return {
    chooseGift: Boolean(raw?.chooseGift),
    stickId: Boolean(raw?.stickId),
    miniSurprise: Boolean(raw?.miniSurprise),
    keepSecret: Boolean(raw?.keepSecret),
  };
}

export function listAllDecryptedAssignments(db, cryptoCtx) {
  const rows = db
    .prepare(
      'SELECT id, giver_hmac, recipient_hmac, gift_code_hmac, payload_enc, gift_dropped_off, dropped_off_at, created_at FROM assignments ORDER BY created_at ASC'
    )
    .all()
    .map((r) => ({ ...r }));

  return rows.map((row) => {
    const dec = cryptoCtx.decryptJson(row.payload_enc);
    return {
      id: Number(row.id),
      giverId: Number(dec.giverId),
      recipientId: Number(dec.recipientId),
      giftCode: String(dec.giftCode),
      method: dec.method === 'random' ? 'random' : 'manual',
      checklist: sanitizeChecklist(dec.checklist),
      giftDroppedOff: Boolean(row.gift_dropped_off),
      droppedOffAt: row.dropped_off_at || null,
      createdAt: String(dec.createdAt || row.created_at),
      giverHmac: row.giver_hmac,
      recipientHmac: row.recipient_hmac,
    };
  });
}

export function listAnonymousGiftCodes(db, cryptoCtx) {
  return listAllDecryptedAssignments(db, cryptoCtx)
    .map((a) => ({
      giftCode: a.giftCode,
      giftDroppedOff: a.giftDroppedOff,
      droppedOffAt: a.droppedOffAt,
    }))
    .sort((a, b) => a.giftCode.localeCompare(b.giftCode));
}

export function computeEligibleRecipients(db, cryptoCtx, giverId) {
  const activeGuests = db
    .prepare('SELECT * FROM guests WHERE active = 1 ORDER BY id ASC')
    .all()
    .map((r) => ({ ...r }));

  const activeIdSet = new Set(activeGuests.map((g) => Number(g.id)));
  const assignments = listAllDecryptedAssignments(db, cryptoCtx).filter(
    (a) => activeIdSet.has(a.giverId) && activeIdSet.has(a.recipientId)
  );
  const pickedGiverIds = new Set(assignments.map((a) => a.giverId));
  const claimedRecipientIds = new Set(assignments.map((a) => a.recipientId));

  const remainingGivers = activeGuests.filter((g) => !pickedGiverIds.has(Number(g.id)));
  const allOtherGuests = activeGuests.filter((r) => Number(r.id) !== Number(giverId));
  const unclaimedCandidates = allOtherGuests.filter(
    (r) => !claimedRecipientIds.has(Number(r.id))
  );

  let eligible = unclaimedCandidates;
  let deadlockGuardActive = false;

  if (remainingGivers.length === 2) {
    const otherGiver = remainingGivers.find((g) => Number(g.id) !== Number(giverId));
    if (otherGiver && !claimedRecipientIds.has(Number(otherGiver.id))) {
      eligible = unclaimedCandidates.filter(
        (r) => Number(r.id) === Number(otherGiver.id)
      );
      deadlockGuardActive = true;
    }
  }

  const eligibleIdSet = new Set(eligible.map((g) => Number(g.id)));
  const candidates = allOtherGuests.map((row) => {
    const id = Number(row.id);
    const alreadyClaimed = claimedRecipientIds.has(id);
    const canPick = eligibleIdSet.has(id);
    return {
      ...formatGuestPublicProfile(row),
      alreadyClaimed,
      lockedByDeadlockGuard: !alreadyClaimed && !canPick,
      canPick,
    };
  });

  return {
    eligible: eligible.map(formatGuestPublicProfile),
    candidates,
    deadlockGuardActive,
    totalActive: activeGuests.length,
    remainingGiverCount: remainingGivers.length,
  };
}

export function getAssignmentForGiver(db, cryptoCtx, giverId) {
  const giverHmac = cryptoCtx.blindIndex('giver', giverId);
  const row = db
    .prepare(
      'SELECT id, payload_enc, gift_dropped_off, dropped_off_at, created_at FROM assignments WHERE giver_hmac = ?'
    )
    .get(giverHmac);

  if (!row) return null;
  const r = { ...row };
  const dec = cryptoCtx.decryptJson(r.payload_enc);

  const recipientRow = db
    .prepare('SELECT * FROM guests WHERE id = ?')
    .get(Number(dec.recipientId));
  if (!recipientRow) return null;

  return {
    method: dec.method === 'random' ? 'random' : 'manual',
    giftCode: String(dec.giftCode),
    checklist: sanitizeChecklist(dec.checklist),
    giftDroppedOff: Boolean(r.gift_dropped_off),
    droppedOffAt: r.dropped_off_at || null,
    createdAt: String(dec.createdAt || r.created_at),
    recipient: formatGuestPublicProfile(recipientRow),
  };
}

export function claimRecipient(db, cryptoCtx, giverId, mode, recipientId) {
  if (mode !== 'manual' && mode !== 'random') {
    throw new SecretSantaError(400, 'Hình thức chọn không hợp lệ.');
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    const giverRow = db.prepare('SELECT * FROM guests WHERE id = ?').get(giverId);
    if (!giverRow || !giverRow.active) {
      throw new SecretSantaError(404, 'Tài khoản khách mời không còn hoạt động.');
    }

    const giverHmac = cryptoCtx.blindIndex('giver', giverId);
    const existingAssignment = db
      .prepare('SELECT id FROM assignments WHERE giver_hmac = ?')
      .get(giverHmac);
    if (existingAssignment) {
      throw new SecretSantaError(
        409,
        'Bạn đã chốt người nhận quà Secret Santa rồi. Mỗi người chỉ được chọn 1 lần.'
      );
    }

    const { eligible } = computeEligibleRecipients(db, cryptoCtx, giverId);
    if (eligible.length === 0) {
      throw new SecretSantaError(
        409,
        'Hiện không còn ai hợp lệ để chọn. Hãy báo chủ tiệc kiểm tra lại danh sách nhé!'
      );
    }

    let chosen;
    if (mode === 'manual') {
      const targetId = Number(recipientId);
      if (!Number.isInteger(targetId)) {
        throw new SecretSantaError(400, 'Vui lòng chọn một người nhận hợp lệ.');
      }
      if (targetId === Number(giverId)) {
        throw new SecretSantaError(400, 'Bạn không thể tự chọn chính mình được nhé.');
      }
      chosen = eligible.find((g) => Number(g.id) === targetId);
      if (!chosen) {
        throw new SecretSantaError(
          409,
          'Người này vừa được bạn khác chọn hoặc tạm khóa để tránh kẹt lượt cuối. Hãy chọn người khác hoặc bấm Chọn Ngẫu Nhiên.'
        );
      }
    } else {
      const randomIndex = crypto.randomInt(eligible.length);
      chosen = eligible[randomIndex];
    }

    // Generate unique NOEL-XXXX gift tag code
    let giftCode = '';
    let giftCodeHmac = '';
    for (let attempt = 0; attempt < 15; attempt++) {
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
    const recipientHmac = cryptoCtx.blindIndex('recipient', chosen.id);
    const payloadEnc = cryptoCtx.encryptJson({
      giverId: Number(giverId),
      recipientId: Number(chosen.id),
      giftCode,
      method: mode,
      checklist: { ...DEFAULT_CHECKLIST },
      createdAt: now,
    });

    db.prepare(
      `INSERT INTO assignments (
        giver_hmac, recipient_hmac, gift_code_hmac, payload_enc,
        gift_dropped_off, dropped_off_at, created_at
      ) VALUES (?, ?, ?, ?, 0, NULL, ?)`
    ).run(giverHmac, recipientHmac, giftCodeHmac, payloadEnc, now);

    db.exec('COMMIT');
    return getAssignmentForGiver(db, cryptoCtx, giverId);
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    if (err instanceof SecretSantaError) {
      throw err;
    }
    if (err && typeof err.message === 'string' && err.message.includes('UNIQUE')) {
      throw new SecretSantaError(
        409,
        'Người này vừa được bạn khác chọn ngay trước đó một tích tắc. Vui lòng chọn lại!'
      );
    }
    throw err;
  }
}

export function updateChecklist(db, cryptoCtx, giverId, nextChecklist) {
  const giverHmac = cryptoCtx.blindIndex('giver', giverId);
  const row = db
    .prepare('SELECT id, payload_enc FROM assignments WHERE giver_hmac = ?')
    .get(giverHmac);
  if (!row) {
    throw new SecretSantaError(404, 'Bạn chưa chốt người nhận quà Secret Santa.');
  }
  const dec = cryptoCtx.decryptJson(row.payload_enc);
  dec.checklist = sanitizeChecklist(nextChecklist);
  const updatedEnc = cryptoCtx.encryptJson(dec);
  db.prepare('UPDATE assignments SET payload_enc = ? WHERE id = ?').run(
    updatedEnc,
    row.id
  );
  return getAssignmentForGiver(db, cryptoCtx, giverId);
}

export function lookupByGiftCode(db, cryptoCtx, giftCode) {
  const clean = String(giftCode || '').trim().toUpperCase();
  if (!/^NOEL-[A-Z0-9]{4}$/.test(clean)) {
    throw new SecretSantaError(400, 'Mã ID hộp quà phải có dạng NOEL-XXXX.');
  }
  const hmac = cryptoCtx.blindIndex('giftCode', clean);
  const row = db
    .prepare(
      'SELECT id, payload_enc, gift_dropped_off, dropped_off_at, created_at FROM assignments WHERE gift_code_hmac = ?'
    )
    .get(hmac);
  if (!row) {
    throw new SecretSantaError(404, `Không tìm thấy hộp quà nào có mã ${clean}.`);
  }
  const dec = cryptoCtx.decryptJson(row.payload_enc);
  return {
    id: Number(row.id),
    giftCode: String(dec.giftCode),
    giverId: Number(dec.giverId),
    recipientId: Number(dec.recipientId),
    method: dec.method,
    giftDroppedOff: Boolean(row.gift_dropped_off),
    droppedOffAt: row.dropped_off_at || null,
    createdAt: String(dec.createdAt || row.created_at),
  };
}

export function markGiftDroppedOff(db, cryptoCtx, giftCode, droppedOff = true) {
  const clean = String(giftCode || '').trim().toUpperCase();
  if (!/^NOEL-[A-Z0-9]{4}$/.test(clean)) {
    throw new SecretSantaError(400, 'Mã ID hộp quà phải có dạng NOEL-XXXX.');
  }
  const hmac = cryptoCtx.blindIndex('giftCode', clean);
  const row = db
    .prepare('SELECT id FROM assignments WHERE gift_code_hmac = ?')
    .get(hmac);
  if (!row) {
    throw new SecretSantaError(404, `Không tìm thấy hộp quà nào có mã ${clean}.`);
  }
  const now = droppedOff ? new Date().toISOString() : null;
  db.prepare(
    'UPDATE assignments SET gift_dropped_off = ?, dropped_off_at = ? WHERE id = ?'
  ).run(droppedOff ? 1 : 0, now, row.id);

  return {
    ok: true,
    giftCode: clean,
    giftDroppedOff: Boolean(droppedOff),
    droppedOffAt: now,
  };
}
