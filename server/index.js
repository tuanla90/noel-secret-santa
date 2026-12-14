import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { registerAdminCoreRoutes } from './adminRoutes.js';
import {
  ADMIN_COOKIE_NAME,
  GUEST_COOKIE_NAME,
  clearGuestSessionCookie,
  parseCookies,
  verifyToken,
} from './auth.js';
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
} from './db.js';
import {
  buildMyEventsBundle,
  registerGamificationRoutes,
} from './eventsRoutes.js';
import { getAllEventPhases } from './gamificationDb.js';
import { registerGoogleAuthRoutes } from './googleAuth.js';
import {
  evaluateProfileQuestReward,
  getMyWalletSummary,
  getPublicAnonymousTop10,
} from './pointsEngine.js';
import {
  SecretSantaError,
  computeEligibleRecipients,
  getAssignmentForGiver,
  listAllDecryptedAssignments,
  updateChecklist,
} from './secretSanta.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '../dist');

const VALID_RSVP = new Set(['attending', 'remote_gift', 'unsure', 'pending']);
const VALID_CABINET_TYPES = new Set(['mini_gift', 'hint', 'puzzle', 'surprise']);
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

/**
 * Tính mức hoàn quỹ hoạt động TT từ các lượt kê khai Tủ quà Noel đã được duyệt.
 * @param {Array<Record<string, unknown>>} rows Danh sách kê khai của 1 thành viên
 * @returns {number} Số tiền VNĐ
 */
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

/**
 * Khởi tạo ứng dụng Express phục vụ API và giao diện tĩnh SPA.
 * @param {object} options Tùy chọn khởi tạo
 */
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
  const allowLocalDevLogin =
    typeof options.allowLocalDevLogin === 'boolean'
      ? options.allowLocalDevLogin
      : process.env.NODE_ENV !== 'production' &&
        process.env.ALLOW_LOCAL_DEV_LOGIN === 'true';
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
          'Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại bằng Google.',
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
        SELECT h.id, g.name AS recipient_name, h.target_label, h.alias, h.message, h.created_at
        FROM secret_hints h
        JOIN guests g ON g.id = h.recipient_id
        WHERE g.active = 1
        ORDER BY h.id DESC
        LIMIT 50
      `
      )
      .all()
      .map((r) => ({
        id: Number(r.id),
        recipientName: r.target_label
          ? String(r.target_label)
          : String(r.recipient_name),
        alias: r.alias,
        message: r.message,
        createdAt: r.created_at,
      }));
  }

  function buildMePayload(guestRow) {
    const freshRow =
      db.prepare('SELECT * FROM guests WHERE id = ?').get(guestRow.id) || guestRow;
    const guest = formatGuestSelfProfile(freshRow);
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
      wallet: getMyWalletSummary(db, guest.id),
      leaderboardTop10: getPublicAnonymousTop10(db),
      events: buildMyEventsBundle(db, cryptoCtx, freshRow),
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

  // --- Public overview (Spoiler-free & Top 10 Anonymous Leaderboard) ---
  app.get('/api/public/overview', (req, res) => {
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

    const allGuests = guestRows.map((row) => {
      const profile = formatGuestPublicProfile(row);
      return {
        id: profile.id,
        name: profile.name,
        nickname: profile.nickname,
        hasPin: Boolean(row.pin_hash),
        hasWishlist: Boolean(row.profile_completed_rank) || profile.hasWishlist,
        rsvpStatus: profile.rsvpStatus,
      };
    });

    const pickedCount = guestRows.filter((row) =>
      pickedHmacs.has(cryptoCtx.blindIndex('giver', row.id))
    ).length;

    const stats = {
      totalActive: allGuests.length,
      withWishlistCount: allGuests.filter((g) => g.hasWishlist).length,
      pickedCount,
      droppedOffCount,
      attendingCount: allGuests.filter(
        (g) => g.rsvpStatus === 'attending' || g.rsvpStatus === 'remote_gift'
      ).length,
    };

    const { googleClientId } = getGoogleAuthConfig(db);
    const isAuthenticated = Boolean(
      getAuthenticatedGuest(req) || isAuthenticatedAdmin(req)
    );
    const publicGuests = isAuthenticated
      ? allGuests
      : allowLocalDevLogin
        ? allGuests.map((g) => ({
            id: g.id,
            name: g.name,
            nickname: '',
            hasPin: false,
            hasWishlist: false,
            rsvpStatus: 'pending',
          }))
        : [];

    res.json({
      event,
      guests: publicGuests,
      stats,
      hobbyOptions: getSharedHobbyOptions(db),
      hints: getPublicHints(db),
      googleClientId,
      allowLocalDevLogin,
      leaderboardTop10: getPublicAnonymousTop10(db),
      phases: getAllEventPhases(db),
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
        'Hệ thống chỉ cho phép đăng nhập chính chủ qua tài khoản Google khớp với email đã đăng ký với Ban Tổ Chức.',
    });

  app.post('/api/auth/setup-pin', legacyBlockedHandler);
  app.post('/api/auth/login', legacyBlockedHandler);
  app.post('/api/auth/email/check', legacyBlockedHandler);
  app.post('/api/auth/email/login', legacyBlockedHandler);

  app.post('/api/auth/logout', (_req, res) => {
    clearGuestSessionCookie(res);
    res.json({ ok: true });
  });

  // --- Guest Profile (Event 1 Required Rules & Top-Rank Scoring) ---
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
    const phases = getAllEventPhases(db);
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

    if (hobbiesTags.length < 3) {
      return res.status(400).json({
        error:
          'Vui lòng chọn tối thiểu 3 thẻ sở thích để hoàn thiện hồ sơ và nhận Điểm + Xu!',
      });
    }

    const hobbiesNote =
      typeof body.hobbiesNote === 'string'
        ? body.hobbiesNote.trim().slice(0, 800)
        : '';
    if (!hobbiesNote) {
      return res.status(400).json({
        error:
          'Mục "Chia sẻ thêm về gu cá nhân, size hoặc màu yêu thích" là bắt buộc.',
      });
    }

    const dislikes =
      typeof body.dislikes === 'string' ? body.dislikes.trim().slice(0, 500) : '';
    if (!dislikes) {
      return res.status(400).json({
        error:
          'Mục "Điều cần tránh / không thích" là bắt buộc (nếu dễ tính có thể ghi "Không kiêng kỵ gì").',
      });
    }

    ensureSharedHobbyOptions(db, hobbiesTags);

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
    db.exec('BEGIN IMMEDIATE');
    try {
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

      if (phases.profile_quest?.status === 'open') {
        evaluateProfileQuestReward(db, req.guest.id);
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

    const updated = db.prepare('SELECT * FROM guests WHERE id = ?').get(req.guest.id);
    return res.json(buildMePayload(updated));
  });

  // Khóa endpoint chọn trực tiếp thấy tên kiểu cũ — bắt buộc đi qua Sàn Túi Mù & Đấu Giá
  app.post('/api/me/claim', requireGuest, (_req, res) => {
    return res.status(403).json({
      error:
        'Hệ thống sử dụng Sàn Túi Mù & Đấu Giá để chọn người nhận — vui lòng thao tác tại tab Sàn Túi Mù.',
    });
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
        error: 'Bạn cần có người nhận Secret Santa chính thức trước khi gửi manh mối.',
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
        error: 'Mỗi Ông Già Noel gửi tối đa 8 manh mối lên tường chung nhé!',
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

  // --- Chuỗi Sự Kiện, Sàn Túi Mù, Đấu Giá Kín, Đặt Nước & Thám Tử Đoán Santa ---
  registerGamificationRoutes({
    app,
    db,
    cryptoCtx,
    requireGuest,
    requireAdmin,
    buildMePayload,
    getPublicHints,
  });

  // --- Admin Core Routes ---
  registerAdminCoreRoutes({
    app,
    db,
    cryptoCtx,
    adminPassword,
    sessionSecret,
    isAuthenticatedAdmin,
    requireAdmin,
    computeSponsorAmount,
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
