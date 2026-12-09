import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { createCryptoContext } from './crypto.js';
import { createDb, migrateGuestsAuthColumns } from './db.js';
import { TT_DATA_AIML_GUEST_DIRECTORY } from './guestDirectory.js';
import { createApp } from './index.js';

function startTestServer() {
  const db = createDb(':memory:');
  const cryptoCtx = createCryptoContext({
    keyMaterial: 'unit-test-encryption-key-2026',
  });
  const app = createApp({
    db,
    cryptoCtx,
    adminPassword: 'test-admin-password',
    sessionSecret: 'test-session-secret-123456',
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

test('Seed defaults, 40 members, legacy PIN endpoints disabled, and no email/employeeCode leaks on public API', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.server.close());

  const client = new CookieClient(ctx.baseUrl);
  const { status, data } = await client.request('GET', '/api/public/overview');
  assert.equal(status, 200);
  assert.equal(data.event.venueName, 'Coming Soon');
  assert.equal(data.event.budgetText, 'Min 250.000đ');
  assert.equal(data.event.dresscodeTitle, 'Noel');
  assert.equal(data.event.milestones.length, 4);
  assert.ok(data.hobbyOptions.includes('Đọc sách'));
  assert.equal(data.guests.length, 40);
  assert.equal(data.stats.totalActive, 40);
  assert.ok(data.guests.some((g) => g.name === 'Phạm Hồng Nhung'));
  assert.ok(data.guests.some((g) => g.name === 'Phạm Hồng Nhung (lớn)'));

  for (const g of data.guests) {
    assert.equal('pin_hash' in g, false);
    assert.equal('email' in g, false);
    assert.equal('employeeCode' in g, false);
    assert.equal('employee_code' in g, false);
  }

  // Legacy name-pick PIN login endpoints MUST be blocked (403)
  const oldSetup = await client.request('POST', '/api/auth/setup-pin', {
    guestId: 1,
    pin: '1234',
  });
  assert.equal(oldSetup.status, 403);

  const oldLogin = await client.request('POST', '/api/auth/login', {
    guestId: 1,
    pin: '1234',
  });
  assert.equal(oldLogin.status, 403);
});

test('NCB Email + Employee Code auth (full & short code, prefix auto-domain, intern PIN fallback, and SQLite auto-migration)', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.server.close());

  // 1. Check email endpoint with username prefix ("tuanla2" -> "tuanla2@ncb-bank.vn")
  const c1 = new CookieClient(ctx.baseUrl);
  const chk = await c1.request('POST', '/api/auth/email/check', { email: 'tuanla2' });
  assert.equal(chk.status, 200);
  assert.equal(chk.data.email, 'tuanla2@ncb-bank.vn');
  assert.equal(chk.data.guestName, 'Lê Anh Tuấn');
  assert.equal(chk.data.authMode, 'employee_code');

  // Wrong employee code -> 401
  const badLogin = await c1.request('POST', '/api/auth/email/login', {
    email: 'tuanla2',
    credential: 'A99999',
  });
  assert.equal(badLogin.status, 401);

  // Short employee code ("a10734") -> 200
  const shortLogin = await c1.request('POST', '/api/auth/email/login', {
    email: 'tuanla2',
    credential: 'a10734',
  });
  assert.equal(shortLogin.status, 200);
  assert.equal(shortLogin.data.guest.name, 'Lê Anh Tuấn');
  assert.equal(shortLogin.data.guest.email, 'tuanla2@ncb-bank.vn');

  // Full employee code ("1.2023.A09898") -> 200
  const c2 = new CookieClient(ctx.baseUrl);
  const fullLogin = await c2.request('POST', '/api/auth/email/login', {
    email: 'namnh10@ncb-bank.vn',
    credential: '1.2023.A09898',
  });
  assert.equal(fullLogin.status, 200);
  assert.equal(fullLogin.data.guest.name, 'Nguyễn Hoài Nam');

  // 2. Intern without employee code ("dungn@ncb-bank.vn") -> pin_setup then pin_login
  const cIntern = new CookieClient(ctx.baseUrl);
  const chkIntern1 = await cIntern.request('POST', '/api/auth/email/check', {
    email: 'dungn@ncb-bank.vn',
  });
  assert.equal(chkIntern1.status, 200);
  assert.equal(chkIntern1.data.authMode, 'pin_setup');

  const setupIntern = await cIntern.request('POST', '/api/auth/email/login', {
    email: 'dungn@ncb-bank.vn',
    credential: '2412',
    confirmPin: '2412',
  });
  assert.equal(setupIntern.status, 200);
  assert.equal(setupIntern.data.guest.name, 'Nguyễn Dũng');

  const cIntern2 = new CookieClient(ctx.baseUrl);
  const chkIntern2 = await cIntern2.request('POST', '/api/auth/email/check', {
    email: 'dungn',
  });
  assert.equal(chkIntern2.data.authMode, 'pin_login');

  const reloginIntern = await cIntern2.request('POST', '/api/auth/email/login', {
    email: 'dungn',
    credential: '2412',
  });
  assert.equal(reloginIntern.status, 200);

  // 3. Verify non-destructive SQLite auto-migration from older schema without email/employee_code
  const legacyDb = new DatabaseSync(':memory:');
  legacyDb.exec(`
    CREATE TABLE guests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      nickname TEXT NOT NULL DEFAULT '',
      pin_hash TEXT,
      rsvp_status TEXT NOT NULL DEFAULT 'pending',
      hobbies_tags_json TEXT NOT NULL DEFAULT '[]',
      hobbies_note TEXT NOT NULL DEFAULT '',
      wishlist_json TEXT NOT NULL DEFAULT '[]',
      dislikes TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    INSERT INTO guests (name, nickname, rsvp_status, wishlist_json, created_at, updated_at)
    VALUES ('Lê Anh Tuấn', 'Tuấn BI', 'attending', '[{"title":"Sách AI","url":"","note":""}]', '2026-12-08', '2026-12-08');
  `);
  migrateGuestsAuthColumns(legacyDb);
  const migratedRow = legacyDb.prepare('SELECT * FROM guests WHERE id = 1').get();
  assert.equal(migratedRow.email, 'tuanla2@ncb-bank.vn');
  assert.equal(migratedRow.employee_code, '1.2024.A10734');
  assert.equal(migratedRow.nickname, 'Tuấn BI');
});

test('Shared custom hobbies, encrypted assignments, Gift ID, Tủ quà Noel proofs, Sponsor fund, and Factory Reset', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.server.close());

  const guest1 = new CookieClient(ctx.baseUrl);
  const guest2 = new CookieClient(ctx.baseUrl);
  const admin = new CookieClient(ctx.baseUrl);

  const login1 = await guest1.request('POST', '/api/auth/email/login', {
    email: 'namnh10@ncb-bank.vn',
    credential: '1.2023.A09898',
  });
  assert.equal(login1.status, 200);
  const firstGuestId = login1.data.guest.id;

  const addHobbyRes = await guest1.request('POST', '/api/hobby-options', {
    label: 'Gốm Thủ Công',
  });
  assert.equal(addHobbyRes.status, 200);
  assert.ok(addHobbyRes.data.hobbyOptions.includes('Gốm Thủ Công'));

  const login2 = await guest2.request('POST', '/api/auth/email/login', {
    email: 'duongbn@ncb-bank.vn',
    credential: 'A09899',
  });
  assert.equal(login2.status, 200);
  assert.ok(login2.data.hobbyOptions.includes('Gốm Thủ Công'));

  const claimRes = await guest2.request('POST', '/api/me/claim', {
    mode: 'manual',
    recipientId: firstGuestId,
  });
  assert.equal(claimRes.status, 200);
  const giftCode = claimRes.data.assignment.giftCode;
  assert.match(giftCode, /^NOEL-[A-Z0-9]{4}$/);

  const TINY_PNG =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const okCab = await guest2.request('POST', '/api/me/cabinet', {
    activityType: 'mini_gift',
    note: 'Đặt ly cà phê muối kèm note vào ngăn 3 Tủ quà Noel',
    photoData: TINY_PNG,
    proofUrl: '',
  });
  assert.equal(okCab.status, 201);
  const cabId = okCab.data.myCabinetDeclarations[0].id;

  await admin.request('POST', '/api/admin/login', { password: 'test-admin-password' });
  const revCreative = await admin.request('PUT', `/api/admin/cabinet/${cabId}`, {
    specialCreative: true,
  });
  assert.equal(revCreative.status, 200);

  const dash100 = await admin.request('GET', '/api/admin/dashboard');
  assert.equal(dash100.data.stats.sponsorFundTotal, 100000);
  assert.equal(dash100.data.stats.emailConfiguredCount, 40);

  // Factory reset requires valid admin password
  const badReset = await admin.request('POST', '/api/admin/factory-reset', {
    password: 'wrong-password',
  });
  assert.equal(badReset.status, 403);

  const okReset = await admin.request('POST', '/api/admin/factory-reset', {
    password: 'test-admin-password',
  });
  assert.equal(okReset.status, 200);

  const dashAfterReset = await admin.request('GET', '/api/admin/dashboard');
  assert.equal(dashAfterReset.data.guests.length, 40);
  assert.equal(dashAfterReset.data.stats.pickedCount, 0);
  assert.equal(dashAfterReset.data.stats.sponsorFundTotal, 0);
});

test('Deadlock prevention for final 2 givers & duplicate claim prevention (409) with bulk Excel-style email import', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.server.close());

  const admin = new CookieClient(ctx.baseUrl);
  await admin.request('POST', '/api/admin/login', { password: 'test-admin-password' });

  const importRes = await admin.request('POST', '/api/admin/guests', {
    names: [
      'An | an@ncb-bank.vn | 1.2025.A00001',
      'Bình\tbinh@ncb-bank.vn\t1.2025.A00002',
      'Chi | chi@ncb-bank.vn | 1.2025.A00003',
    ],
    replaceAll: true,
  });
  assert.equal(importRes.status, 200);
  assert.equal(importRes.data.addedCount, 3);

  const clientAn = new CookieClient(ctx.baseUrl);
  const clientBinh = new CookieClient(ctx.baseUrl);
  const clientChi = new CookieClient(ctx.baseUrl);

  const meAn = await clientAn.request('POST', '/api/auth/email/login', {
    email: 'an@ncb-bank.vn',
    credential: 'A00001',
  });
  const meBinhLogin = await clientBinh.request('POST', '/api/auth/email/login', {
    email: 'binh@ncb-bank.vn',
    credential: 'A00002',
  });
  const meChiLogin = await clientChi.request('POST', '/api/auth/email/login', {
    email: 'chi@ncb-bank.vn',
    credential: 'A00003',
  });

  const anId = meAn.data.guest.id;
  const binhId = meBinhLogin.data.guest.id;
  const chiId = meChiLogin.data.guest.id;

  await clientAn.request('POST', '/api/me/claim', { mode: 'manual', recipientId: binhId });

  const binhMe = await clientBinh.request('GET', '/api/me');
  assert.equal(binhMe.data.pool.deadlockGuardActive, true);
  assert.deepEqual(
    binhMe.data.pool.eligible.map((g) => g.id),
    [chiId]
  );

  const forbiddenPick = await clientBinh.request('POST', '/api/me/claim', {
    mode: 'manual',
    recipientId: anId,
  });
  assert.equal(forbiddenPick.status, 409);

  await clientBinh.request('POST', '/api/me/claim', { mode: 'manual', recipientId: chiId });

  const chiClaim = await clientChi.request('POST', '/api/me/claim', { mode: 'random' });
  assert.equal(chiClaim.status, 200);
  assert.equal(chiClaim.data.assignment.recipient.id, anId);
});

test('Full 40-guest Secret Santa simulation using real NCB directory emails & employee codes', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.server.close());

  const admin = new CookieClient(ctx.baseUrl);
  const clients = [];

  for (let i = 0; i < TT_DATA_AIML_GUEST_DIRECTORY.length; i++) {
    const entry = TT_DATA_AIML_GUEST_DIRECTORY[i];
    const c = new CookieClient(ctx.baseUrl);
    const loginRes = entry.employeeCode
      ? await c.request('POST', '/api/auth/email/login', {
          email: entry.email,
          credential: entry.employeeCode,
        })
      : await c.request('POST', '/api/auth/email/login', {
          email: entry.email,
          credential: String(4000 + i).padStart(4, '0'),
          confirmPin: String(4000 + i).padStart(4, '0'),
        });

    assert.equal(loginRes.status, 200, `Login failed for ${entry.name} (${entry.email})`);
    clients.push({ guest: loginRes.data.guest, client: c });
  }

  for (let i = 0; i < clients.length; i++) {
    const r = await clients[i].client.request('POST', '/api/me/claim', {
      mode: 'random',
    });
    assert.equal(r.status, 200);
    assert.notEqual(r.data.assignment.recipient.id, clients[i].guest.id);
  }

  await admin.request('POST', '/api/admin/login', { password: 'test-admin-password' });
  const goodReveal = await admin.request('POST', '/api/admin/reveal-pairings', {
    password: 'test-admin-password',
  });
  assert.equal(goodReveal.status, 200);
  assert.equal(goodReveal.data.pairings.length, 40);

  const givers = new Set(goodReveal.data.pairings.map((p) => p.giverId));
  const recipients = new Set(goodReveal.data.pairings.map((p) => p.recipientId));
  assert.equal(givers.size, 40);
  assert.equal(recipients.size, 40);
});
