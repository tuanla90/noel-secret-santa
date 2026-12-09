import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { createCryptoContext } from './crypto.js';
import { createDb, migrateGuestsAuthColumns } from './db.js';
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

test('39 members seeded (Nguyễn Hoài Nam excluded & migrated out), strict @ncb-bank.vn Google OAuth whitelist blocks unlisted emails', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.server.close());

  assert.equal(TT_DATA_AIML_GUEST_DIRECTORY.length, 39);
  assert.equal(
    TT_DATA_AIML_GUEST_DIRECTORY.some((g) => g.name.includes('Nguyễn Hoài Nam')),
    false
  );

  const client = new CookieClient(ctx.baseUrl);
  const ov = await client.request('GET', '/api/public/overview');
  assert.equal(ov.status, 200);
  assert.equal(ov.data.guests.length, 39);
  assert.equal(
    ov.data.guests.some((g) => g.name === 'Nguyễn Hoài Nam'),
    false
  );

  // Personal Gmail NOT in directory MUST be blocked (403)
  const personalRes = await client.request('POST', '/api/auth/google', {
    credential: makeValidGoogleCredential({
      sub: 'sub-personal',
      email: 'tuanla90@gmail.com',
      name: 'Tuan Personal',
    }),
  });
  assert.equal(personalRes.status, 403);

  // Removed member namnh10@ncb-bank.vn MUST be blocked (403)
  const removedRes = await client.request('POST', '/api/auth/google', {
    credential: makeValidGoogleCredential({
      sub: 'sub-namnh10',
      email: 'namnh10@ncb-bank.vn',
      name: 'Nguyen Hoai Nam',
    }),
  });
  assert.equal(removedRes.status, 403);

  // Self-link endpoint MUST be blocked (403)
  const linkRes = await client.request('POST', '/api/auth/google/link', {
    linkToken: 'any',
    guestId: 1,
  });
  assert.equal(linkRes.status, 403);

  // Valid @ncb-bank.vn email in Column D logs in immediately (200)
  const validRes = await client.request('POST', '/api/auth/google', {
    credential: makeValidGoogleCredential({
      sub: 'sub-tuanla2',
      email: 'tuanla2@ncb-bank.vn',
      name: 'Lê Anh Tuấn',
    }),
  });
  assert.equal(validRes.status, 200);
  assert.equal(validRes.data.status, 'authenticated');
  assert.equal(validRes.data.me.guest.name, 'Lê Anh Tuấn');

  // Verify migration automatically deletes Nguyễn Hoài Nam from an older 40-person DB
  const legacyDb = new DatabaseSync(':memory:');
  legacyDb.exec(`
    CREATE TABLE event_settings (id INTEGER PRIMARY KEY, title TEXT);
    CREATE TABLE secret_hints (id INTEGER PRIMARY KEY, recipient_id INTEGER);
    CREATE TABLE cabinet_declarations (id INTEGER PRIMARY KEY, guest_id INTEGER);
    CREATE TABLE guests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      employee_code TEXT NOT NULL DEFAULT ''
    );
    INSERT INTO guests (name, email) VALUES ('Nguyễn Hoài Nam', 'namnh10@ncb-bank.vn');
    INSERT INTO guests (name, email) VALUES ('Lê Anh Tuấn', 'tuanla2@ncb-bank.vn');
  `);
  migrateGuestsAuthColumns(legacyDb);
  const afterRows = legacyDb.prepare('SELECT name, email FROM guests').all();
  assert.equal(afterRows.length, 1);
  assert.equal(afterRows[0].email, 'tuanla2@ncb-bank.vn');
});

test('Claimed recipients remain visible in pool.candidates with alreadyClaimed=true & canPick=false instead of disappearing', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.server.close());

  const cTuan = new CookieClient(ctx.baseUrl);
  const cDuong = new CookieClient(ctx.baseUrl);

  const loginTuan = await cTuan.request('POST', '/api/auth/google', {
    credential: makeValidGoogleCredential({
      sub: 'sub-tuan',
      email: 'tuanla2@ncb-bank.vn',
      name: 'Lê Anh Tuấn',
    }),
  });
  const loginDuong = await cDuong.request('POST', '/api/auth/google', {
    credential: makeValidGoogleCredential({
      sub: 'sub-duong',
      email: 'duongbn@ncb-bank.vn',
      name: 'Bùi Nhật Dương',
    }),
  });

  // Before anyone picks: Duong sees 38 other candidates, all canPick = true
  assert.equal(loginDuong.data.me.pool.candidates.length, 38);
  const huanTarget = loginTuan.data.me.pool.candidates.find(
    (g) => g.name === 'Lê Văn Huân'
  );
  assert.ok(huanTarget);
  assert.equal(huanTarget.alreadyClaimed, false);
  assert.equal(huanTarget.canPick, true);

  // Tuan picks Lê Văn Huân
  const claimRes = await cTuan.request('POST', '/api/me/claim', {
    mode: 'manual',
    recipientId: huanTarget.id,
  });
  assert.equal(claimRes.status, 200);

  // Duong refreshes /api/me -> STILL sees all 38 candidates (Lê Văn Huân does NOT disappear!),
  // with Lê Văn Huân marked alreadyClaimed = true & canPick = false
  const duongMe = await cDuong.request('GET', '/api/me');
  assert.equal(duongMe.data.pool.candidates.length, 38);
  assert.equal(duongMe.data.pool.eligible.length, 37);

  const huanInDuongView = duongMe.data.pool.candidates.find(
    (g) => g.id === huanTarget.id
  );
  assert.ok(huanInDuongView);
  assert.equal(huanInDuongView.alreadyClaimed, true);
  assert.equal(huanInDuongView.canPick, false);

  // Backend still strictly blocks manual claim on disabled candidate (409)
  const dupAttempt = await cDuong.request('POST', '/api/me/claim', {
    mode: 'manual',
    recipientId: huanTarget.id,
  });
  assert.equal(dupAttempt.status, 409);
});

test('Full 39-guest Secret Santa simulation using strict @ncb-bank.vn Google OAuth logins', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.server.close());

  const admin = new CookieClient(ctx.baseUrl);
  await admin.request('POST', '/api/admin/login', { password: 'test-admin-password' });

  const clients = [];
  for (let i = 0; i < TT_DATA_AIML_GUEST_DIRECTORY.length; i++) {
    const entry = TT_DATA_AIML_GUEST_DIRECTORY[i];
    const c = new CookieClient(ctx.baseUrl);
    const loginRes = await c.request('POST', '/api/auth/google', {
      credential: makeValidGoogleCredential({
        sub: `google-sub-ncb-${i}`,
        email: entry.email,
        name: entry.name,
      }),
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.data.status, 'authenticated');
    clients.push({ guest: loginRes.data.me.guest, client: c });
  }

  for (let i = 0; i < clients.length; i++) {
    const r = await clients[i].client.request('POST', '/api/me/claim', {
      mode: 'random',
    });
    assert.equal(r.status, 200);
    assert.notEqual(r.data.assignment.recipient.id, clients[i].guest.id);
  }

  const goodReveal = await admin.request('POST', '/api/admin/reveal-pairings', {
    password: 'test-admin-password',
  });
  assert.equal(goodReveal.status, 200);
  assert.equal(goodReveal.data.pairings.length, 39);
});
