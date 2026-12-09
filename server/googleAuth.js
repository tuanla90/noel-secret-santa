import crypto from 'node:crypto';
import {
  safeCompareText,
  setGuestSessionCookie,
  signToken,
  verifyToken,
} from './auth.js';
import { factoryResetDatabase, getGoogleAuthConfig } from './db.js';

const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const JWKS_CACHE_TTL_MS = 50 * 60 * 1000;
const LINK_TOKEN_TTL_SECONDS = 10 * 60;
const VALID_GOOGLE_ISSUERS = new Set([
  'https://accounts.google.com',
  'accounts.google.com',
]);

let cachedJwks = {
  keys: [],
  fetchedAt: 0,
};

function decodeJwtPart(segment) {
  const json = Buffer.from(segment, 'base64url').toString('utf8');
  return JSON.parse(json);
}

/**
 * Xác thực chữ ký mật mã RS256 và các trường chuẩn OIDC của Google ID Token dựa trên danh sách JWK.
 * @param {string} idToken Chuỗi JWT nhận từ Google Identity Services
 * @param {string} expectedClientId Google OAuth Client ID của ứng dụng
 * @param {Array<Record<string, unknown>>} jwksKeys Danh sách RSA JWK công khai của Google
 * @returns {{ sub: string, email: string, name: string }} Thông tin tài khoản Google đã xác minh
 */
export function verifyGoogleIdTokenWithJwks(idToken, expectedClientId, jwksKeys) {
  if (typeof idToken !== 'string') {
    throw new Error('Google ID Token không hợp lệ.');
  }
  const parts = idToken.trim().split('.');
  if (parts.length !== 3) {
    throw new Error('Định dạng Google ID Token không hợp lệ.');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  let header;
  let payload;
  try {
    header = decodeJwtPart(headerB64);
    payload = decodeJwtPart(payloadB64);
  } catch {
    throw new Error('Không thể giải mã nội dung Google ID Token.');
  }

  if (header?.alg !== 'RS256' || typeof header?.kid !== 'string') {
    throw new Error('Thuật toán ký Google ID Token không được hỗ trợ.');
  }

  const jwk = (jwksKeys || []).find(
    (k) => k && k.kid === header.kid && k.kty === 'RSA'
  );
  if (!jwk) {
    const err = new Error('Không tìm thấy khóa công khai Google phù hợp.');
    err.code = 'JWK_KID_NOT_FOUND';
    throw err;
  }

  const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const signedData = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
  const signature = Buffer.from(signatureB64, 'base64url');

  const signatureValid = crypto.verify(
    'RSA-SHA256',
    signedData,
    publicKey,
    signature
  );
  if (!signatureValid) {
    throw new Error('Chữ ký mật mã của Google ID Token không hợp lệ.');
  }

  if (!VALID_GOOGLE_ISSUERS.has(String(payload?.iss || ''))) {
    throw new Error('Nguồn phát hành (issuer) của token không phải Google.');
  }

  if (String(payload?.aud || '') !== expectedClientId) {
    throw new Error('Google Client ID trong token không khớp với hệ thống.');
  }

  const nowMs = Date.now();
  if (typeof payload?.exp !== 'number' || payload.exp * 1000 < nowMs - 30_000) {
    throw new Error('Phiên xác thực Google đã hết hạn. Vui lòng đăng nhập lại.');
  }

  const email = String(payload?.email || '').trim().toLowerCase();
  const sub = String(payload?.sub || '').trim();
  if (!sub || !email || payload?.email_verified !== true) {
    throw new Error('Tài khoản Google chưa có email được xác minh.');
  }

  return {
    sub,
    email,
    name: String(payload?.name || '').trim().slice(0, 100),
  };
}

async function getGoogleJwksKeys(forceRefresh = false) {
  const now = Date.now();
  if (
    !forceRefresh &&
    cachedJwks.keys.length > 0 &&
    now - cachedJwks.fetchedAt < JWKS_CACHE_TTL_MS
  ) {
    return cachedJwks.keys;
  }

  const res = await fetch(GOOGLE_JWKS_URL, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Không tải được chứng chỉ Google JWKS (HTTP ${res.status}).`);
  }
  const body = await res.json();
  if (!body || !Array.isArray(body.keys) || body.keys.length === 0) {
    throw new Error('Dữ liệu chứng chỉ Google JWKS trống.');
  }

  cachedJwks = {
    keys: body.keys,
    fetchedAt: now,
  };
  return cachedJwks.keys;
}

/**
 * Xác thực Google ID Token trực tiếp với chứng chỉ công khai JWKS của Google.
 * @param {string} idToken Chuỗi JWT từ Google Sign-In
 * @param {string} expectedClientId Google OAuth Client ID
 * @returns {Promise<{ sub: string, email: string, name: string }>}
 */
export async function verifyGoogleIdToken(idToken, expectedClientId) {
  const keys = await getGoogleJwksKeys(false);
  try {
    return verifyGoogleIdTokenWithJwks(idToken, expectedClientId, keys);
  } catch (err) {
    if (err && err.code === 'JWK_KID_NOT_FOUND') {
      const freshKeys = await getGoogleJwksKeys(true);
      return verifyGoogleIdTokenWithJwks(idToken, expectedClientId, freshKeys);
    }
    throw err;
  }
}

/**
 * Đăng ký các route xác thực Google OAuth 2.0 / Google Identity Services và quản trị Google cho Admin.
 * @param {object} params Tham số khởi tạo
 */
export function registerGoogleAuthRoutes({
  app,
  db,
  sessionSecret,
  adminPassword,
  buildMePayload,
  requireAdmin,
  verifyGoogleToken = verifyGoogleIdToken,
}) {
  // Cho phép cửa sổ popup Google Sign-In giao tiếp postMessage về trang chính an toàn
  app.use((req, res, next) => {
    if (!req.path.startsWith('/api')) {
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    }
    next();
  });

  function listUnlinkedGuests() {
    return db
      .prepare(
        `
        SELECT id, name, nickname
        FROM guests
        WHERE active = 1
          AND TRIM(google_email) = ''
          AND TRIM(google_sub) = ''
        ORDER BY id ASC
      `
      )
      .all()
      .map((r) => ({
        id: Number(r.id),
        name: String(r.name),
        nickname: String(r.nickname || ''),
      }));
  }

  // 1. Xác thực Google ID Token: khớp thẳng vào hồ sơ hoặc trả về danh sách tên chưa gắn Gmail để liên kết 1 lần
  app.post('/api/auth/google', async (req, res) => {
    const { googleClientId, allowGoogleSelfLink } = getGoogleAuthConfig(db);
    if (!googleClientId) {
      return res.status(503).json({
        error:
          'Hệ thống chưa cấu hình Google Client ID. Chủ tiệc vui lòng vào trang /admin để dán Google Client ID.',
      });
    }

    const credential = String(req.body?.credential ?? '').trim();
    if (!credential) {
      return res.status(400).json({
        error: 'Thiếu thông tin xác thực từ Google. Vui lòng bấm lại nút Đăng nhập với Google.',
      });
    }

    let verified;
    try {
      verified = await verifyGoogleToken(credential, googleClientId);
    } catch (err) {
      return res.status(401).json({
        error:
          err instanceof Error
            ? err.message
            : 'Xác thực chữ ký Google thất bại. Vui lòng thử lại.',
      });
    }

    const matchedRow =
      db
        .prepare(
          'SELECT * FROM guests WHERE active = 1 AND google_sub = ? LIMIT 1'
        )
        .get(verified.sub) ||
      db
        .prepare(
          'SELECT * FROM guests WHERE active = 1 AND LOWER(TRIM(google_email)) = ? LIMIT 1'
        )
        .get(verified.email) ||
      db
        .prepare(
          'SELECT * FROM guests WHERE active = 1 AND LOWER(TRIM(email)) = ? LIMIT 1'
        )
        .get(verified.email);

    if (matchedRow) {
      if (
        matchedRow.google_sub &&
        String(matchedRow.google_sub) !== verified.sub
      ) {
        return res.status(409).json({
          error:
            'Thành viên này đã được khóa với một tài khoản Google khác. Vui lòng liên hệ BTC nếu cần đổi tài khoản.',
        });
      }

      const now = new Date().toISOString();
      db.prepare(
        'UPDATE guests SET google_email = ?, google_sub = ?, google_name = ?, updated_at = ? WHERE id = ?'
      ).run(
        verified.email,
        verified.sub,
        verified.name || String(matchedRow.google_name || ''),
        now,
        matchedRow.id
      );

      const updated = db
        .prepare('SELECT * FROM guests WHERE id = ?')
        .get(matchedRow.id);
      setGuestSessionCookie(res, updated.id, sessionSecret);
      return res.json({
        status: 'authenticated',
        me: buildMePayload(updated),
      });
    }

    if (!allowGoogleSelfLink) {
      return res.status(403).json({
        error: `Tài khoản Google "${verified.email}" chưa được BTC khai báo trong danh sách. Vui lòng gửi địa chỉ Gmail này cho BTC thêm vào trang Quản lý.`,
      });
    }

    const linkToken = signToken(
      {
        purpose: 'google_link',
        sub: verified.sub,
        email: verified.email,
        name: verified.name,
        iat: Date.now(),
      },
      sessionSecret
    );

    return res.json({
      status: 'needs_link',
      linkToken,
      googleProfile: {
        email: verified.email,
        name: verified.name,
      },
      availableGuests: listUnlinkedGuests(),
    });
  });

  // 2. Liên kết 1-1 vĩnh viễn tài khoản Google vừa xác thực với tên thành viên (chỉ cho phép thành viên chưa có ai liên kết)
  app.post('/api/auth/google/link', (req, res) => {
    const { allowGoogleSelfLink } = getGoogleAuthConfig(db);
    if (!allowGoogleSelfLink) {
      return res.status(403).json({
        error:
          'BTC đã khóa chế độ tự liên kết Gmail. Vui lòng gửi Gmail của bạn cho BTC gán trực tiếp trên trang Quản lý.',
      });
    }

    const linkToken = String(req.body?.linkToken ?? '').trim();
    const guestId = Number(req.body?.guestId);
    if (!linkToken || !Number.isInteger(guestId) || guestId <= 0) {
      return res.status(400).json({
        error: 'Thông tin liên kết không hợp lệ. Vui lòng chọn tên của bạn.',
      });
    }

    const payload = verifyToken(linkToken, sessionSecret, LINK_TOKEN_TTL_SECONDS);
    if (
      !payload ||
      payload.purpose !== 'google_link' ||
      typeof payload.sub !== 'string' ||
      typeof payload.email !== 'string'
    ) {
      return res.status(401).json({
        error:
          'Phiên xác nhận Google đã hết hạn (quá 10 phút). Vui lòng bấm Đăng nhập bằng Google lại.',
      });
    }

    const cleanEmail = payload.email.trim().toLowerCase();
    const cleanSub = payload.sub.trim();
    const cleanName = String(payload.name || '').trim().slice(0, 100);

    db.exec('BEGIN IMMEDIATE');
    try {
      const alreadyBound = db
        .prepare(
          'SELECT id, name FROM guests WHERE google_sub = ? OR LOWER(TRIM(google_email)) = ? LIMIT 1'
        )
        .get(cleanSub, cleanEmail);
      if (alreadyBound) {
        db.exec('ROLLBACK');
        return res.status(409).json({
          error: `Tài khoản Google "${cleanEmail}" đã được liên kết với ${alreadyBound.name} rồi. Hãy bấm đăng nhập lại bằng Google.`,
        });
      }

      const target = db
        .prepare('SELECT * FROM guests WHERE id = ? AND active = 1')
        .get(guestId);
      if (!target) {
        db.exec('ROLLBACK');
        return res
          .status(404)
          .json({ error: 'Không tìm thấy thành viên này trong danh sách.' });
      }

      if (
        String(target.google_sub || '').trim() ||
        String(target.google_email || '').trim()
      ) {
        db.exec('ROLLBACK');
        return res.status(409).json({
          error:
            'Tên thành viên này vừa được liên kết với một tài khoản Google khác. Nếu đây là tên của bạn, hãy báo ngay cho BTC kiểm tra!',
        });
      }

      const now = new Date().toISOString();
      db.prepare(
        'UPDATE guests SET google_email = ?, google_sub = ?, google_name = ?, updated_at = ? WHERE id = ?'
      ).run(cleanEmail, cleanSub, cleanName, now, guestId);

      db.exec('COMMIT');

      const updated = db
        .prepare('SELECT * FROM guests WHERE id = ?')
        .get(guestId);
      setGuestSessionCookie(res, updated.id, sessionSecret);
      return res.json(buildMePayload(updated));
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      throw err;
    }
  });

  // 3. Admin cập nhật Google Client ID & chế độ tự liên kết Gmail ngay trên web /admin
  app.put('/api/admin/google-settings', requireAdmin, (req, res) => {
    const b = req.body || {};
    const current = db
      .prepare(
        'SELECT google_client_id, allow_google_self_link FROM event_settings WHERE id = 1'
      )
      .get();

    const nextClientId =
      typeof b.googleClientId === 'string'
        ? b.googleClientId.trim().slice(0, 200)
        : String(current?.google_client_id || '');
    const nextAllowSelfLink =
      typeof b.allowGoogleSelfLink === 'boolean'
        ? b.allowGoogleSelfLink
          ? 1
          : 0
        : Number(current?.allow_google_self_link ?? 1)
          ? 1
          : 0;

    db.prepare(
      'UPDATE event_settings SET google_client_id = ?, allow_google_self_link = ?, updated_at = ? WHERE id = 1'
    ).run(nextClientId, nextAllowSelfLink, new Date().toISOString());

    return res.json(getGoogleAuthConfig(db));
  });

  // 4. Admin gỡ liên kết Google của một thành viên (khi liên kết nhầm hoặc muốn đổi Gmail)
  app.post('/api/admin/guests/:id/unlink-google', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'ID khách mời không hợp lệ.' });
    }
    const info = db
      .prepare(
        "UPDATE guests SET google_email = '', google_sub = '', google_name = '', updated_at = ? WHERE id = ?"
      )
      .run(new Date().toISOString(), id);
    if (info.changes === 0) {
      return res.status(404).json({ error: 'Không tìm thấy khách mời.' });
    }
    return res.json({ ok: true });
  });

  // 5. Admin khôi phục toàn bộ cơ sở dữ liệu về mặc định (giữ lại Google Client ID)
  app.post('/api/admin/factory-reset', requireAdmin, (req, res) => {
    const password = String(req.body?.password ?? '');
    if (!safeCompareText(password, adminPassword)) {
      return res.status(403).json({
        error: 'Mật khẩu quản trị xác nhận không đúng. Hủy thao tác khôi phục gốc.',
      });
    }
    factoryResetDatabase(db);
    return res.json({ ok: true });
  });
}
