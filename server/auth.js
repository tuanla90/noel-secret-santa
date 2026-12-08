import crypto from 'node:crypto';

export const GUEST_COOKIE_NAME = 'noel_guest_session';
export const ADMIN_COOKIE_NAME = 'noel_admin_session';

const THIRTY_DAYS_SECONDS = 60 * 60 * 24 * 30;
const SEVEN_DAYS_SECONDS = 60 * 60 * 24 * 7;

export function isValidPin(pin) {
  return typeof pin === 'string' && /^\d{4}$/.test(pin);
}

export function hashPin(pin) {
  if (!isValidPin(pin)) {
    throw new Error('Mã PIN phải gồm đúng 4 chữ số.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pin, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPin(pin, storedHash) {
  if (!isValidPin(pin) || typeof storedHash !== 'string' || !storedHash.includes(':')) {
    return false;
  }
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  try {
    const actualBuf = crypto.scryptSync(pin, salt, 32);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (actualBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  } catch {
    return false;
  }
}

export function safeCompareText(input, expected) {
  if (typeof input !== 'string' || typeof expected !== 'string') return false;
  const a = Buffer.from(input, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function toBase64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

export function signToken(payload, secret) {
  const body = toBase64Url(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyToken(token, secret, maxAgeSeconds = THIRTY_DAYS_SECONDS) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const payload = JSON.parse(fromBase64Url(body));
    if (payload && typeof payload.iat === 'number') {
      const ageSeconds = Math.floor((Date.now() - payload.iat) / 1000);
      if (ageSeconds > maxAgeSeconds) return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader) {
  const result = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return result;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function buildCookieString(name, value, maxAgeSeconds) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (process.env.COOKIE_SECURE === 'true') {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function appendSetCookie(res, cookieStr) {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', cookieStr);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieStr]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieStr]);
  }
}

export function setGuestSessionCookie(res, guestId, secret) {
  const token = signToken({ guestId, iat: Date.now() }, secret);
  appendSetCookie(res, buildCookieString(GUEST_COOKIE_NAME, token, THIRTY_DAYS_SECONDS));
}

export function clearGuestSessionCookie(res) {
  appendSetCookie(res, buildCookieString(GUEST_COOKIE_NAME, '', 0));
}

export function setAdminSessionCookie(res, secret) {
  const token = signToken({ role: 'admin', iat: Date.now() }, secret);
  appendSetCookie(res, buildCookieString(ADMIN_COOKIE_NAME, token, SEVEN_DAYS_SECONDS));
}

export function clearAdminSessionCookie(res) {
  appendSetCookie(res, buildCookieString(ADMIN_COOKIE_NAME, '', 0));
}
