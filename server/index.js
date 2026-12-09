import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createCryptoContext } from './crypto.js';
import {
  DEFAULT_DB_PATH,
  createDb,
  ensureSharedHobbyOptions,
  formatCabinetDeclaration,
  formatEventRow,
  formatGuestPublicProfile,
  formatGuestSelfProfile,
  getGoogleAuthConfig,
  getSharedHobbyOptions,
  normalizeGuestName,
} from './db.js';
import {
  ADMIN_COOKIE_NAME,
  GUEST_COOKIE_NAME,
  clearAdminSessionCookie,
  clearGuestSessionCookie,
  parseCookies,
  safeCompareText,
  setAdminSessionCookie,
  verifyToken,
} from './auth.js';
import { registerGoogleAuthRoutes } from './googleAuth.js';
import {
  findDirectoryEntryByName,
  isValidEmailFormat,
  normalizeEmployeeCode,
  normalizeNcbEmail,
  parseBulkGuestLine,
} from './guestDirectory.js';
import {
  SecretSantaError,
  claimRecipient,
  computeEligibleRecipients,
  getAssignmentForGiver,
  listAllDecryptedAssignments,
  listAnonymousGiftCodes,
  lookupByGiftCode,
  markGiftDroppedOff,
  updateChecklist,
} from './secretSanta.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '../dist');

const VALID_RSVP = new Set(['attending', 'remote_gift', 'unsure', 'pending']);
const VALID_CABINET_TYPES = new Set(['mini_gift', 'hint', 'puzzle', 'surprise']);
const VALID_CABINET_STATUS = new Set(['pending', 'approved', 'rejected']);
const PHOTO_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;
const MAX_PHOTO_DATA_LEN = 2_000_000;

function isValidHttpUrl(url) {
  if (!url) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function computeSponsorAmount(rows) {
  const approved = (rows || []).filter((r) => r.admin_status === 'approved');
  if (approved.length >= 2 || approved.some((r) => Boolean(r.special_creative))) {
    return 100000;
  }
  if (approved.length === 1) {
    return 50000;
  }
  return 0;
}

export function createApp(options = {}) {
  const dbPath = options.dbPath || process.env.DB_PATH || DEFAULT_DB_PATH;
  const db = options.db || createDb(dbPath);
  const keyFilePath =
    dbPath === ':memory:' ? ':memory:' : `${path.dirname(dbPath)}/.db-secret-key`;
  const cryptoCtx =
    options.cryptoCtx ||
    createCryptoContext({
      keyMaterial: options.dbEncryptionKey,
      keyFilePath,
    });

  // Dọn dẹp cặp ghép mồ côi nếu có thành viên bị loại khỏi danh sách chính thức
  try {
    const validIds = new Set(
      db
        .prepare('SELECT id FROM guests')
        .all()
        .map((r) => Number(r.id))
    );
    const allDec = listAllDecryptedAssignments(db, cryptoCtx);
    for (const a of allDec) {
      if (!validIds.has(a.giverId) || !validIds.has(a.recipientId)) {
        db.prepare('DELETE FROM assignments WHERE id = ?').run(a.id);
      }
    }
  } catch {
    // ignore if encryption key changed on empty/corrupt test rows
  }

  const adminPassword =
    options.adminPassword || process.env.ADMIN_PASSWORD || 'noel2026';
  const sessionSecret =
    options.sessionSecret ||
    process.env.SESSION_SECRET ||
    'noel-warm-editorial-secret-key-2026';
  const distDir = options.distDir || DIST_DIR;

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '6mb' }));

  app.use((req, _res, next) => {
    req.cookies = parseCookies(req.headers.cookie);
    next();
  });

  function getAuthenticatedGuest(req) {
    const token = req.cookies[GUEST_COOKIE_NAME];
    if (!token) return null;
    const payload = verifyToken(token, sessionSecret);
    if (!payload || !Number.isInteger(payload.guestId)) return null;
    const row = db
      .prepare('SELECT * FROM guests WHERE id = ? AND active = 1')
      .get(payload.guestId);
    return row ? { ...row } : null;
  }

  function isAuthenticatedAdmin(req) {
    const token = req.cookies[ADMIN_COOKIE_NAME];
    if (!token) return false;
    const payload = verifyToken(token, sessionSecret, 60 * 60 * 24 * 7);
    return Boolean(payload && payload.role === 'admin');
  }

  function requireGuest(req, res, next) {
    const guest = getAuthenticatedGuest(req);
    if (!guest) {
      return res.status(401).json({
        error:
          'Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng chọn lại tên của bạn.',
      });
    }
    req.guest = guest;
    return next();
  }

  function requireAdmin(req, res, next) {
    if (!isAuthenticatedAdmin(req)) {
      return res.status(401).json({
        error: 'Cần đăng nhập tài khoản quản trị để thực hiện thao tác này.',
      });
    }
    return next();
  }

  function getPublicHints(dbConn) {
    return dbConn
      .prepare(
        `
        SELECT h.id, g.name AS recipient_name, h.alias, h.message, h.created_at
        FROM secret_hints h
        JOIN guests g ON g.id = h.recipient_id
        WHERE g.active = 1
        ORDER BY h.created_at DESC
        LIMIT 40
      `
      )
      .all()
      .map((r) => ({
        id: Number(r.id),
        recipientName: r.recipient_name,
        alias: r.alias,
        message: r.message,
        createdAt: r.created_at,
      }));
  }

  function buildMePayload(guestRow) {
    const guest = formatGuestSelfProfile(guestRow);
    const assignment = getAssignmentForGiver(db, cryptoCtx, guest.id);
    const pool = assignment ? null : computeEligibleRecipients(db, cryptoCtx, guest.id);
    const giverHmac = cryptoCtx.blindIndex('giver', guest.id);
    const myHints = db
      .prepare(
        'SELECT id, alias, message, created_at FROM secret_hints WHERE giver_hmac = ? ORDER BY created_at DESC'
      )
      .all(giverHmac)
      .map((r) => ({
        id: Number(r.id),
        alias: r.alias,
        message: r.message,
        createdAt: r.created_at,
      }));

    const cabRows = db
      .prepare(
        'SELECT * FROM cabinet_declarations WHERE guest_id = ? ORDER BY created_at DESC'
      )
      .all(guest.id)
      .map((r) => ({ ...r }));

    return {
      guest,
      assignment,
      pool,
      hobbyOptions: getSharedHobbyOptions(db),
      myHints,
      myCabinetDeclarations: cabRows.map(formatCabinetDeclaration),
      mySponsorAmount: computeSponsorAmount(cabRows),
    };
  }

  // --- Health ---
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  // --- Public overview (Spoiler-free & encrypted assignments untouched) ---
  app.get('/api/public/overview', (_req, res) => {
    const eventRow = db.prepare('SELECT * FROM event_settings WHERE id = 1').get();
    const event = formatEventRow(eventRow);

    const guestRows = db
      .prepare('SELECT * FROM guests WHERE active = 1 ORDER BY id ASC')
      .all()
      .map((r) => ({ ...r }));

    const assignmentHmacRows = db
      .prepare('SELECT giver_hmac, gift_dropped_off FROM assignments')
      .all()
      .map((r) => ({ ...r }));

    const pickedHmacs = new Set(assignmentHmacRows.map((a) => a.giver_hmac));
    const droppedOffCount = assignmentHmacRows.filter((a) => a.gift_dropped_off).length;

    const guests = guestRows.map((row) => {
      const profile = formatGuestPublicProfile(row);
      return {
        id: profile.id,
        name: profile.name,
        nickname: profile.nickname,
        hasPin: Boolean(row.pin_hash),
        hasWishlist: profile.hasWishlist,
        rsvpStatus: profile.rsvpStatus,
      };
    });

    const pickedCount = guestRows.filter((row) =>
      pickedHmacs.has(cryptoCtx.blindIndex('giver', row.id))
    ).length;

    const stats = {
      totalActive: guests.length,
      withWishlistCount: guests.filter((g) => g.hasWishlist).length,
      pickedCount,
      droppedOffCount,
      attendingCount: guests.filter(
        (g) => g.rsvpStatus === 'attending' || g.rsvpStatus === 'remote_gift'
      ).length,
    };

    const { googleClientId } = getGoogleAuthConfig(db);

    res.json({
      event,
      guests,
      stats,
      hobbyOptions: getSharedHobbyOptions(db),
      hints: getPublicHints(db),
      googleClientId,
    });
  });

  // --- Guest Auth (Google OAuth 2.0 / Google Identity Services) ---
  registerGoogleAuthRoutes({
    app,
    db,
    sessionSecret,
    adminPassword,
    buildMePayload,
    requireAdmin,
    verifyGoogleToken: options.verifyGoogleToken,
  });

  const legacyBlockedHandler = (_req, res) =>
    res.status(403).json({
      error:
        'Hệ thống chỉ cho phép đăng nhập chính chủ qua tài khoản Google (Sign in with Google).',
    });

  app.post('/api/auth/setup-pin', legacyBlockedHandler);
  app.post('/api/auth/login', legacyBlockedHandler);
  app.post('/api/auth/email/check', legacyBlockedHandler);
  app.post('/api/auth/email/login', legacyBlockedHandler);

  app.post('/api/auth/logout', (_req, res) => {
    clearGuestSessionCookie(res);
    res.json({ ok: true });
  });

  // --- Guest Profile, Shared Hobbies, Claim, Checklist & Anonymous Hints ---
  app.get('/api/me', requireGuest, (req, res) => {
    res.json(buildMePayload(req.guest));
  });

  app.post('/api/hobby-options', requireGuest, (req, res) => {
    const label = String(req.body?.label ?? '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 40);
    if (!label) {
      return res.status(400).json({ error: 'Vui lòng nhập tên sở thích.' });
    }
    ensureSharedHobbyOptions(db, [label]);
    return res.json({ hobbyOptions: getSharedHobbyOptions(db), added: label });
  });

  app.put('/api/me/profile', requireGuest, (req, res) => {
    const body = req.body || {};
    const nickname =
      typeof body.nickname === 'string' ? body.nickname.trim().slice(0, 60) : '';
    const rsvpStatus = String(body.rsvpStatus || 'pending');
    if (!VALID_RSVP.has(rsvpStatus)) {
      return res.status(400).json({ error: 'Trạng thái tham dự không hợp lệ.' });
    }

    const rawTags = Array.isArray(body.hobbiesTags) ? body.hobbiesTags : [];
    const hobbiesTags = [
      ...new Set(
        rawTags
          .map((t) => String(t ?? '').trim().replace(/\s+/g, ' '))
          .filter((t) => t.length > 0 && t.length <= 40)
      ),
    ].slice(0, 20);

    // Persist any custom hobby tags globally for all guests to reuse
    ensureSharedHobbyOptions(db, hobbiesTags);

    const hobbiesNote =
      typeof body.hobbiesNote === 'string'
        ? body.hobbiesNote.trim().slice(0, 800)
        : '';
    const dislikes =
      typeof body.dislikes === 'string' ? body.dislikes.trim().slice(0, 500) : '';

    const rawWishlist = Array.isArray(body.wishlist) ? body.wishlist : [];
    if (rawWishlist.length > 15) {
      return res.status(400).json({ error: 'Wishlist tối đa 15 món gợi ý.' });
    }

    const wishlist = [];
    for (const item of rawWishlist) {
      if (!item || typeof item !== 'object') continue;
      const title = String(item.title ?? '').trim().slice(0, 140);
      const url = String(item.url ?? '').trim().slice(0, 500);
      const note = String(item.note ?? '').trim().slice(0, 250);
      if (!title && !url && !note) continue;
      if (!title) {
        return res.status(400).json({ error: 'Mỗi món trong wishlist cần có tên món quà.' });
      }
      if (url && !isValidHttpUrl(url)) {
        return res.status(400).json({
          error: `Link tham khảo cho "${title}" phải bắt đầu bằng http:// hoặc https://.`,
        });
      }
      wishlist.push({ title, url, note });
    }

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE guests
      SET nickname = ?, rsvp_status = ?, hobbies_tags_json = ?, hobbies_note = ?,
          wishlist_json = ?, dislikes = ?, updated_at = ?
      WHERE id = ?
    `).run(
      nickname,
      rsvpStatus,
      JSON.stringify(hobbiesTags),
      hobbiesNote,
      JSON.stringify(wishlist),
      dislikes,
      now,
      req.guest.id
    );

    const updated = db.prepare('SELECT * FROM guests WHERE id = ?').get(req.guest.id);
    return res.json(buildMePayload(updated));
  });

  app.post('/api/me/claim', requireGuest, (req, res) => {
    const mode = req.body?.mode;
    const recipientId = req.body?.recipientId;
    try {
      claimRecipient(db, cryptoCtx, req.guest.id, mode, recipientId);
      const updatedGuest = db
        .prepare('SELECT * FROM guests WHERE id = ?')
        .get(req.guest.id);
      return res.json(buildMePayload(updatedGuest));
    } catch (err) {
      if (err instanceof SecretSantaError) {
        return res.status(err.status).json({ error: err.message });
      }
      throw err;
    }
  });

  app.put('/api/me/checklist', requireGuest, (req, res) => {
    try {
      updateChecklist(db, cryptoCtx, req.guest.id, req.body?.checklist || {});
      const updatedGuest = db
        .prepare('SELECT * FROM guests WHERE id = ?')
        .get(req.guest.id);
      return res.json(buildMePayload(updatedGuest));
    } catch (err) {
      if (err instanceof SecretSantaError) {
        return res.status(err.status).json({ error: err.message });
      }
      throw err;
    }
  });

  app.post('/api/me/hints', requireGuest, (req, res) => {
    const assignment = getAssignmentForGiver(db, cryptoCtx, req.guest.id);
    if (!assignment) {
      return res.status(409).json({
        error: 'Bạn cần chọn người nhận Secret Santa trước khi gửi manh mối ẩn danh.',
      });
    }
    const alias =
      String(req.body?.alias ?? '').trim().slice(0, 50) || 'Ông Già Noel Bí Mật';
    const message = String(req.body?.message ?? '').trim().slice(0, 280);
    if (!message) {
      return res.status(400).json({ error: 'Vui lòng nhập lời nhắn hoặc manh mối.' });
    }

    const giverHmac = cryptoCtx.blindIndex('giver', req.guest.id);
    const cntRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM secret_hints WHERE giver_hmac = ?')
      .get(giverHmac);
    if (cntRow && Number(cntRow.cnt) >= 8) {
      return res.status(400).json({
        error: 'Mỗi Ông Già Noel gửi tối đa 8 manh mối để nhường chỗ cho mọi người nhé!',
      });
    }

    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO secret_hints (giver_hmac, recipient_id, alias, message, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(giverHmac, assignment.recipient.id, alias, message, now);

    const updatedGuest = db
      .prepare('SELECT * FROM guests WHERE id = ?')
      .get(req.guest.id);
    return res.status(201).json({
      ...buildMePayload(updatedGuest),
      hints: getPublicHints(db),
    });
  });

  app.post('/api/me/cabinet', requireGuest, (req, res) => {
    const b = req.body || {};
    const activityType = String(b.activityType ?? 'mini_gift').trim();
    if (!VALID_CABINET_TYPES.has(activityType)) {
      return res.status(400).json({ error: 'Loại hoạt động Tủ quà Noel không hợp lệ.' });
    }

    const note = String(b.note ?? '').trim().slice(0, 280);
    if (!note) {
      return res.status(400).json({
        error: 'Vui lòng nhập mô tả ngắn món quà nhỏ / hint / bất ngờ bạn vừa bỏ vào tủ.',
      });
    }

    const photoData = typeof b.photoData === 'string' ? b.photoData.trim() : '';
    const proofUrl = typeof b.proofUrl === 'string' ? b.proofUrl.trim().slice(0, 500) : '';

    if (!photoData && !proofUrl) {
      return res.status(400).json({
        error: 'Vui lòng chụp/chọn 1 ảnh minh chứng hoặc dán link ảnh/bill (Google Drive...).',
      });
    }

    if (photoData) {
      if (photoData.length > MAX_PHOTO_DATA_LEN || !PHOTO_DATA_URL_RE.test(photoData)) {
        return res.status(400).json({
          error: 'Ảnh tải lên phải là JPG/PNG/WebP và dung lượng hợp lệ dưới 1.5 MB.',
        });
      }
    }

    if (proofUrl && !isValidHttpUrl(proofUrl)) {
      return res.status(400).json({
        error: 'Link minh chứng phải bắt đầu bằng http:// hoặc https://.',
      });
    }

    const countRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM cabinet_declarations WHERE guest_id = ?')
      .get(req.guest.id);
    if (countRow && Number(countRow.cnt) >= 10) {
      return res.status(400).json({
        error: 'Mỗi thành viên kê khai tối đa 10 lượt trên hệ thống.',
      });
    }

    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO cabinet_declarations (
        guest_id, activity_type, note, photo_data, proof_url, admin_status, special_creative, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'pending', 0, ?, ?)`
    ).run(req.guest.id, activityType, note, photoData, proofUrl, now, now);

    const updatedGuest = db.prepare('SELECT * FROM guests WHERE id = ?').get(req.guest.id);
    return res.status(201).json(buildMePayload(updatedGuest));
  });

  app.delete('/api/me/cabinet/:id', requireGuest, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'ID kê khai không hợp lệ.' });
    }
    const info = db
      .prepare('DELETE FROM cabinet_declarations WHERE id = ? AND guest_id = ?')
      .run(id, req.guest.id);
    if (info.changes === 0) {
      return res.status(404).json({ error: 'Không tìm thấy lượt kê khai này.' });
    }
    const updatedGuest = db.prepare('SELECT * FROM guests WHERE id = ?').get(req.guest.id);
    return res.json(buildMePayload(updatedGuest));
  });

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
        updatedAt: profile.updatedAt,
      };
    });

    const activeGuests = guests.filter((g) => g.active);
    const stats = {
      totalGuests: guests.length,
      totalActive: activeGuests.length,
      pinSetCount: activeGuests.filter((g) => g.isGoogleLinked).length,
      googleLinkedCount: activeGuests.filter((g) => g.isGoogleLinked).length,
      emailConfiguredCount: activeGuests.filter((g) => Boolean(g.email)).length,
      withWishlistCount: activeGuests.filter((g) => g.hasWishlist).length,
      pickedCount: activeGuests.filter((g) => g.hasPicked).length,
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
    const googleEmail =
      typeof b.googleEmail === 'string'
        ? b.googleEmail.trim().toLowerCase()
        : String(existing.google_email || '');
    if (googleEmail && !isValidEmailFormat(googleEmail)) {
      return res.status(400).json({ error: 'Định dạng Email Google không hợp lệ.' });
    }
    const prevGoogleEmail = String(existing.google_email || '').trim().toLowerCase();
    const nextGoogleSub =
      googleEmail !== prevGoogleEmail ? '' : String(existing.google_sub || '');
    const nextGoogleName =
      googleEmail !== prevGoogleEmail ? '' : String(existing.google_name || '');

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
    db.prepare('DELETE FROM secret_hints WHERE giver_hmac = ?').run(gHmac);
    db.prepare('DELETE FROM assignments WHERE giver_hmac = ?').run(gHmac);
    return res.json({ ok: true });
  });

  app.post('/api/admin/reset-all-picks', requireAdmin, (_req, res) => {
    db.exec('DELETE FROM cabinet_declarations; DELETE FROM secret_hints; DELETE FROM assignments;');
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

  // --- API 404 fallback ---
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Đường dẫn API không tồn tại.' });
  });

  // --- Static files & SPA fallback ---
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        return res.sendFile(indexFile);
      }
      return res.status(404).send('Not Found');
    });
  }

  // --- Error handler ---
  app.use((err, req, res, _next) => {
    console.error('Server error on', req.method, req.originalUrl, err);
    if (res.headersSent) return;
    if (req.originalUrl.startsWith('/api')) {
      res.status(err?.status || 500).json({
        error: err?.message || 'Lỗi máy chủ nội bộ. Vui lòng thử lại.',
      });
    } else {
      res.status(500).send('Internal Server Error');
    }
  });

  return app;
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '0.0.0.0';
  const app = createApp();
  app.listen(port, host, () => {
    console.log(`Noel Secret Santa server listening on http://${host}:${port}`);
  });
}
