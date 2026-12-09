import {
  PHASE_KEYS,
  getAllEventPhases,
  updateEventPhase,
} from './gamificationDb.js';
import {
  POINT_RULES,
  awardMissionPoints,
  computeFullLeaderboard,
  getPublicAnonymousTop10,
} from './pointsEngine.js';
import {
  autoMatchRemainingStragglersAdmin,
  resolveAuctionAdmin,
  startAuctionPhaseAdmin,
} from './blindBoxAuction.js';
import { listAllDecryptedAssignments } from './secretSanta.js';

function escapeCsvCell(value) {
  const str = String(value ?? '').replace(/\r?\n/g, ' ').trim();
  if (/[",;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Đăng ký các route Admin điều phối Chuỗi 6 Sự Kiện, Đấu Giá Kín, Chấm điểm Đoán Santa và Xuất CSV.
 * @param {object} params Tham số khởi tạo
 */
export function registerAdminEventsRoutes({
  app,
  db,
  cryptoCtx,
  requireAdmin,
  handleDomainError,
}) {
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

    // Khi BTC mở lại Vòng Quay Chính (2A - blind_box), tự động đóng pha Đấu Giá / Chọn Bù cũ để tránh đè luồng
    if (phaseKey === 'blind_box' && patch.status === 'open') {
      updateEventPhase(db, 'auction', {
        status: 'closed',
        configPatch: { resolved: false, fallbackOpen: false },
      });
    }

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
