import crypto from 'node:crypto';
import {
  safeCompareText,
  setGuestSessionCookie,
} from './auth.js';
import { factoryResetDatabase, getGoogleAuthConfig } from './db.js';

const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const JWKS_CACHE_TTL_MS = 50 * 60 * 1000;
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
 * Đăng ký các route xác thực Google OAuth 2.0 (khớp cứng với email @ncb-bank.vn trong danh sách).
 * Nếu email Google không khớp chính xác với danh sách hiện có, từ chối truy cập ngay lập tức (403).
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
  app.use((req, res, next) => {
    if (!req.path.startsWith('/api')) {
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    }
    next();
  });

  // 1. Đăng nhập Google: bắt buộc email của tài khoản Google khớp chính xác cột email (@ncb-bank.vn) trong danh sách
  app.post('/api/auth/google', async (req, res) => {
    const { googleClientId } = getGoogleAuthConfig(db);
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

    const matchedRow = db
      .prepare(
        'SELECT * FROM guests WHERE active = 1 AND LOWER(TRIM(email)) = ? LIMIT 1'
      )
      .get(verified.email);

    if (!matchedRow) {
      return res.status(403).json({
        error: `Email "${verified.email}" không nằm trong danh sách tham gia Secret Santa TT Data & AIML. Vui lòng đăng nhập Google bằng đúng email công ty (@ncb-bank.vn) của bạn.`,
      });
    }

    if (
      matchedRow.google_sub &&
      String(matchedRow.google_sub) !== verified.sub
    ) {
      return res.status(409).json({
        error:
          'Email này đã được gắn với một định danh Google khác. Vui lòng liên hệ BTC kiểm tra.',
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
  });

  // Chế độ đăng nhập giả lập CHỈ dành riêng cho chạy thử Local (tắt cứng hoàn toàn trên Production/Railway)
  app.post('/api/auth/local-dev-login', (req, res) => {
    const allowed =
      process.env.NODE_ENV !== 'production' &&
      process.env.ALLOW_LOCAL_DEV_LOGIN === 'true';
    if (!allowed) {
      return res.status(404).json({ error: 'Không hỗ trợ trên môi trường Production.' });
    }
    const guestId = Number(req.body?.guestId);
    if (!Number.isInteger(guestId) || guestId <= 0) {
      return res.status(400).json({ error: 'Vui lòng chọn thành viên để test.' });
    }
    const row = db
      .prepare('SELECT * FROM guests WHERE id = ? AND active = 1')
      .get(guestId);
    if (!row) {
      return res.status(404).json({ error: 'Không tìm thấy thành viên.' });
    }
    setGuestSessionCookie(res, row.id, sessionSecret);
    return res.json({ status: 'authenticated', me: buildMePayload(row) });
  });

  // Khóa hẳn endpoint tự liên kết email cá nhân
  app.post('/api/auth/google/link', (_req, res) => {
    return res.status(403).json({
      error:
        'Hệ thống bắt buộc đăng nhập bằng đúng email công ty (@ncb-bank.vn) có sẵn trong danh sách, không hỗ trợ liên kết email cá nhân ngoài danh sách.',
    });
  });

  // Admin cập nhật Google Client ID ngay trên web /admin
  app.put('/api/admin/google-settings', requireAdmin, (req, res) => {
    const b = req.body || {};
    const current = db
      .prepare('SELECT google_client_id FROM event_settings WHERE id = 1')
      .get();

    const nextClientId =
      typeof b.googleClientId === 'string'
        ? b.googleClientId.trim().slice(0, 200)
        : String(current?.google_client_id || '');

    db.prepare(
      'UPDATE event_settings SET google_client_id = ?, allow_google_self_link = 0, updated_at = ? WHERE id = 1'
    ).run(nextClientId, new Date().toISOString());

    return res.json(getGoogleAuthConfig(db));
  });

  // Admin reset phiên định danh Google Sub (nếu cần)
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

  // Admin khôi phục toàn bộ cơ sở dữ liệu về mặc định (giữ lại Google Client ID)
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
