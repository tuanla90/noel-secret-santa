import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { computeShuffledBoxesForGiver } from './blindBoxAuction.js';
import { createCryptoContext } from './crypto.js';
import { createDb } from './db.js';
import { verifyGoogleIdTokenWithJwks } from './googleAuth.js';
import { TT_DATA_AIML_GUEST_DIRECTORY } from './guestDirectory.js';
import { createApp } from './index.js';

function computeShuffledForTest(db, giverId) {
  const active = db
    .prepare('SELECT * FROM guests WHERE active = 1 ORDER BY id ASC')
    .all()
    .map((r) => ({ ...r }));
  return computeShuffledBoxesForGiver(active, giverId).map((s) => ({
    slotIndex: s.slotIndex,
    id: Number(s.profile.id),
  }));
}

const TEST_CLIENT_ID = '123456789-noel2026.apps.googleusercontent.com';

const { publicKey: TEST_PUB_KEY, privateKey: TEST_PRIV_KEY } =
  crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });

const TEST_JWK = {
  ...TEST_PUB_KEY.export({ format: 'jwk' }),
  kid: 'test-google-kid-1',
  alg: 'RS256',
  use: 'sig',
};

function signTestGoogleJwt(claims) {
  const header = { alg: 'RS256', typ: 'JWT', kid: 'test-google-kid-1' };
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
    allowLocalDevLogin: false,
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
      if (!value) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  cookieHeader() {
    if (this.cookies.size === 0) return '';
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  async request(method, path, body, expectText = false) {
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
    if (expectText) {
      const buf = Buffer.from(await res.arrayBuffer());
      const hasUtf8Bom =
        buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
      const text = buf.toString('utf8').replace(/^\uFEFF/, '');
      return { status: res.status, text, hasUtf8Bom };
    }
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
  }
}

test('End-to-end 6-Event Series: Profile tiers, Anonymous Top 10, Lucky Wheel + Tag Filter + Reroll + Instant 1-1 Lock, Drink CSV, Whispers, Fortune & Guess Santa', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.server.close());

  const admin = new CookieClient(ctx.baseUrl);
  await admin.request('POST', '/api/admin/login', { password: 'test-admin-password' });

  // Log in 6 NCB colleagues via strict Google OAuth (@ncb-bank.vn)
  const members = TT_DATA_AIML_GUEST_DIRECTORY.slice(0, 6);
  const clients = [];
  for (let i = 0; i < members.length; i++) {
    const c = new CookieClient(ctx.baseUrl);
    const res = await c.request('POST', '/api/auth/google', {
      credential: makeValidGoogleCredential({
        sub: `sub-m-${i}`,
        email: members[i].email,
        name: members[i].name,
      }),
    });
    assert.equal(res.status, 200);
    clients.push({ entry: members[i], guest: res.data.me.guest, client: c });
  }

  // --- EVENT 1: Profile Quest validation & Top-tier rewards ---
  // < 3 hobbies MUST fail (400)
  const badProf = await clients[0].client.request('PUT', '/api/me/profile', {
    nickname: 'Dương',
    rsvpStatus: 'attending',
    hobbiesTags: ['Đọc sách', 'Công nghệ'],
    hobbiesNote: 'Thích đồ công nghệ',
    wishlist: [],
    dislikes: 'Không thích đồ ngọt',
  });
  assert.equal(badProf.status, 400);

  // Ranks 1..5 earn 200 XP + 200 Xu; Rank 6 earns 160 XP + 160 Xu
  const hobbySets = [
    ['Đọc sách', 'Công nghệ', 'Cà phê & Trà'],
    ['Nến thơm', 'Skincare', 'Âm nhạc'],
    ['Boardgame', 'Công nghệ', 'Phim ảnh'],
    ['Cà phê & Trà', 'Du lịch', 'Đọc sách'],
    ['Thú cưng', 'Cây cảnh mini', 'Đồ thủ công'],
    ['Thời trang', 'Âm nhạc', 'Nấu ăn'],
  ];

  for (let i = 0; i < clients.length; i++) {
    const okProf = await clients[i].client.request('PUT', '/api/me/profile', {
      nickname: `Nick${i}`,
      rsvpStatus: 'attending',
      hobbiesTags: hobbySets[i],
      hobbiesNote: `Gu số ${i}`,
      wishlist: [{ title: `Quà ${i}`, url: '', note: '' }],
      dislikes: `Kiêng món ${i}`,
    });
    assert.equal(okProf.status, 200);
    const expectedPts = i < 5 ? 200 : 160;
    assert.equal(okProf.data.wallet.xpTotal, expectedPts);
    assert.equal(okProf.data.wallet.coinsBalance, expectedPts);
  }

  // Unauthenticated overview MUST NOT expose guests' real names or nicknames
  const unauthClient = new CookieClient(ctx.baseUrl);
  const unauthOv = await unauthClient.request('GET', '/api/public/overview');
  assert.equal(unauthOv.status, 200);
  assert.deepEqual(unauthOv.data.guests, []);
  assert.equal(unauthOv.data.stats.totalActive, 39);
  assert.equal(unauthOv.data.stats.withWishlistCount, 6);

  // Public Top 10 Leaderboard MUST hide names and coins completely (authenticated gets guests for GiftCoinsModal)
  const ov1 = await clients[0].client.request('GET', '/api/public/overview');
  assert.equal(ov1.data.guests.length, 39);
  assert.equal(ov1.data.leaderboardTop10.top10.length, 10);
  assert.equal(ov1.data.leaderboardTop10.top10[0].xp, 200);
  assert.equal('name' in ov1.data.leaderboardTop10.top10[0], false);
  assert.equal('coins' in ov1.data.leaderboardTop10.top10[0], false);
  assert.equal('coinsBalance' in ov1.data.leaderboardTop10.top10[0], false);

  // Direct legacy /api/me/claim MUST be blocked (403)
  const blockedDirect = await clients[0].client.request('POST', '/api/me/claim', {
    mode: 'random',
  });
  assert.equal(blockedDirect.status, 403);

  // --- EVENT 2A: Admin opens Blind Box Arena ---
  await admin.request('PUT', '/api/admin/phases/blind_box', { status: 'open' });

  // Client 0 buys a Tag Filter ("Nến thơm" -> -30 Xu, XP MUST stay 200!)
  const filtRes = await clients[0].client.request(
    'POST',
    '/api/events/blind-box/filter',
    { tag: 'Nến thơm' }
  );
  assert.equal(filtRes.status, 200);
  assert.equal(filtRes.data.filterResult.charged, 30);
  assert.equal(filtRes.data.wallet.xpTotal, 200);
  assert.equal(filtRes.data.wallet.coinsBalance, 170);

  const matchedSlot0 = filtRes.data.events.arena.boxes.find((b) =>
    b.matchedPurchasedTags.includes('Nến thơm')
  );
  assert.ok(matchedSlot0);
  assert.ok(Array.isArray(matchedSlot0.hobbiesTags));
  assert.ok(matchedSlot0.hobbiesTags.includes('Nến thơm'));

  // Client 0 spins Lucky Wheel on filtered slice pool (activeFilterTags: ['Nến thơm'], 0 Xu), then rerolls once (-50 Xu -> 120 Xu), then locks (+50 XP & +50 Xu -> 250 XP, 170 Xu)
  const open0 = await clients[0].client.request('POST', '/api/events/blind-box/open', {
    isReroll: false,
    activeFilterTags: ['Nến thơm'],
  });
  assert.equal(open0.status, 200);
  assert.equal(open0.data.wallet.coinsBalance, 170);
  assert.ok(
    open0.data.events.arena.myState.previewCandidate.hobbiesTags.includes('Nến thơm')
  );

  const reroll0 = await clients[0].client.request('POST', '/api/events/blind-box/open', {
    isReroll: true,
  });
  assert.equal(reroll0.status, 200);
  assert.equal(reroll0.data.assignment, null); // Still in preview Popup, NOT locked yet!
  assert.equal(reroll0.data.wallet.xpTotal, 200);
  assert.equal(reroll0.data.wallet.coinsBalance, 120);
  const targetOf0Id = reroll0.data.events.arena.myState.previewCandidate.id;

  // Suppose Client 1 had ALSO spun and previewed targetOf0Id right before Client 0 clicked Accept
  const shuffledFor1 = computeShuffledForTest(ctx.db, clients[1].guest.id);
  const slotOfTarget0ForClient1 = shuffledFor1.find(
    (s) => Number(s.id) === Number(targetOf0Id)
  );
  if (slotOfTarget0ForClient1) {
    const pre1 = await clients[1].client.request('POST', '/api/events/blind-box/open', {
      slotIndex: slotOfTarget0ForClient1.slotIndex,
      isReroll: false,
    });
    assert.equal(pre1.status, 200);
  }

  // Client 0 clicks "Chấp Nhận & Khóa Luôn" -> IMMEDIATELY locks 1-1 assignment (+50 XP & +50 Xu)!
  const lock0 = await clients[0].client.request('POST', '/api/events/blind-box/lock');
  assert.equal(lock0.status, 200);
  assert.equal(lock0.data.assignment.recipient.id, targetOf0Id);
  assert.ok(lock0.data.assignment.giftCode);
  assert.equal(lock0.data.wallet.xpTotal, 250);
  assert.equal(lock0.data.wallet.coinsBalance, 170);

  // Nobody else can pick targetOf0Id anymore!
  if (slotOfTarget0ForClient1) {
    const blockedLock1 = await clients[1].client.request(
      'POST',
      '/api/events/blind-box/lock'
    );
    assert.equal(blockedLock1.status, 409);

    // Trying to spin directly onto that settled slot also fails (400)
    const blockedOpen1 = await clients[1].client.request(
      'POST',
      '/api/events/blind-box/open',
      { slotIndex: slotOfTarget0ForClient1.slotIndex, isReroll: false }
    );
    assert.equal(blockedOpen1.status, 400);
  }

  // Client 1 sees 38 profiles total with 1 settled (disabled, NOT disappeared!) and spins a fresh free spin (0 Xu lost!)
  const me1Check = await clients[1].client.request('GET', '/api/me');
  assert.equal(me1Check.data.events.arena.boxes.length, 38);
  assert.equal(
    me1Check.data.events.arena.boxes.filter((b) => b.settled).length,
    1
  );

  const spin1 = await clients[1].client.request('POST', '/api/events/blind-box/open', {
    isReroll: false,
  });
  assert.equal(spin1.status, 200);
  assert.equal(spin1.data.wallet.coinsBalance, 200); // Free spin, 0 Xu deducted!
  const targetOf1Id = spin1.data.events.arena.myState.previewCandidate.id;
  assert.notEqual(targetOf1Id, targetOf0Id);

  const lock1 = await clients[1].client.request('POST', '/api/events/blind-box/lock');
  assert.equal(lock1.status, 200);
  assert.equal(lock1.data.assignment.recipient.id, targetOf1Id);
  assert.equal(lock1.data.wallet.xpTotal, 250);

  // Client 2 tests "Mua Chỉ Định Trực Tiếp" (-120 Xu):
  // 1) Trying to direct-pick targetOf0Id (already locked!) MUST fail with 409 and charge 0 Xu!
  const blockedDirect2 = await clients[2].client.request(
    'POST',
    '/api/events/blind-box/direct-pick',
    { recipientId: targetOf0Id }
  );
  assert.equal(blockedDirect2.status, 409);
  const me2Before = await clients[2].client.request('GET', '/api/me');
  assert.equal(me2Before.data.wallet.coinsBalance, 200);

  // 2) Picking an available colleague locks 1-1 immediately (-120 Xu + 50 XP/Xu completion reward -> 250 XP, 130 Xu)!
  const freeCand2 = me2Before.data.pool.candidates.find((c) => c.canPick);
  assert.ok(freeCand2);
  const directOk2 = await clients[2].client.request(
    'POST',
    '/api/events/blind-box/direct-pick',
    { recipientId: freeCand2.id }
  );
  assert.equal(directOk2.status, 200);
  assert.equal(directOk2.data.assignment.recipient.id, freeCand2.id);
  assert.equal(directOk2.data.wallet.xpTotal, 250);
  assert.equal(directOk2.data.wallet.coinsBalance, 130);

  // Admin auto-matches all remaining 36 stragglers so all 39 members have 1-1 pairings!
  const autoMatch = await admin.request('POST', '/api/admin/blind-box/auto-match');
  assert.equal(autoMatch.status, 200);
  assert.equal(autoMatch.data.matchedCount, 36);

  // --- EVENT 3: Drink Order & Spoiler-Free CSV Export ---
  await admin.request('PUT', '/api/admin/phases/drink_order', {
    status: 'open',
    config: {
      shopName: 'Katinat Noel',
      menuItems: ['Trà Sữa Chôm Chôm', 'Matcha Latte'],
    },
  });

  const drinkRes = await clients[1].client.request(
    'POST',
    '/api/events/drink-order',
    {
      drinkName: 'Matcha Latte',
      sugarLevel: '30% đường',
      iceLevel: 'Ít đá',
      toppingNote: 'Thêm trân châu trắng',
      cupMessage: 'Giáng sinh vui vẻ nhé!',
      upgradeVip: true,
    }
  );
  assert.equal(drinkRes.status, 200);
  assert.equal(drinkRes.data.wallet.xpTotal, 350); // +100 XP (VIP upgrade costs 50 Xu, 0 XP lost!)
  assert.equal(drinkRes.data.events.drinkOrder.myOrder.isVip, true);

  const csvDrinks = await admin.request('GET', '/api/admin/export/drinks.csv', undefined, true);
  assert.equal(csvDrinks.status, 200);
  assert.equal(csvDrinks.hasUtf8Bom, true);
  assert.ok(csvDrinks.text.includes('Matcha Latte'));
  assert.ok(csvDrinks.text.includes('VIP - Upsize / Full Topping'));
  assert.equal(csvDrinks.text.includes('Người đặt'), false);

  // --- EVENT 4, 5, 6: Whisper, Fortune & Guess Santa ---
  await admin.request('PUT', '/api/admin/phases/secret_whisper', { status: 'open' });
  await admin.request('PUT', '/api/admin/phases/fortune_match', { status: 'open' });
  await admin.request('PUT', '/api/admin/phases/guess_santa', { status: 'open' });

  // Client 1 sends a secret whisper to their recipient (`targetOf0Id`)
  const whisp = await clients[1].client.request('POST', '/api/events/whisper', {
    cardTheme: 'crimson_wax',
    alias: 'Tuần Lộc Đỏ',
    message: 'Đoán xem ai vừa gửi Matcha cho bạn nào!',
    shareToWall: true,
  });
  assert.equal(whisp.status, 201);
  assert.equal(whisp.data.wallet.xpTotal, 430); // +80 XP

  // Find which client in our logged-in list (or log in targetOf1Id!) is Client 1's recipient
  const recRow = ctx.db
    .prepare('SELECT * FROM guests WHERE id = ?')
    .get(targetOf1Id);
  const recClient = new CookieClient(ctx.baseUrl);
  await recClient.request('POST', '/api/auth/google', {
    credential: makeValidGoogleCredential({
      sub: String(recRow.google_sub || `sub-target-${recRow.id}`),
      email: recRow.email,
      name: recRow.name,
    }),
  });
  // Ensure recipient has enough coins by completing profile if not yet completed
  if (!recRow.profile_completed_rank) {
    await recClient.request('PUT', '/api/me/profile', {
      nickname: 'Target',
      rsvpStatus: 'attending',
      hobbiesTags: ['Đọc sách', 'Nến thơm', 'Du lịch'],
      hobbiesNote: 'Thích ấm áp',
      wishlist: [],
      dislikes: 'Không thích ồn ào',
    });
  }

  const recMe1 = await recClient.request('GET', '/api/me');
  assert.equal(recMe1.data.events.drinkOrder.incomingDrink.isVip, true);
  assert.equal(recMe1.data.events.whispers.inbox.length, 1);
  const whisperId = recMe1.data.events.whispers.inbox[0].id;

  // Recipient replies anonymously (+40 XP)
  const repRes = await recClient.request(
    'POST',
    `/api/events/whisper/${whisperId}/reply`,
    { replyMessage: 'Cảm ơn ly Matcha siêu ngon nhé!' }
  );
  assert.equal(repRes.status, 200);

  // Recipient proactively spends 25 Xu to send a PUBLIC message TO their unknown Santa, and Santa replies anonymously!
  const coinsBeforeLetter = repRes.data.wallet.coinsBalance;
  const letterRes = await recClient.request('POST', '/api/events/message-to-santa', {
    cardTheme: 'golden_star',
    message: 'Ông Già Noel ơi nhớ giữ ấm nhé, bật mí 1 chút về bạn đi!',
    shareToWall: true,
  });
  assert.equal(letterRes.status, 201);
  assert.equal(letterRes.data.wallet.coinsBalance, coinsBeforeLetter - 25);
  assert.equal(letterRes.data.events.whispers.lettersToMySanta.length, 1);
  assert.equal(letterRes.data.events.whispers.lettersToMySanta[0].isPublic, true);
  assert.ok(
    letterRes.data.hints[0].recipientName.startsWith('Ông Già Noel của ')
  );
  const hintsCountAfterPublicLetter = letterRes.data.hints.length;
  const letterId = letterRes.data.events.whispers.lettersToMySanta[0].id;

  const santaInboxCheck = await clients[1].client.request('GET', '/api/me');
  assert.equal(santaInboxCheck.data.events.whispers.lettersFromMyRecipient.length, 1);
  const santaReplyRes = await clients[1].client.request(
    'POST',
    `/api/events/santa-letter/${letterId}/reply`,
    { replyMessage: 'Gợi ý nhỏ: Santa ngồi rất gần máy pha cà phê!' }
  );
  assert.equal(santaReplyRes.status, 200);

  // Recipient draws Fortune (+50 XP) & buys 1 Santa tag hint (-45 Xu) + dislikes hint (-60 Xu) + Radar (-60 Xu)
  const fortRes = await recClient.request('POST', '/api/events/fortune');
  assert.equal(fortRes.status, 200);
  assert.ok(fortRes.data.events.detective.fortune);

  const buyTag = await recClient.request('POST', '/api/events/detective/buy-tag');
  assert.equal(buyTag.status, 200);

  const buyDis = await recClient.request(
    'POST',
    '/api/events/detective/buy-dislikes'
  );
  assert.equal(buyDis.status, 200);
  assert.equal(buyDis.data.events.detective.santaDislikesText, 'Kiêng món 1');

  const radarRes = await recClient.request('POST', '/api/events/detective/radar');
  assert.equal(radarRes.status, 200);
  assert.equal(radarRes.data.radarEliminatedCount, 5);
  assert.equal(radarRes.data.events.detective.radarUses, 1);
  assert.equal(radarRes.data.events.detective.eliminatedIds.length, 5);
  assert.equal(
    radarRes.data.events.detective.eliminatedIds.includes(clients[1].guest.id),
    false // Real Santa MUST NEVER be eliminated by Radar!
  );

  // Also test PRIVATE letter to Santa (shareToWall: false) -> MUST NOT appear on public hints wall!
  const privLetter = await recClient.request('POST', '/api/events/message-to-santa', {
    cardTheme: 'warm_pine',
    message: 'Thư mật chỉ riêng Santa đọc được thôi nhé!',
    shareToWall: false,
  });
  assert.equal(privLetter.status, 201);
  assert.equal(privLetter.data.events.whispers.lettersToMySanta[0].isPublic, false);
  assert.equal(privLetter.data.hints.length, hintsCountAfterPublicLetter);

  // Recipient correctly locks Suspect #1 = Client 1!
  const xpBeforeScore = buyDis.data.wallet.xpTotal;
  const altSuspect = clients.find(
    (c) =>
      c.guest.id !== Number(recRow.id) && c.guest.id !== clients[1].guest.id
  );
  const guessRes = await recClient.request('POST', '/api/events/detective/guess', {
    suspect1Id: clients[1].guest.id,
    suspect2Id: altSuspect.guest.id,
  });
  assert.equal(guessRes.status, 200);

  // Admin grades Santa guesses -> Recipient gets +250 XP, Client 1 (Santa) loses ZERO points!
  const scoreRes = await admin.request('POST', '/api/admin/detective/score');
  assert.equal(scoreRes.status, 200);
  assert.equal(scoreRes.data.hit1Count, 1);

  const recAfterScore = await recClient.request('GET', '/api/me');
  assert.equal(recAfterScore.data.wallet.xpTotal, xpBeforeScore + 250);

  const santaAfterGuessed = await clients[1].client.request('GET', '/api/me');
  assert.equal(santaAfterGuessed.data.wallet.xpTotal, 430); // Zero penalty!
  const coinsBeforeCab = santaAfterGuessed.data.wallet.coinsBalance;

  // --- BONUS: Tủ Quà Noel point tiers (+100, +80, +50, plus +60 special creative = +290 XP/Xu) ---
  const cabIds = [];
  for (let k = 1; k <= 3; k++) {
    const cabRes = await clients[1].client.request('POST', '/api/me/cabinet', {
      activityType: 'mini_gift',
      note: `Quà tủ bí mật đợt ${k}`,
      proofUrl: `https://drive.google.com/example-proof-${k}`,
    });
    assert.equal(cabRes.status, 201);
    const newestCab = [...cabRes.data.myCabinetDeclarations].sort((a, b) => b.id - a.id)[0];
    cabIds.push(newestCab.id);
  }

  for (let idx = 0; idx < cabIds.length; idx++) {
    const appRes = await admin.request('PUT', `/api/admin/cabinet/${cabIds[idx]}`, {
      adminStatus: 'approved',
      specialCreative: idx === 2,
    });
    assert.equal(appRes.status, 200);
  }

  const santaAfterCab = await clients[1].client.request('GET', '/api/me');
  assert.equal(santaAfterCab.data.wallet.xpTotal, 430 + 290);
  assert.equal(santaAfterCab.data.wallet.coinsBalance, coinsBeforeCab + 290);

  // --- Admin switches a guest's NCB email to personal @gmail.com -> Google login works seamlessly ---
  const editGmailRes = await admin.request(
    'PUT',
    `/api/admin/guests/${clients[0].guest.id}`,
    {
      name: clients[0].guest.name,
      email: 'santa.personal.test@gmail.com',
      nickname: 'GmailNick',
    }
  );
  assert.equal(editGmailRes.status, 200);

  const gmailClient = new CookieClient(ctx.baseUrl);
  const gmailLogin = await gmailClient.request('POST', '/api/auth/google', {
    credential: makeValidGoogleCredential({
      sub: 'sub-new-personal-gmail-999',
      email: 'santa.personal.test@gmail.com',
      name: clients[0].guest.name,
    }),
  });
  assert.equal(gmailLogin.status, 200);
  assert.equal(gmailLogin.data.me.guest.id, clients[0].guest.id);

  // --- Peer-to-peer Designated Coin Gifting (Named & Anonymous, zero XP change!) ---
  const senderBefore = await clients[1].client.request('GET', '/api/me');
  const receiverBefore = await clients[3].client.request('GET', '/api/me');
  const sXp0 = senderBefore.data.wallet.xpTotal;
  const sCoins0 = senderBefore.data.wallet.coinsBalance;
  const rXp0 = receiverBefore.data.wallet.xpTotal;
  const rCoins0 = receiverBefore.data.wallet.coinsBalance;

  // Self-gifting MUST fail (400)
  const selfGift = await clients[1].client.request('POST', '/api/events/gift-coins', {
    recipientId: clients[1].guest.id,
    amount: 10,
    isAnonymous: false,
    message: 'Tự tặng',
  });
  assert.equal(selfGift.status, 400);

  // 1) Named coin gift (25 Xu)
  const namedGift = await clients[1].client.request('POST', '/api/events/gift-coins', {
    recipientId: clients[3].guest.id,
    amount: 25,
    isAnonymous: false,
    message: 'Tặng thêm Xu mua vé chỉ định nhé!',
  });
  assert.equal(namedGift.status, 200);
  assert.equal(namedGift.data.wallet.xpTotal, sXp0); // XP unchanged!
  assert.equal(namedGift.data.wallet.coinsBalance, sCoins0 - 25);

  // 2) Anonymous coin gift (15 Xu)
  const anonGift = await clients[1].client.request('POST', '/api/events/gift-coins', {
    recipientId: clients[3].guest.id,
    amount: 15,
    isAnonymous: true,
    message: 'Quà nhỏ bí mật!',
  });
  assert.equal(anonGift.status, 200);
  assert.equal(anonGift.data.wallet.xpTotal, sXp0);
  assert.equal(anonGift.data.wallet.coinsBalance, sCoins0 - 40);

  const receiverAfter = await clients[3].client.request('GET', '/api/me');
  assert.equal(receiverAfter.data.wallet.xpTotal, rXp0); // Receiver XP unchanged!
  assert.equal(receiverAfter.data.wallet.coinsBalance, rCoins0 + 40);
  const latestRxTx = receiverAfter.data.wallet.transactions[0];
  const prevRxTx = receiverAfter.data.wallet.transactions[1];
  assert.ok(latestRxTx.reason.includes('một đồng nghiệp bí mật'));
  assert.equal(latestRxTx.reason.includes(clients[1].guest.name), false); // Sender name strictly hidden!
  assert.ok(prevRxTx.reason.includes(clients[1].guest.name));
});
