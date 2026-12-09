import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { createCryptoContext } from './crypto.js';
import { createDb } from './db.js';
import { verifyGoogleIdTokenWithJwks } from './googleAuth.js';
import { TT_DATA_AIML_GUEST_DIRECTORY } from './guestDirectory.js';
import { createApp } from './index.js';

const TEST_CLIENT_ID = '123456789-noel2026.apps.googleusercontent.com';

const { publicKey: TEST_PUB_KEY, privateKey: TEST_PRIV_KEY } =
  crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });

const TEST_JWK = {
  ...TEST_PUB_KEY.export({ format: 'jwk' }),
  kid: 'test-google-kid-1',
  alg: 'RS256',
  use: 'sig',
};

function signTestGoogleJwt(claims, headerOverrides = {}) {
  const header = {
    alg: 'RS256',
    typ: 'JWT',
    kid: 'test-google-kid-1',
    ...headerOverrides,
  };
  const headerB64 = Buffer.from(JSON.stringify(header)).toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const signingInput = `${headerB64}.${payloadB64}`;
  const sig = crypto
    .sign('RSA-SHA256', Buffer.from(signingInput, 'utf8'), TEST_PRIV_KEY)
    .toString('base64url');
  return `${signingInput}.${sig}`;
}

function startTestServer() {
  const db = createDb(':memory:');
  db.prepare('UPDATE event_settings SET google_client_id = ? WHERE id = 1').run(
    TEST_CLIENT_ID
  );
  const cryptoCtx = createCryptoContext({
    keyMaterial: 'unit-test-encryption-key-2026',
  });
  const app = createApp({
    db,
    cryptoCtx,
    adminPassword: 'test-admin-password',
    sessionSecret: 'test-session-secret-123456',
    verifyGoogleToken: async (idToken, expectedClientId) =>
      verifyGoogleIdTokenWithJwks(idToken, expectedClientId, [TEST_JWK]),
  });
  const server = http.createServer(app);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        db,
        cryptoCtx,
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
      });
    });
  });
}

class CookieClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
  }

  applySetCookies(headers) {
    const raw = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [];
    for (const entry of raw) {
      const firstPart = entry.split(';')[0];
      const eqIdx = firstPart.indexOf('=');
      if (eqIdx === -1) continue;
      const name = firstPart.slice(0, eqIdx).trim();
      const value = firstPart.slice(eqIdx + 1).trim();
      if (!value) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, value);
      }
    }
  }

  cookieHeader() {
    if (this.cookies.size === 0) return '';
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  async request(method, path, body) {
    const headers = {};
    const cookie = this.cookieHeader();
    if (cookie) headers.Cookie = cookie;
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    this.applySetCookies(res.headers);
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
  }
}

function makeValidGoogleCredential({ sub, email, name }) {
  const nowSec = Math.floor(Date.now() / 1000);
  return signTestGoogleJwt({
    iss: 'https://accounts.google.com',
    aud: TEST_CLIENT_ID,
    sub,
    email,
    email_verified: true,
    name,
    iat: nowSec - 5,
    exp: nowSec + 3600,
  });
}

test('RS256 Google ID Token cryptographic verification blocks tampering, wrong audience, expired tokens, and legacy auth endpoints', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.server.close());

  const nowSec = Math.floor(Date.now() / 1000);
  const validJwt = makeValidGoogleCredential({
    sub: 'google-sub-tuan',
    email: 'tuanla90@gmail.com',
    name: 'Lê Anh Tuấn',
  });

  const verified = verifyGoogleIdTokenWithJwks(validJwt, TEST_CLIENT_ID, [TEST_JWK]);
  assert.equal(verified.email, 'tuanla90@gmail.com');
  assert.equal(verified.sub, 'google-sub-tuan');

  // Tampered payload MUST fail signature check
  const [h, , s] = validJwt.split('.');
  const forgedPayload = Buffer.from(
    JSON.stringify({
      iss: 'https://accounts.google.com',
      aud: TEST_CLIENT_ID,
      sub: 'attacker',
      email: 'namnh10@ncb-bank.vn',
      email_verified: true,
      exp: nowSec + 3600,
    })
  ).toString('base64url');
  assert.throws(() =>
    verifyGoogleIdTokenWithJwks(`${h}.${forgedPayload}.${s}`, TEST_CLIENT_ID, [TEST_JWK])
  );

  // Wrong client ID MUST fail
  assert.throws(() =>
    verifyGoogleIdTokenWithJwks(validJwt, 'wrong-client.apps.googleusercontent.com', [
      TEST_JWK,
    ])
  );

  // Expired token MUST fail
  const expiredJwt = signTestGoogleJwt({
    iss: 'https://accounts.google.com',
    aud: TEST_CLIENT_ID,
    sub: 'sub-exp',
    email: 'exp@gmail.com',
    email_verified: true,
    exp: nowSec - 120,
  });
  assert.throws(() =>
    verifyGoogleIdTokenWithJwks(expiredJwt, TEST_CLIENT_ID, [TEST_JWK])
  );

  const client = new CookieClient(ctx.baseUrl);
  const ov = await client.request('GET', '/api/public/overview');
  assert.equal(ov.status, 200);
  assert.equal(ov.data.googleClientId, TEST_CLIENT_ID);
  for (const g of ov.data.guests) {
    assert.equal('email' in g, false);
    assert.equal('googleEmail' in g, false);
  }

  // All non-Google login routes MUST return 403
  assert.equal(
    (await client.request('POST', '/api/auth/setup-pin', { guestId: 1, pin: '1234' }))
      .status,
    403
  );
  assert.equal(
    (await client.request('POST', '/api/auth/login', { guestId: 1, pin: '1234' }))
      .status,
    403
  );
  assert.equal(
    (
      await client.request('POST', '/api/auth/email/login', {
        email: 'tuanla2@ncb-bank.vn',
        credential: '1.2024.A10734',
      })
    ).status,
    403
  );
});

test('Google OAuth 1-time permanent self-linking, anti-impersonation lock, admin pre-assignment, and admin unlink', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.server.close());

  const tuanClient = new CookieClient(ctx.baseUrl);
  const attackerClient = new CookieClient(ctx.baseUrl);
  const admin = new CookieClient(ctx.baseUrl);
  await admin.request('POST', '/api/admin/login', { password: 'test-admin-password' });

  // 1. First Google login with personal Gmail returns needs_link
  const tuanCred = makeValidGoogleCredential({
    sub: 'sub-tuan-90',
    email: 'tuanla90@gmail.com',
    name: 'Tuan Le',
  });
  const step1 = await tuanClient.request('POST', '/api/auth/google', {
    credential: tuanCred,
  });
  assert.equal(step1.status, 200);
  assert.equal(step1.data.status, 'needs_link');
  const tuanOption = step1.data.availableGuests.find(
    (g) => g.name === 'Lê Anh Tuấn'
  );
  assert.ok(tuanOption);

  // Link permanently 1-to-1
  const linked = await tuanClient.request('POST', '/api/auth/google/link', {
    linkToken: step1.data.linkToken,
    guestId: tuanOption.id,
  });
  assert.equal(linked.status, 200);
  assert.equal(linked.data.guest.name, 'Lê Anh Tuấn');
  assert.equal(linked.data.guest.googleEmail, 'tuanla90@gmail.com');

  // 2. Subsequent Sign in with Google logs in immediately in 1 click
  const tuanClient2 = new CookieClient(ctx.baseUrl);
  const direct = await tuanClient2.request('POST', '/api/auth/google', {
    credential: tuanCred,
  });
  assert.equal(direct.status, 200);
  assert.equal(direct.data.status, 'authenticated');
  assert.equal(direct.data.me.guest.id, tuanOption.id);

  // 3. Another Google user CANNOT link to Lê Anh Tuấn (already locked -> 409)
  const otherCred = makeValidGoogleCredential({
    sub: 'sub-other-99',
    email: 'other@gmail.com',
    name: 'Other User',
  });
  const otherStep1 = await attackerClient.request('POST', '/api/auth/google', {
    credential: otherCred,
  });
  assert.equal(otherStep1.data.status, 'needs_link');
  assert.equal(
    otherStep1.data.availableGuests.some((g) => g.id === tuanOption.id),
    false
  );
  const hijackAttempt = await attackerClient.request('POST', '/api/auth/google/link', {
    linkToken: otherStep1.data.linkToken,
    guestId: tuanOption.id,
  });
  assert.equal(hijackAttempt.status, 409);

  // 4. Admin can pre-assign Gmail to Nguyễn Hoài Nam -> logs in directly without needs_link
  const dash = await admin.request('GET', '/api/admin/dashboard');
  const namRow = dash.data.guests.find((g) => g.name === 'Nguyễn Hoài Nam');
  await admin.request('PUT', `/api/admin/guests/${namRow.id}`, {
    googleEmail: 'namnh.director@gmail.com',
  });

  const namClient = new CookieClient(ctx.baseUrl);
  const namLogin = await namClient.request('POST', '/api/auth/google', {
    credential: makeValidGoogleCredential({
      sub: 'sub-nam-1',
      email: 'namnh.director@gmail.com',
      name: 'Hoai Nam',
    }),
  });
  assert.equal(namLogin.status, 200);
  assert.equal(namLogin.data.status, 'authenticated');
  assert.equal(namLogin.data.me.guest.name, 'Nguyễn Hoài Nam');

  // 5. Strict mode (allowGoogleSelfLink = false) blocks unknown Gmails (403)
  await admin.request('PUT', '/api/admin/google-settings', {
    allowGoogleSelfLink: false,
  });
  const blockedUnknown = await attackerClient.request('POST', '/api/auth/google', {
    credential: otherCred,
  });
  assert.equal(blockedUnknown.status, 403);

  // 6. Admin unlink Google works cleanly
  const unlinkRes = await admin.request(
    'POST',
    `/api/admin/guests/${tuanOption.id}/unlink-google`
  );
  assert.equal(unlinkRes.status, 200);
});

test('Full 40-guest Secret Santa simulation using Google OAuth logins + Factory Reset preserves Google Client ID', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.server.close());

  const admin = new CookieClient(ctx.baseUrl);
  await admin.request('POST', '/api/admin/login', { password: 'test-admin-password' });
  const dash0 = await admin.request('GET', '/api/admin/dashboard');
  assert.equal(dash0.data.guests.length, 40);

  const clients = [];
  for (let i = 0; i < TT_DATA_AIML_GUEST_DIRECTORY.length; i++) {
    const guestRow = dash0.data.guests[i];
    const c = new CookieClient(ctx.baseUrl);
    const cred = makeValidGoogleCredential({
      sub: `google-sub-member-${i}`,
      email: `member${i}@gmail.com`,
      name: guestRow.name,
    });
    const step1 = await c.request('POST', '/api/auth/google', { credential: cred });
    assert.equal(step1.data.status, 'needs_link');
    const linked = await c.request('POST', '/api/auth/google/link', {
      linkToken: step1.data.linkToken,
      guestId: guestRow.id,
    });
    assert.equal(linked.status, 200);
    clients.push({ guest: linked.data.guest, client: c });
  }

  for (let i = 0; i < clients.length; i++) {
    const r = await clients[i].client.request('POST', '/api/me/claim', {
      mode: 'random',
    });
    assert.equal(r.status, 200);
    assert.notEqual(r.data.assignment.recipient.id, clients[i].guest.id);
  }

  const resetRes = await admin.request('POST', '/api/admin/factory-reset', {
    password: 'test-admin-password',
  });
  assert.equal(resetRes.status, 200);

  const ovAfter = await admin.request('GET', '/api/public/overview');
  assert.equal(ovAfter.data.googleClientId, TEST_CLIENT_ID);
  assert.equal(ovAfter.data.stats.pickedCount, 0);
});
