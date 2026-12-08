import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createCryptoContext } from './crypto.js';
import { createDb } from './db.js';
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

test('Seed new event defaults, 4 milestones, shared hobbies, 40 members, and no PIN/pairing leaks', async (t) => {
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
  assert.equal(data.stats.withWishlistCount, 0);
  assert.equal(data.stats.pickedCount, 0);
  assert.equal(data.stats.droppedOffCount, 0);
  assert.ok(data.guests.some((g) => g.name === 'Phạm Hồng Nhung'));
  assert.ok(data.guests.some((g) => g.name === 'Phạm Hồng Nhung (lớn)'));

  for (const g of data.guests) {
    assert.equal('pin_hash' in g, false);
    assert.equal('pinHash' in g, false);
    assert.equal(g.hasPin, false);
  }
});

test('Shared custom hobbies, encrypted assignments, Gift ID, Tủ quà Noel proofs, Sponsor fund, and Anonymous Gift Codes', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.server.close());

  const guest1 = new CookieClient(ctx.baseUrl);
  const guest2 = new CookieClient(ctx.baseUrl);
  const admin = new CookieClient(ctx.baseUrl);

  const overview = await guest1.request('GET', '/api/public/overview');
  const firstGuest = overview.data.guests.find((g) => g.name === 'Nguyễn Hoài Nam');
  const secondGuest = overview.data.guests.find((g) => g.name === 'Bùi Nhật Dương');
  assert.ok(firstGuest && secondGuest);

  // Guest 1 sets PIN and saves a brand new custom hobby tag
  await guest1.request('POST', '/api/auth/setup-pin', {
    guestId: firstGuest.id,
    pin: '2512',
  });
  const addHobbyRes = await guest1.request('POST', '/api/hobby-options', {
    label: 'Gốm Thủ Công',
  });
  assert.equal(addHobbyRes.status, 200);
  assert.ok(addHobbyRes.data.hobbyOptions.includes('Gốm Thủ Công'));

  // Guest 2 logs in and immediately sees the shared custom hobby option
  const setup2 = await guest2.request('POST', '/api/auth/setup-pin', {
    guestId: secondGuest.id,
    pin: '1111',
  });
  assert.ok(setup2.data.hobbyOptions.includes('Gốm Thủ Công'));

  // Guest 2 picks Guest 1 -> receives NOEL-XXXX gift code and checklist
  const claimRes = await guest2.request('POST', '/api/me/claim', {
    mode: 'manual',
    recipientId: firstGuest.id,
  });
  assert.equal(claimRes.status, 200);
  const giftCode = claimRes.data.assignment.giftCode;
  assert.match(giftCode, /^NOEL-[A-Z0-9]{4}$/);
  assert.deepEqual(claimRes.data.assignment.checklist, {
    chooseGift: false,
    stickId: false,
    miniSurprise: false,
    keepSecret: false,
  });

  // Raw SQLite inspection: assignments row MUST NOT store plaintext giver_id, recipient_id, or giftCode
  const rawRow = ctx.db.prepare('SELECT * FROM assignments LIMIT 1').get();
  assert.equal('giver_id' in rawRow, false);
  assert.equal('recipient_id' in rawRow, false);
  assert.equal(rawRow.payload_enc.startsWith('v1:'), true);
  assert.equal(rawRow.payload_enc.includes(giftCode), false);
  assert.equal(rawRow.payload_enc.includes('Nguyễn Hoài Nam'), false);

  // Update checklist and verify persistence
  const chkRes = await guest2.request('PUT', '/api/me/checklist', {
    checklist: {
      chooseGift: true,
      stickId: true,
      miniSurprise: false,
      keepSecret: true,
    },
  });
  assert.equal(chkRes.status, 200);
  assert.equal(chkRes.data.assignment.checklist.chooseGift, true);
  assert.equal(chkRes.data.assignment.checklist.stickId, true);
  assert.equal(chkRes.data.assignment.checklist.miniSurprise, false);
  assert.equal(chkRes.data.assignment.checklist.keepSecret, true);

  // Tủ quà Noel proof validation: missing photoData and proofUrl returns 400
  const badCab = await guest2.request('POST', '/api/me/cabinet', {
    activityType: 'mini_gift',
    note: 'Ly trà sữa',
    photoData: '',
    proofUrl: '',
  });
  assert.equal(badCab.status, 400);

  // Valid photoData proof declaration succeeds (201)
  const TINY_PNG =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const okCab = await guest2.request('POST', '/api/me/cabinet', {
    activityType: 'mini_gift',
    note: 'Đặt ly cà phê muối kèm note vào ngăn 3 Tủ quà Noel',
    photoData: TINY_PNG,
    proofUrl: '',
  });
  assert.equal(okCab.status, 201);
  assert.equal(okCab.data.myCabinetDeclarations.length, 1);
  assert.equal(okCab.data.mySponsorAmount, 0);
  const cabId = okCab.data.myCabinetDeclarations[0].id;

  // Owner-only delete check: guest1 cannot delete guest2's declaration
  const wrongDel = await guest1.request('DELETE', `/api/me/cabinet/${cabId}`);
  assert.equal(wrongDel.status, 404);

  // Second declaration via proofUrl
  const okCab2 = await guest2.request('POST', '/api/me/cabinet', {
    activityType: 'puzzle',
    note: 'Ô chữ gợi ý mini',
    photoData: '',
    proofUrl: 'https://drive.google.com/file/d/sample-proof',
  });
  assert.equal(okCab2.status, 201);
  assert.equal(okCab2.data.myCabinetDeclarations.length, 2);
  const cabId2 = okCab2.data.myCabinetDeclarations[0].id;

  // Guest 2 posts an anonymous hint onto the Secret Wall
  const hintRes = await guest2.request('POST', '/api/me/hints', {
    alias: 'Tuần Lộc Cà Phê',
    message: 'Hôm nay thử mở ngăn kéo bàn làm việc xem có điều ngọt ngào gì không nhé!',
  });
  assert.equal(hintRes.status, 201);
  assert.equal(hintRes.data.hints.length, 1);
  assert.equal(hintRes.data.hints[0].recipientName, 'Nguyễn Hoài Nam');
  assert.equal(hintRes.data.hints[0].alias, 'Tuần Lộc Cà Phê');
  assert.equal('giverName' in hintRes.data.hints[0], false);
  assert.equal('giverId' in hintRes.data.hints[0], false);

  // Admin checks cabinet declarations & anonymous gift codes (strictly no names in gift codes)
  await admin.request('POST', '/api/admin/login', { password: 'test-admin-password' });
  const dashBefore = await admin.request('GET', '/api/admin/dashboard');
  assert.equal(dashBefore.status, 200);
  assert.equal(dashBefore.data.stats.cabinetDeclaredGuestsCount, 1);
  assert.equal(dashBefore.data.stats.cabinetTotalSubmissions, 2);
  assert.equal(dashBefore.data.stats.cabinetPendingCount, 2);
  assert.equal(dashBefore.data.stats.sponsorFundTotal, 0);
  assert.equal(dashBefore.data.cabinetDeclarations.length, 2);
  assert.equal('recipientId' in dashBefore.data.cabinetDeclarations[0], false);
  assert.equal('giftCode' in dashBefore.data.cabinetDeclarations[0], false);

  assert.equal(dashBefore.data.anonymousGiftCodes.length, 1);
  assert.equal(dashBefore.data.anonymousGiftCodes[0].giftCode, giftCode);
  assert.equal('giverName' in dashBefore.data.anonymousGiftCodes[0], false);
  assert.equal('recipientName' in dashBefore.data.anonymousGiftCodes[0], false);
  assert.equal('giverId' in dashBefore.data.anonymousGiftCodes[0], false);

  const codesRes = await admin.request('GET', '/api/admin/gift-codes');
  assert.equal(codesRes.status, 200);
  assert.deepEqual(Object.keys(codesRes.data.codes[0]).sort(), [
    'droppedOffAt',
    'giftCode',
    'giftDroppedOff',
  ]);

  // Approve 1st declaration -> Sponsor fund becomes 50.000đ
  const rev1 = await admin.request('PUT', `/api/admin/cabinet/${cabId}`, {
    adminStatus: 'approved',
    specialCreative: false,
  });
  assert.equal(rev1.status, 200);
  const dash50 = await admin.request('GET', '/api/admin/dashboard');
  assert.equal(dash50.data.stats.sponsorFundTotal, 50000);

  // Mark 1st declaration as special creative -> Sponsor fund becomes 100.000đ
  const revCreative = await admin.request('PUT', `/api/admin/cabinet/${cabId}`, {
    specialCreative: true,
  });
  assert.equal(revCreative.status, 200);
  const dash100 = await admin.request('GET', '/api/admin/dashboard');
  assert.equal(dash100.data.stats.sponsorFundTotal, 100000);

  // Owner deletes 2nd declaration cleanly
  const delOwn = await guest2.request('DELETE', `/api/me/cabinet/${cabId2}`);
  assert.equal(delOwn.status, 200);
  assert.equal(delOwn.data.myCabinetDeclarations.length, 1);
  assert.equal(delOwn.data.mySponsorAmount, 100000);

  // Admin marks gift dropped off by giftCode (no spoiler names returned)
  const dropRes = await admin.request('POST', '/api/admin/gift-dropoff', {
    giftCode,
    droppedOff: true,
  });
  assert.equal(dropRes.status, 200);
  assert.equal(dropRes.data.giftDroppedOff, true);
  assert.equal('recipientName' in dropRes.data, false);
  assert.equal('giverName' in dropRes.data, false);

  // Admin 2-step gift code lookup: Step 1 only reveals recipientName
  const step1 = await admin.request('POST', '/api/admin/gift-lookup', {
    giftCode,
    revealGiver: false,
  });
  assert.equal(step1.status, 200);
  assert.equal(step1.data.recipientName, 'Nguyễn Hoài Nam');
  assert.equal(step1.data.giverName, null);
  assert.equal(step1.data.giftDroppedOff, true);

  // Step 2 reveals giverName
  const step2 = await admin.request('POST', '/api/admin/gift-lookup', {
    giftCode,
    revealGiver: true,
  });
  assert.equal(step2.status, 200);
  assert.equal(step2.data.recipientName, 'Nguyễn Hoài Nam');
  assert.equal(step2.data.giverName, 'Bùi Nhật Dương');

  // Guest 1 updates their wishlist and Guest 2 sees it live
  const profRes = await guest1.request('PUT', '/api/me/profile', {
    nickname: 'Nam Cà Phê',
    rsvpStatus: 'attending',
    hobbiesTags: ['Đọc sách', 'Gốm Thủ Công'],
    hobbiesNote: 'Thích đồ handmade',
    wishlist: [
      { title: 'Khăn len đỏ Noel', url: 'https://example.com/scarf', note: 'Ấm áp' },
    ],
    dislikes: 'Không thích đồ quá ngọt',
  });
  assert.equal(profRes.status, 200);

  const me2 = await guest2.request('GET', '/api/me');
  assert.equal(me2.data.assignment.recipient.wishlist[0].title, 'Khăn len đỏ Noel');
});

test('Deadlock prevention for final 2 givers & duplicate claim prevention (409)', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.server.close());

  const admin = new CookieClient(ctx.baseUrl);
  await admin.request('POST', '/api/admin/login', { password: 'test-admin-password' });

  const importRes = await admin.request('POST', '/api/admin/guests', {
    names: ['An', 'Bình', 'Chi'],
    replaceAll: true,
  });
  assert.equal(importRes.status, 200);
  assert.equal(importRes.data.addedCount, 3);

  const overview = await admin.request('GET', '/api/public/overview');
  const an = overview.data.guests.find((g) => g.name === 'An');
  const binh = overview.data.guests.find((g) => g.name === 'Bình');
  const chi = overview.data.guests.find((g) => g.name === 'Chi');

  const clientAn = new CookieClient(ctx.baseUrl);
  const clientBinh = new CookieClient(ctx.baseUrl);
  const clientChi = new CookieClient(ctx.baseUrl);

  await clientAn.request('POST', '/api/auth/setup-pin', { guestId: an.id, pin: '1001' });
  await clientBinh.request('POST', '/api/auth/setup-pin', { guestId: binh.id, pin: '1002' });
  await clientChi.request('POST', '/api/auth/setup-pin', { guestId: chi.id, pin: '1003' });

  await clientAn.request('POST', '/api/me/claim', { mode: 'manual', recipientId: binh.id });

  const binhMe = await clientBinh.request('GET', '/api/me');
  assert.equal(binhMe.data.pool.deadlockGuardActive, true);
  assert.deepEqual(
    binhMe.data.pool.eligible.map((g) => g.id),
    [chi.id]
  );

  const forbiddenPick = await clientBinh.request('POST', '/api/me/claim', {
    mode: 'manual',
    recipientId: an.id,
  });
  assert.equal(forbiddenPick.status, 409);

  await clientBinh.request('POST', '/api/me/claim', { mode: 'manual', recipientId: chi.id });

  const dupGiver = await clientAn.request('POST', '/api/me/claim', { mode: 'random' });
  assert.equal(dupGiver.status, 409);

  const chiClaim = await clientChi.request('POST', '/api/me/claim', { mode: 'random' });
  assert.equal(chiClaim.status, 200);
  assert.equal(chiClaim.data.assignment.recipient.id, an.id);
});

test('Full 40-guest Secret Santa simulation produces strict bijection + spoiler-free admin + 40 anonymous codes', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.server.close());

  const admin = new CookieClient(ctx.baseUrl);
  const overview = await admin.request('GET', '/api/public/overview');
  const guests = overview.data.guests;
  assert.equal(guests.length, 40);

  const clients = [];
  for (let i = 0; i < guests.length; i++) {
    const c = new CookieClient(ctx.baseUrl);
    await c.request('POST', '/api/auth/setup-pin', {
      guestId: guests[i].id,
      pin: String(3000 + i).padStart(4, '0'),
    });
    clients.push({ guest: guests[i], client: c });
  }

  const me0 = await clients[0].client.request('GET', '/api/me');
  const pick0 = me0.data.pool.eligible[5];
  const res0 = await clients[0].client.request('POST', '/api/me/claim', {
    mode: 'manual',
    recipientId: pick0.id,
  });
  assert.equal(res0.status, 200);

  const conflict = await clients[1].client.request('POST', '/api/me/claim', {
    mode: 'manual',
    recipientId: pick0.id,
  });
  assert.equal(conflict.status, 409);

  for (let i = 1; i < clients.length; i++) {
    const r = await clients[i].client.request('POST', '/api/me/claim', {
      mode: 'random',
    });
    assert.equal(r.status, 200);
    assert.notEqual(r.data.assignment.recipient.id, clients[i].guest.id);
  }

  await admin.request('POST', '/api/admin/login', { password: 'test-admin-password' });
  const dash = await admin.request('GET', '/api/admin/dashboard');
  assert.equal(dash.status, 200);
  assert.equal(dash.data.stats.pickedCount, 40);
  assert.equal('assignments' in dash.data, false);
  assert.equal('pairings' in dash.data, false);
  assert.equal(dash.data.anonymousGiftCodes.length, 40);
  for (let i = 1; i < dash.data.anonymousGiftCodes.length; i++) {
    assert.ok(
      dash.data.anonymousGiftCodes[i - 1].giftCode.localeCompare(
        dash.data.anonymousGiftCodes[i].giftCode
      ) <= 0
    );
  }
  for (const item of dash.data.anonymousGiftCodes) {
    assert.equal('giverName' in item, false);
    assert.equal('recipientName' in item, false);
    assert.equal('giverId' in item, false);
    assert.equal('recipientId' in item, false);
  }
  for (const g of dash.data.guests) {
    assert.equal('recipientId' in g, false);
    assert.equal('recipientName' in g, false);
    assert.equal('giftCode' in g, false);
    assert.equal(g.hasPicked, true);
    assert.equal(g.hasBeenPicked, true);
  }

  const badReveal = await admin.request('POST', '/api/admin/reveal-pairings', {
    password: 'wrong',
  });
  assert.equal(badReveal.status, 403);

  const goodReveal = await admin.request('POST', '/api/admin/reveal-pairings', {
    password: 'test-admin-password',
  });
  assert.equal(goodReveal.status, 200);
  assert.equal(goodReveal.data.pairings.length, 40);

  const givers = new Set(goodReveal.data.pairings.map((p) => p.giverId));
  const recipients = new Set(goodReveal.data.pairings.map((p) => p.recipientId));
  const codes = new Set(goodReveal.data.pairings.map((p) => p.giftCode));
  assert.equal(givers.size, 40);
  assert.equal(recipients.size, 40);
  assert.equal(codes.size, 40);
  for (const p of goodReveal.data.pairings) {
    assert.notEqual(p.giverId, p.recipientId);
  }
});
