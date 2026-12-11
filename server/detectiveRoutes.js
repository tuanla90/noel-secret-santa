import crypto from 'node:crypto';
import { formatGuestPublicProfile } from './db.js';
import { getAllEventPhases } from './gamificationDb.js';
import {
  POINT_RULES,
  PointsError,
  awardMissionPoints,
  spendCoins,
} from './pointsEngine.js';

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
 * Đăng ký các route cho Event 5 (Quẻ Bói Hợp Cạ) và Event 6 (Phòng Thám Tử Soi Ngược, Radar Loại Trừ Nhiễu & Đoán Santa).
 * @param {object} params Tham số khởi tạo
 */
export function registerDetectiveAndFortuneRoutes({
  app,
  db,
  cryptoCtx,
  requireGuest,
  findIncomingSantaRow,
  getOrCreateDetectiveRow,
  refreshGuestPayload,
  handleDomainError,
}) {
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

  // --- Event 6: Mua Hint Tag ẩn của Santa ---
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

  // --- Event 6: Mua Hint "Điều Santa không thích" ---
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

  // --- Event 6: Radar Loại Trừ Nhiễu (-60 Xu / lần, tối đa 3 lần, mỗi lần gạch tên 5 người chắc chắn KHÔNG phải Santa) ---
  app.post('/api/events/detective/radar', requireGuest, (req, res) => {
    try {
      const phases = getAllEventPhases(db);
      if (
        phases.guess_santa?.status !== 'open' ||
        Boolean(phases.guess_santa?.config?.scored)
      ) {
        return res.status(403).json({
          error: 'Phòng Thám Tử Đoán Santa hiện chưa mở hoặc đã khóa sổ.',
        });
      }

      const santaRow = findIncomingSantaRow(db, cryptoCtx, req.guest.id);
      if (!santaRow) {
        return res.status(409).json({
          error: 'Chưa có dữ liệu Santa tặng quà cho bạn để quét Radar.',
        });
      }

      const detRow = getOrCreateDetectiveRow(db, req.guest.id);
      const radarUses = Number(detRow.radar_uses || 0);
      if (radarUses >= POINT_RULES.DETECTIVE_RADAR_MAX_USES) {
        throw new PointsError(
          400,
          `Bạn đã sử dụng hết ${POINT_RULES.DETECTIVE_RADAR_MAX_USES}/${POINT_RULES.DETECTIVE_RADAR_MAX_USES} lượt quét Radar Loại Trừ Nhiễu.`
        );
      }

      const realSantaId = Number(santaRow.id);
      const alreadyEliminated = safeParseArray(detRow.eliminated_ids_json).map(
        Number
      );
      const eliminatedSet = new Set(alreadyEliminated);

      const nonSantaCandidates = db
        .prepare(
          'SELECT id FROM guests WHERE active = 1 AND id != ? AND id != ? ORDER BY id ASC'
        )
        .all(Number(req.guest.id), realSantaId)
        .map((r) => Number(r.id))
        .filter((id) => !eliminatedSet.has(id));

      // Luôn giữ lại tối thiểu 2 nghi phạm nhiễu bên cạnh Santa thật để không lộ đáp án trực tiếp
      const maxBatch = Math.min(
        POINT_RULES.DETECTIVE_RADAR_BATCH,
        Math.max(0, nonSantaCandidates.length - 2)
      );
      if (maxBatch <= 0) {
        throw new PointsError(
          400,
          'Danh sách nghi phạm còn lại đã quá ít, không thể quét loại trừ thêm (Hệ thống KHÔNG trừ Xu của bạn!).'
        );
      }

      // Xáo ngẫu nhiên bằng crypto.randomInt rồi lấy maxBatch người không phải Santa
      const pool = [...nonSantaCandidates];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = crypto.randomInt(i + 1);
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      const newlyEliminated = pool.slice(0, maxBatch);
      const nextEliminated = [...alreadyEliminated, ...newlyEliminated];
      const now = new Date().toISOString();

      db.exec('BEGIN IMMEDIATE');
      try {
        spendCoins(db, {
          guestId: req.guest.id,
          eventKey: 'detective_radar',
          coinsCost: POINT_RULES.COST_DETECTIVE_RADAR,
          reason: `Quét Radar Loại Trừ Nhiễu lần ${radarUses + 1} (loại ${newlyEliminated.length} nghi phạm không phải Santa)`,
        });
        db.prepare(
          'UPDATE santa_detective SET eliminated_ids_json = ?, radar_uses = ?, updated_at = ? WHERE recipient_id = ?'
        ).run(JSON.stringify(nextEliminated), radarUses + 1, now, req.guest.id);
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
        ...refreshGuestPayload(req.guest.id),
        radarEliminatedCount: newlyEliminated.length,
      });
    } catch (err) {
      return handleDomainError(err, res);
    }
  });

  // --- Event 6: Chốt Nghi phạm #1 & #2 ---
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
}
