import {
  clearAdminSessionCookie,
  safeCompareText,
  setAdminSessionCookie,
} from './auth.js';
import {
  formatCabinetDeclaration,
  formatEventRow,
  formatGuestPublicProfile,
  getGoogleAuthConfig,
  normalizeGuestName,
} from './db.js';
import {
  clearGamificationTables,
  getAllEventPhases,
  updateEventPhase,
} from './gamificationDb.js';
import {
  findDirectoryEntryByName,
  isValidEmailFormat,
  normalizeEmployeeCode,
  normalizeNcbEmail,
  parseBulkGuestLine,
} from './guestDirectory.js';
import {
  POINT_RULES,
  awardMissionPoints,
  computeFullLeaderboard,
  syncCabinetApprovalRewards,
} from './pointsEngine.js';
import {
  SecretSantaError,
  listAllDecryptedAssignments,
  listAnonymousGiftCodes,
  lookupByGiftCode,
  markGiftDroppedOff,
} from './secretSanta.js';

const VALID_CABINET_STATUS = new Set(['pending', 'approved', 'rejected']);

function isValidHttpUrl(url) {
  if (!url) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Đăng ký các route Quản trị (/api/admin/*) tách biệt khỏi server/index.js để đảm bảo mô-đun hóa < 1000 dòng.
 * @param {object} params Tham số khởi tạo
 */
export function registerAdminCoreRoutes({
  app,
  db,
  cryptoCtx,
  adminPassword,
  sessionSecret,
  isAuthenticatedAdmin,
  requireAdmin,
  computeSponsorAmount,
}) {
  // --- Admin Auth ---
  app.post('/api/admin/login', (req, res) => {
    const password = String(req.body?.password ?? '');
    if (!safeCompareText(password, adminPassword)) {
      return res.status(401).json({ error: 'Mật khẩu quản trị chưa chính xác.' });
    }
    setAdminSessionCookie(res, sessionSecret);
    return res.json({ ok: true });
  });

  app.post('/api/admin/logout', (_req, res) => {
    clearAdminSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/admin/me', (req, res) => {
    res.json({ authenticated: isAuthenticatedAdmin(req) });
  });

  // --- Admin Dashboard (STRICTLY SPOILER-FREE) ---
  app.get('/api/admin/dashboard', requireAdmin, (_req, res) => {
    const eventRow = db.prepare('SELECT * FROM event_settings WHERE id = 1').get();
    const event = formatEventRow(eventRow);

    const guestRows = db
      .prepare('SELECT * FROM guests ORDER BY id ASC')
      .all()
      .map((r) => ({ ...r }));

    const assignmentRows = db
      .prepare('SELECT giver_hmac, recipient_hmac, gift_dropped_off FROM assignments')
      .all()
      .map((r) => ({ ...r }));

    const giverDropMap = new Map(
      assignmentRows.map((a) => [a.giver_hmac, Boolean(a.gift_dropped_off)])
    );
    const recipientHmacSet = new Set(assignmentRows.map((a) => a.recipient_hmac));

    const rawCabinetRows = db
      .prepare(
        `
        SELECT c.*, g.name AS guest_name, g.nickname AS guest_nickname
        FROM cabinet_declarations c
        JOIN guests g ON g.id = c.guest_id
        ORDER BY c.created_at DESC
      `
      )
      .all()
      .map((r) => ({ ...r }));

    const cabinetByGuest = new Map();
    for (const c of rawCabinetRows) {
      const gid = Number(c.guest_id);
      if (!cabinetByGuest.has(gid)) cabinetByGuest.set(gid, []);
      cabinetByGuest.get(gid).push(c);
    }

    const guests = guestRows.map((row) => {
      const profile = formatGuestPublicProfile(row);
      const gHmac = cryptoCtx.blindIndex('giver', profile.id);
      const rHmac = cryptoCtx.blindIndex('recipient', profile.id);
      const hasPicked = giverDropMap.has(gHmac);
      const gCab = cabinetByGuest.get(profile.id) || [];
      const approvedCab = gCab.filter((c) => c.admin_status === 'approved');
      const googleEmail = String(row.google_email || '');
      const googleSub = String(row.google_sub || '');
      const isGoogleLinked = Boolean(googleEmail || googleSub);
      return {
        id: profile.id,
        name: profile.name,
        email: String(row.email || ''),
        googleEmail,
        googleName: String(row.google_name || ''),
        isGoogleLinked,
        employeeCode: String(row.employee_code || ''),
        nickname: profile.nickname,
        rsvpStatus: profile.rsvpStatus,
        active: profile.active,
        hasPin: Boolean(row.pin_hash),
        hasWishlist: profile.hasWishlist,
        wishlistCount: profile.wishlist.length,
        hasPicked,
        hasBeenPicked: recipientHmacSet.has(rHmac),
        giftDroppedOff: hasPicked ? Boolean(giverDropMap.get(gHmac)) : false,
        cabinetCount: gCab.length,
        cabinetApprovedCount: approvedCab.length,
        sponsorAmount: computeSponsorAmount(gCab),
        xpTotal: Number(row.xp_total || 0),
        coinsBalance: Number(row.coins_balance || 0),
        profileCompletedRank: row.profile_completed_rank
          ? Number(row.profile_completed_rank)
          : null,
        updatedAt: profile.updatedAt,
      };
    });

    const activeGuests = guests.filter((g) => g.active);

    const drinkOrdersCount = Number(
      db.prepare('SELECT COUNT(*) AS cnt FROM drink_orders').get()?.cnt || 0
    );
    const guessesSubmittedCount = Number(
      db
        .prepare(
          'SELECT COUNT(*) AS cnt FROM santa_detective WHERE suspect1_id IS NOT NULL'
        )
        .get()?.cnt || 0
    );
    const blindBoxLockedCount = Number(
      db
        .prepare(
          'SELECT COUNT(*) AS cnt FROM blind_box_states WHERE locked_target_id IS NOT NULL'
        )
        .get()?.cnt || 0
    );
    const auctionActiveBiddersCount = Number(
      db
        .prepare(
          "SELECT COUNT(*) AS cnt FROM blind_box_states WHERE auction_outcome = 'in_auction'"
        )
        .get()?.cnt || 0
    );

    const stats = {
      totalGuests: guests.length,
      totalActive: activeGuests.length,
      pinSetCount: activeGuests.filter((g) => g.isGoogleLinked).length,
      googleLinkedCount: activeGuests.filter((g) => g.isGoogleLinked).length,
      emailConfiguredCount: activeGuests.filter((g) => Boolean(g.email)).length,
      profileCompletedCount: activeGuests.filter((g) =>
        Boolean(g.profileCompletedRank)
      ).length,
      withWishlistCount: activeGuests.filter((g) => g.hasWishlist).length,
      pickedCount: activeGuests.filter((g) => g.hasPicked).length,
      blindBoxLockedCount,
      auctionActiveBiddersCount,
      drinkOrdersCount,
      guessesSubmittedCount,
      droppedOffCount: activeGuests.filter((g) => g.giftDroppedOff).length,
      attendingCount: activeGuests.filter(
        (g) => g.rsvpStatus === 'attending' || g.rsvpStatus === 'remote_gift'
      ).length,
      cabinetDeclaredGuestsCount: activeGuests.filter((g) => g.cabinetCount > 0).length,
      cabinetTotalSubmissions: rawCabinetRows.length,
      cabinetPendingCount: rawCabinetRows.filter((c) => c.admin_status === 'pending').length,
      sponsorFundTotal: activeGuests.reduce((sum, g) => sum + g.sponsorAmount, 0),
    };

    res.json({
      event,
      googleAuth: getGoogleAuthConfig(db),
      phases: getAllEventPhases(db),
      leaderboard: computeFullLeaderboard(db),
      guests,
      stats,
      cabinetDeclarations: rawCabinetRows.map(formatCabinetDeclaration),
      anonymousGiftCodes: listAnonymousGiftCodes(db, cryptoCtx),
    });
  });

  app.get('/api/admin/gift-codes', requireAdmin, (_req, res) => {
    res.json({ codes: listAnonymousGiftCodes(db, cryptoCtx) });
  });

  app.put('/api/admin/cabinet/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'ID kê khai không hợp lệ.' });
    }
    const existing = db.prepare('SELECT * FROM cabinet_declarations WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Không tìm thấy lượt kê khai này.' });
    }

    const b = req.body || {};
    let nextStatus = String(existing.admin_status || 'pending');
    if (b.adminStatus !== undefined) {
      const s = String(b.adminStatus);
      if (!VALID_CABINET_STATUS.has(s)) {
        return res.status(400).json({ error: 'Trạng thái duyệt không hợp lệ.' });
      }
      nextStatus = s;
    }

    let nextCreative = existing.special_creative ? 1 : 0;
    if (typeof b.specialCreative === 'boolean') {
      nextCreative = b.specialCreative ? 1 : 0;
      if (b.specialCreative && b.adminStatus === undefined) {
        nextStatus = 'approved';
      }
    }
    if (nextStatus === 'rejected') {
      nextCreative = 0;
    }

    const now = new Date().toISOString();
    db.prepare(
      'UPDATE cabinet_declarations SET admin_status = ?, special_creative = ?, updated_at = ? WHERE id = ?'
    ).run(nextStatus, nextCreative, now, id);

    // Tự động cộng Điểm Xếp Hạng + Xu Noel khi được duyệt (trần tối đa 5 lượt chuẩn + 1 thưởng sáng tạo)
    syncCabinetApprovalRewards(db, Number(existing.guest_id));

    const updated = db
      .prepare(
        `
        SELECT c.*, g.name AS guest_name, g.nickname AS guest_nickname
        FROM cabinet_declarations c
        JOIN guests g ON g.id = c.guest_id
        WHERE c.id = ?
      `
      )
      .get(id);

    return res.json({ declaration: formatCabinetDeclaration(updated) });
  });

  // --- Admin Gift Tag Lookup (2-Step) & Drop-off Marking ---
  app.post('/api/admin/gift-dropoff', requireAdmin, (req, res) => {
    try {
      const giftCode = String(req.body?.giftCode ?? '');
      const droppedOff = req.body?.droppedOff !== false;
      const result = markGiftDroppedOff(db, cryptoCtx, giftCode, droppedOff);
      if (droppedOff) {
        const info = lookupByGiftCode(db, cryptoCtx, giftCode);
        awardMissionPoints(db, {
          guestId: Number(info.giverId),
          eventKey: 'main_gift_dropoff',
          xp: POINT_RULES.MAIN_GIFT_DROPOFF.xp,
          coins: POINT_RULES.MAIN_GIFT_DROPOFF.coins,
          reason: 'Đã nộp hộp quà chính đúng hạn cho BTC',
          dedupeKey: `main_gift_dropoff:${info.giverId}`,
        });
      }
      return res.json(result);
    } catch (err) {
      if (err instanceof SecretSantaError) {
        return res.status(err.status).json({ error: err.message });
      }
      throw err;
    }
  });

  app.post('/api/admin/gift-lookup', requireAdmin, (req, res) => {
    try {
      const giftCode = String(req.body?.giftCode ?? '');
      const revealGiver = Boolean(req.body?.revealGiver);
      const info = lookupByGiftCode(db, cryptoCtx, giftCode);

      const recRow = db.prepare('SELECT name, nickname FROM guests WHERE id = ?').get(info.recipientId);
      const giverRow = revealGiver
        ? db.prepare('SELECT name, nickname FROM guests WHERE id = ?').get(info.giverId)
        : null;

      return res.json({
        giftCode: info.giftCode,
        recipientName: recRow ? recRow.name : 'Không rõ',
        recipientNickname: recRow ? recRow.nickname || '' : '',
        giverName: giverRow ? giverRow.name : null,
        giverNickname: giverRow ? giverRow.nickname || '' : null,
        giftDroppedOff: info.giftDroppedOff,
        droppedOffAt: info.droppedOffAt,
      });
    } catch (err) {
      if (err instanceof SecretSantaError) {
        return res.status(err.status).json({ error: err.message });
      }
      throw err;
    }
  });

  // --- Admin Event Update ---
  app.put('/api/admin/event', requireAdmin, (req, res) => {
    const b = req.body || {};
    const title = String(b.title ?? '').trim().slice(0, 120);
    const subtitle = String(b.subtitle ?? '').trim().slice(0, 160);
    const welcomeMessage = String(b.welcomeMessage ?? '').trim().slice(0, 1000);
    const eventDate = String(b.eventDate ?? '').trim();
    const eventDateLabel = String(b.eventDateLabel ?? '').trim().slice(0, 120);
    const venueName = String(b.venueName ?? '').trim().slice(0, 140);
    const venueAddress = String(b.venueAddress ?? '').trim().slice(0, 240);
    const mapsUrl = String(b.mapsUrl ?? '').trim().slice(0, 500);
    const dresscodeTitle = String(b.dresscodeTitle ?? '').trim().slice(0, 120);
    const dresscodeDesc = String(b.dresscodeDesc ?? '').trim().slice(0, 600);
    const budgetText = String(b.budgetText ?? '').trim().slice(0, 100);

    if (!title || !eventDate || !venueName) {
      return res.status(400).json({
        error: 'Tên sự kiện, thời gian tổ chức và tên địa điểm không được để trống.',
      });
    }
    if (Number.isNaN(Date.parse(eventDate))) {
      return res.status(400).json({ error: 'Định dạng thời gian sự kiện không hợp lệ.' });
    }
    if (mapsUrl && !isValidHttpUrl(mapsUrl)) {
      return res
        .status(400)
        .json({ error: 'Link bản đồ phải bắt đầu bằng http:// hoặc https://.' });
    }

    const swatchesRaw = Array.isArray(b.dresscodeSwatches) ? b.dresscodeSwatches : [];
    const dresscodeSwatches = swatchesRaw
      .map((s) => ({
        name: String(s?.name ?? '').trim().slice(0, 40),
        hex: String(s?.hex ?? '').trim(),
      }))
      .filter((s) => s.name && /^#[0-9a-fA-F]{6}$/.test(s.hex))
      .slice(0, 8);

    const rulesRaw = Array.isArray(b.rules) ? b.rules : [];
    const rules = rulesRaw
      .map((r) => String(r ?? '').trim().slice(0, 300))
      .filter(Boolean)
      .slice(0, 12);

    const validChibi = new Set(['register', 'surprise', 'dropoff', 'party']);
    const milestonesRaw = Array.isArray(b.milestones) ? b.milestones : [];
    const milestones = milestonesRaw
      .map((item, idx) => ({
        key: String(item?.key ?? `m-${idx}`).trim().slice(0, 40),
        dateRange: String(item?.dateRange ?? '').trim().slice(0, 60),
        title: String(item?.title ?? '').trim().slice(0, 120),
        description: String(item?.description ?? '').trim().slice(0, 400),
        chibi: validChibi.has(item?.chibi) ? item.chibi : 'register',
      }))
      .filter((item) => item.dateRange && item.title)
      .slice(0, 10);

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE event_settings
      SET title = ?, subtitle = ?, welcome_message = ?, event_date = ?, event_date_label = ?,
          venue_name = ?, venue_address = ?, maps_url = ?,
          dresscode_title = ?, dresscode_desc = ?, dresscode_swatches_json = ?,
          budget_text = ?, rules_json = ?, milestones_json = ?, updated_at = ?
      WHERE id = 1
    `).run(
      title,
      subtitle,
      welcomeMessage,
      eventDate,
      eventDateLabel,
      venueName,
      venueAddress,
      mapsUrl,
      dresscodeTitle,
      dresscodeDesc,
      JSON.stringify(dresscodeSwatches),
      budgetText,
      JSON.stringify(rules),
      JSON.stringify(milestones),
      now
    );

    const updated = formatEventRow(
      db.prepare('SELECT * FROM event_settings WHERE id = 1').get()
    );
    res.json({ event: updated });
  });

  // --- Admin Guest CRUD & Bulk Import ---
  app.post('/api/admin/guests', requireAdmin, (req, res) => {
    const b = req.body || {};
    const now = new Date().toISOString();

    if (Array.isArray(b.names)) {
      const replaceAll = Boolean(b.replaceAll);
      const cleaned = [];
      const seenNames = new Set();
      const seenEmails = new Set();

      for (const raw of b.names) {
        const parsed = parseBulkGuestLine(raw);
        if (!parsed) continue;
        const normName = normalizeGuestName(parsed.name);
        if (seenNames.has(normName)) continue;
        if (parsed.email && seenEmails.has(parsed.email)) continue;
        seenNames.add(normName);
        if (parsed.email) seenEmails.add(parsed.email);
        cleaned.push(parsed);
      }

      if (cleaned.length === 0) {
        return res.status(400).json({ error: 'Danh sách tên không có dòng nào hợp lệ.' });
      }
      if (replaceAll && cleaned.length < 2) {
        return res.status(400).json({
          error: 'Secret Santa cần ít nhất 2 khách mời để trao quà cho nhau.',
        });
      }

      db.exec('BEGIN IMMEDIATE');
      try {
        if (replaceAll) {
          clearGamificationTables(db);
          db.exec(
            'DELETE FROM cabinet_declarations; DELETE FROM secret_hints; DELETE FROM assignments; DELETE FROM guests;'
          );
        }
        const existingRows = db
          .prepare('SELECT name, email, google_email FROM guests')
          .all();
        const existingNorms = new Set(
          existingRows.map((r) => normalizeGuestName(r.name))
        );
        const existingEmails = new Set(
          existingRows.map((r) => normalizeNcbEmail(r.email)).filter(Boolean)
        );
        const existingGoogleEmails = new Set(
          existingRows
            .map((r) => String(r.google_email || '').trim().toLowerCase())
            .filter(Boolean)
        );

        const insertStmt = db.prepare(`
          INSERT INTO guests (name, email, google_email, employee_code, nickname, pin_hash, rsvp_status, hobbies_tags_json, hobbies_note, wishlist_json, dislikes, active, created_at, updated_at)
          VALUES (?, ?, ?, ?, '', NULL, 'pending', '[]', '', '[]', '', 1, ?, ?)
        `);

        let addedCount = 0;
        let skippedCount = 0;
        for (const item of cleaned) {
          const norm = normalizeGuestName(item.name);
          const gMail = String(item.googleEmail || '').trim().toLowerCase();
          if (
            existingNorms.has(norm) ||
            (item.email && existingEmails.has(item.email)) ||
            (gMail && existingGoogleEmails.has(gMail))
          ) {
            skippedCount += 1;
            continue;
          }
          existingNorms.add(norm);
          if (item.email) existingEmails.add(item.email);
          if (gMail) existingGoogleEmails.add(gMail);
          insertStmt.run(item.name, item.email, gMail, item.employeeCode, now, now);
          addedCount += 1;
        }
        db.exec('COMMIT');
        return res.json({ addedCount, skippedCount, replaceAll });
      } catch (err) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
        throw err;
      }
    }

    const name = String(b.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
    const nickname = String(b.nickname ?? '').trim().slice(0, 60);
    if (!name) {
      return res.status(400).json({ error: 'Vui lòng nhập tên khách mời.' });
    }

    const matchedDir = findDirectoryEntryByName(name);
    const rawEmail = String(b.email ?? '').trim();
    const email = rawEmail
      ? normalizeNcbEmail(rawEmail)
      : matchedDir
        ? matchedDir.email
        : '';
    if (email && !isValidEmailFormat(email)) {
      return res.status(400).json({ error: 'Định dạng Email không hợp lệ.' });
    }

    const googleEmail = String(b.googleEmail ?? '').trim().toLowerCase();
    if (googleEmail && !isValidEmailFormat(googleEmail)) {
      return res.status(400).json({ error: 'Định dạng Email Google không hợp lệ.' });
    }

    const rawCode = String(b.employeeCode ?? '').trim();
    const employeeCode = rawCode
      ? normalizeEmployeeCode(rawCode).slice(0, 40)
      : matchedDir
        ? matchedDir.employeeCode
        : '';

    const norm = normalizeGuestName(name);
    const allGuests = db
      .prepare('SELECT id, name, email, google_email FROM guests')
      .all();
    const existing = allGuests.find((r) => normalizeGuestName(r.name) === norm);
    if (existing) {
      return res.status(409).json({ error: `Khách mời "${name}" đã có trong danh sách.` });
    }
    if (email && allGuests.some((r) => normalizeNcbEmail(r.email) === email)) {
      return res.status(409).json({
        error: `Email "${email}" đã được gắn cho một thành viên khác.`,
      });
    }
    if (
      googleEmail &&
      allGuests.some(
        (r) => String(r.google_email || '').trim().toLowerCase() === googleEmail
      )
    ) {
      return res.status(409).json({
        error: `Gmail "${googleEmail}" đã được gắn cho một thành viên khác.`,
      });
    }

    const info = db
      .prepare(`
        INSERT INTO guests (name, email, google_email, employee_code, nickname, pin_hash, rsvp_status, hobbies_tags_json, hobbies_note, wishlist_json, dislikes, active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, NULL, 'pending', '[]', '', '[]', '', 1, ?, ?)
      `)
      .run(name, email, googleEmail, employeeCode, nickname, now, now);

    return res.status(201).json({
      id: Number(info.lastInsertRowid),
      name,
      email,
      googleEmail,
      employeeCode,
      nickname,
    });
  });

  app.put('/api/admin/guests/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'ID khách mời không hợp lệ.' });
    }
    const existingRow = db.prepare('SELECT * FROM guests WHERE id = ?').get(id);
    if (!existingRow) {
      return res.status(404).json({ error: 'Không tìm thấy khách mời.' });
    }
    const existing = { ...existingRow };

    const b = req.body || {};
    const name =
      typeof b.name === 'string'
        ? b.name.trim().replace(/\s+/g, ' ').slice(0, 60)
        : existing.name;
    if (!name) {
      return res.status(400).json({ error: 'Tên khách mời không được để trống.' });
    }
    const nickname =
      typeof b.nickname === 'string' ? b.nickname.trim().slice(0, 60) : existing.nickname;
    const email =
      typeof b.email === 'string'
        ? b.email.trim()
          ? normalizeNcbEmail(b.email)
          : ''
        : String(existing.email || '');
    if (email && !isValidEmailFormat(email)) {
      return res.status(400).json({ error: 'Định dạng Email không hợp lệ.' });
    }

    const prevEmail = normalizeNcbEmail(existing.email);
    const emailChanged = email !== prevEmail;
    const prevGoogleEmail = String(existing.google_email || '').trim().toLowerCase();
    const googleEmail = emailChanged
      ? ''
      : typeof b.googleEmail === 'string'
        ? b.googleEmail.trim().toLowerCase()
        : String(existing.google_email || '');
    if (googleEmail && !isValidEmailFormat(googleEmail)) {
      return res.status(400).json({ error: 'Định dạng Email Google không hợp lệ.' });
    }
    const shouldResetGoogleSub = emailChanged || googleEmail !== prevGoogleEmail;
    const nextGoogleSub = shouldResetGoogleSub ? '' : String(existing.google_sub || '');
    const nextGoogleName = shouldResetGoogleSub ? '' : String(existing.google_name || '');

    const employeeCode =
      typeof b.employeeCode === 'string'
        ? normalizeEmployeeCode(b.employeeCode).slice(0, 40)
        : String(existing.employee_code || '');
    const active = typeof b.active === 'boolean' ? (b.active ? 1 : 0) : existing.active;

    const norm = normalizeGuestName(name);
    const otherGuests = db
      .prepare('SELECT id, name, email, google_email FROM guests WHERE id != ?')
      .all(id);
    const conflict = otherGuests.find((r) => normalizeGuestName(r.name) === norm);
    if (conflict) {
      return res.status(409).json({ error: `Tên "${name}" bị trùng với khách khác.` });
    }
    if (email && otherGuests.some((r) => normalizeNcbEmail(r.email) === email)) {
      return res.status(409).json({
        error: `Email "${email}" bị trùng với một thành viên khác.`,
      });
    }
    if (
      googleEmail &&
      otherGuests.some(
        (r) => String(r.google_email || '').trim().toLowerCase() === googleEmail
      )
    ) {
      return res.status(409).json({
        error: `Gmail "${googleEmail}" bị trùng với một thành viên khác.`,
      });
    }

    if (active === 0 && existing.active === 1) {
      const gHmac = cryptoCtx.blindIndex('giver', id);
      const rHmac = cryptoCtx.blindIndex('recipient', id);
      const involved = db
        .prepare('SELECT id FROM assignments WHERE giver_hmac = ? OR recipient_hmac = ?')
        .get(gHmac, rHmac);
      if (involved) {
        return res.status(409).json({
          error:
            'Khách này đã tham gia vào một cặp Secret Santa. Hãy reset lượt chọn trước khi tạm ẩn.',
        });
      }
    }

    const now = new Date().toISOString();
    db.prepare(
      'UPDATE guests SET name = ?, email = ?, google_email = ?, google_sub = ?, google_name = ?, employee_code = ?, nickname = ?, active = ?, updated_at = ? WHERE id = ?'
    ).run(
      name,
      email,
      googleEmail,
      nextGoogleSub,
      nextGoogleName,
      employeeCode,
      nickname,
      active,
      now,
      id
    );

    return res.json({ ok: true });
  });

  app.delete('/api/admin/guests/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'ID khách mời không hợp lệ.' });
    }
    const existing = db.prepare('SELECT id FROM guests WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Không tìm thấy khách mời.' });
    }

    const gHmac = cryptoCtx.blindIndex('giver', id);
    const rHmac = cryptoCtx.blindIndex('recipient', id);
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('DELETE FROM secret_hints WHERE giver_hmac = ? OR recipient_id = ?').run(
        gHmac,
        id
      );
      db.prepare('DELETE FROM assignments WHERE giver_hmac = ? OR recipient_hmac = ?').run(
        gHmac,
        rHmac
      );
      db.prepare('DELETE FROM guests WHERE id = ?').run(id);
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      throw err;
    }
    return res.json({ ok: true });
  });

  app.post('/api/admin/guests/:id/reset-pin', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'ID khách mời không hợp lệ.' });
    }
    const info = db
      .prepare('UPDATE guests SET pin_hash = NULL, updated_at = ? WHERE id = ?')
      .run(new Date().toISOString(), id);
    if (info.changes === 0) {
      return res.status(404).json({ error: 'Không tìm thấy khách mời.' });
    }
    return res.json({ ok: true });
  });

  app.post('/api/admin/guests/:id/reset-pick', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'ID khách mời không hợp lệ.' });
    }
    const existing = db.prepare('SELECT id FROM guests WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Không tìm thấy khách mời.' });
    }
    const gHmac = cryptoCtx.blindIndex('giver', id);
    db.prepare('DELETE FROM blind_box_states WHERE giver_id = ?').run(id);
    db.prepare('DELETE FROM drink_orders WHERE giver_id = ?').run(id);
    db.prepare('DELETE FROM secret_whispers WHERE giver_id = ?').run(id);
    db.prepare('DELETE FROM secret_hints WHERE giver_hmac = ?').run(gHmac);
    db.prepare('DELETE FROM assignments WHERE giver_hmac = ?').run(gHmac);
    return res.json({ ok: true });
  });

  app.post('/api/admin/reset-all-picks', requireAdmin, (_req, res) => {
    clearGamificationTables(db, { keepPointsAndPhases: true });
    updateEventPhase(db, 'auction', {
      status: 'closed',
      configPatch: { resolved: false, fallbackOpen: false },
    });
    db.exec(
      'DELETE FROM cabinet_declarations; DELETE FROM secret_hints; DELETE FROM assignments;'
    );
    return res.json({ ok: true });
  });

  app.post('/api/admin/reveal-pairings', requireAdmin, (req, res) => {
    const password = String(req.body?.password ?? '');
    if (!safeCompareText(password, adminPassword)) {
      return res.status(403).json({
        error: 'Mật khẩu xác nhận không đúng. Không thể mở danh sách cặp ghép.',
      });
    }

    const guestMap = new Map(
      db
        .prepare('SELECT id, name FROM guests')
        .all()
        .map((g) => [Number(g.id), String(g.name)])
    );

    const decrypted = listAllDecryptedAssignments(db, cryptoCtx);
    const pairings = decrypted.map((a) => ({
      id: a.id,
      giverId: a.giverId,
      giverName: guestMap.get(a.giverId) || `#${a.giverId}`,
      recipientId: a.recipientId,
      recipientName: guestMap.get(a.recipientId) || `#${a.recipientId}`,
      giftCode: a.giftCode,
      giftDroppedOff: a.giftDroppedOff,
      method: a.method,
      createdAt: a.createdAt,
    }));

    return res.json({ pairings });
  });
}
