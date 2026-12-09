import {
  hashPin,
  isValidPin,
  safeCompareText,
  setGuestSessionCookie,
  verifyPin,
} from './auth.js';
import { factoryResetDatabase } from './db.js';
import {
  isValidEmailFormat,
  normalizeEmployeeCode,
  normalizeNcbEmail,
} from './guestDirectory.js';

const RATE_WINDOW_MS = 5 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 8;

/**
 * Kiểm tra Mã nhân sự người dùng nhập so với mã lưu trong hệ thống.
 * Hỗ trợ cả mã đầy đủ (vd: "1.2024.A10734") và mã ngắn sau dấu chấm cuối (vd: "A10734").
 * @param {string} inputCode Mã người dùng nhập
 * @param {string} storedCode Mã nhân sự chuẩn trong DB
 * @returns {boolean} Kết quả đối chiếu an toàn thời gian
 */
export function verifyEmployeeCode(inputCode, storedCode) {
  const cleanInput = normalizeEmployeeCode(inputCode);
  const cleanStored = normalizeEmployeeCode(storedCode);
  if (!cleanInput || !cleanStored) return false;

  if (safeCompareText(cleanInput, cleanStored)) {
    return true;
  }

  if (cleanStored.includes('.')) {
    const segments = cleanStored.split('.').filter(Boolean);
    const shortSuffix = segments[segments.length - 1] || '';
    if (shortSuffix.length >= 4 && safeCompareText(cleanInput, shortSuffix)) {
      return true;
    }
  }

  return false;
}

/**
 * Bộ giới hạn số lần thử đăng nhập sai theo cặp IP + Email trong bộ nhớ.
 * @returns {{ isBlocked: (key: string) => boolean, recordFailure: (key: string) => void, clear: (key: string) => void }}
 */
export function createLoginRateLimiter() {
  const attempts = new Map();

  function pruneIfExpired(key, now) {
    const entry = attempts.get(key);
    if (entry && now - entry.firstAt > RATE_WINDOW_MS) {
      attempts.delete(key);
      return null;
    }
    return entry || null;
  }

  return {
    isBlocked(key) {
      const entry = pruneIfExpired(key, Date.now());
      return Boolean(entry && entry.count >= MAX_FAILED_ATTEMPTS);
    },
    recordFailure(key) {
      const now = Date.now();
      const entry = pruneIfExpired(key, now);
      if (!entry) {
        attempts.set(key, { count: 1, firstAt: now });
      } else {
        entry.count += 1;
      }
    },
    clear(key) {
      attempts.delete(key);
    },
  };
}

/**
 * Xác định phương thức xác thực áp dụng cho một bản ghi khách mời.
 * - Có employee_code: xác thực bằng Mã nhân sự ("employee_code")
 * - Chưa có employee_code (vd: TTS/CTV mới): đặt hoặc nhập PIN cá nhân theo email ("pin_setup" / "pin_login")
 * @param {Record<string, unknown>} guestRow Bản ghi khách mời từ SQLite
 * @returns {'employee_code' | 'pin_login' | 'pin_setup'} Chế độ xác thực
 */
export function resolveGuestAuthMode(guestRow) {
  const code = normalizeEmployeeCode(guestRow?.employee_code);
  if (code) return 'employee_code';
  return guestRow?.pin_hash ? 'pin_login' : 'pin_setup';
}

/**
 * Đăng ký các endpoint xác thực bằng Email @ncb-bank.vn + Mã nhân sự và công cụ Factory Reset cho Admin.
 * @param {object} params Tham số khởi tạo route
 */
export function registerEmailAuthRoutes({
  app,
  db,
  sessionSecret,
  adminPassword,
  buildMePayload,
  requireAdmin,
}) {
  const limiter = createLoginRateLimiter();

  function findActiveGuestByEmail(normalizedEmail) {
    if (!normalizedEmail) return null;
    const row = db
      .prepare(
        'SELECT * FROM guests WHERE LOWER(TRIM(email)) = ? AND active = 1 LIMIT 1'
      )
      .get(normalizedEmail);
    return row ? { ...row } : null;
  }

  // Bước kiểm tra email nhanh để hiển thị đúng trường Mã nhân sự hoặc tạo PIN cho TTS chưa có mã NS
  app.post('/api/auth/email/check', (req, res) => {
    const normalizedEmail = normalizeNcbEmail(req.body?.email);
    if (!normalizedEmail || !isValidEmailFormat(normalizedEmail)) {
      return res.status(400).json({
        error: 'Vui lòng nhập đúng địa chỉ email công ty (ví dụ: tuanla2@ncb-bank.vn).',
      });
    }

    const guestRow = findActiveGuestByEmail(normalizedEmail);
    if (!guestRow) {
      return res.status(404).json({
        error:
          'Email này không có trong danh sách tham gia Secret Santa TT Data & AIML. Vui lòng kiểm tra lại hoặc liên hệ BTC.',
      });
    }

    return res.json({
      email: normalizeNcbEmail(guestRow.email),
      guestName: String(guestRow.name),
      authMode: resolveGuestAuthMode(guestRow),
    });
  });

  // Đăng nhập chính thức bằng Email @ncb-bank.vn + Mã nhân sự (hoặc PIN cho TTS chưa có mã NS)
  app.post('/api/auth/email/login', (req, res) => {
    const normalizedEmail = normalizeNcbEmail(req.body?.email);
    const credential = String(req.body?.credential ?? '').trim();
    const confirmPin =
      req.body?.confirmPin !== undefined ? String(req.body.confirmPin).trim() : undefined;

    if (!normalizedEmail || !isValidEmailFormat(normalizedEmail)) {
      return res.status(400).json({
        error: 'Vui lòng nhập đúng địa chỉ email công ty (@ncb-bank.vn).',
      });
    }

    const rateKey = `${req.ip || 'unknown'}:${normalizedEmail}`;
    if (limiter.isBlocked(rateKey)) {
      return res.status(429).json({
        error: 'Bạn đã nhập sai quá nhiều lần. Vui lòng đợi 5 phút rồi thử lại.',
      });
    }

    const guestRow = findActiveGuestByEmail(normalizedEmail);
    if (!guestRow) {
      limiter.recordFailure(rateKey);
      return res.status(404).json({
        error:
          'Email này không có trong danh sách tham gia Secret Santa TT Data & AIML.',
      });
    }

    const authMode = resolveGuestAuthMode(guestRow);

    if (authMode === 'employee_code') {
      if (!credential) {
        return res.status(400).json({
          error: 'Vui lòng nhập Mã nhân sự của bạn để xác thực.',
        });
      }
      if (!verifyEmployeeCode(credential, guestRow.employee_code)) {
        limiter.recordFailure(rateKey);
        return res.status(401).json({
          error:
            'Mã nhân sự chưa chính xác. Bạn có thể nhập mã đầy đủ (vd: 1.2024.A10734) hoặc mã ngắn (vd: A10734).',
        });
      }

      limiter.clear(rateKey);
      setGuestSessionCookie(res, guestRow.id, sessionSecret);
      return res.json(buildMePayload(guestRow));
    }

    // Trường hợp TTS/CTV chưa có Mã nhân sự trong danh bạ -> xác thực bằng Email + PIN 4 số cá nhân
    if (!isValidPin(credential)) {
      return res.status(400).json({
        error: 'Tài khoản của bạn chưa gắn Mã nhân sự — vui lòng nhập Mã PIN gồm đúng 4 chữ số (0–9).',
      });
    }

    if (authMode === 'pin_setup') {
      if (confirmPin !== undefined && confirmPin !== credential) {
        return res.status(400).json({
          error: 'Hai lần nhập mã PIN 4 số chưa khớp nhau.',
        });
      }
      const newPinHash = hashPin(credential);
      const now = new Date().toISOString();
      db.prepare('UPDATE guests SET pin_hash = ?, updated_at = ? WHERE id = ?').run(
        newPinHash,
        now,
        guestRow.id
      );
      const updated = db.prepare('SELECT * FROM guests WHERE id = ?').get(guestRow.id);
      limiter.clear(rateKey);
      setGuestSessionCookie(res, guestRow.id, sessionSecret);
      return res.json(buildMePayload(updated));
    }

    if (!verifyPin(credential, guestRow.pin_hash)) {
      limiter.recordFailure(rateKey);
      return res.status(401).json({
        error: 'Mã PIN chưa đúng. Nếu bạn quên PIN, hãy nhắn BTC reset giúp nhé!',
      });
    }

    limiter.clear(rateKey);
    setGuestSessionCookie(res, guestRow.id, sessionSecret);
    return res.json(buildMePayload(guestRow));
  });

  // Khôi phục toàn bộ cơ sở dữ liệu về mặc định (yêu cầu mật khẩu Admin)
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
