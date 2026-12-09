import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import {
  REMOVED_DIRECTORY_EMAILS,
  REMOVED_DIRECTORY_NAMES,
  TT_DATA_AIML_GUEST_DIRECTORY,
  findDirectoryEntryByName,
  normalizeDirectoryName,
  normalizeEmployeeCode,
  normalizeNcbEmail,
} from './guestDirectory.js';
import {
  clearGamificationTables,
  migrateGamificationSchema,
} from './gamificationDb.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_DB_PATH = path.resolve(__dirname, '../data/noel.sqlite');

export const DEFAULT_HOBBY_OPTIONS = [
  'Đọc sách',
  'Cà phê & Trà',
  'Nến thơm',
  'Skincare',
  'Boardgame',
  'Công nghệ',
  'Nấu ăn',
  'Âm nhạc',
  'Du lịch',
  'Thú cưng',
  'Sổ tay & Văn phòng phẩm',
  'Đồ thủ công',
  'Thời trang',
  'Cây cảnh mini',
  'Phim ảnh',
];

export const SAMPLE_EVENT = {
  title: 'Secret Santa 2026 – TT Data & AIML',
  subtitle: '“Bạn làm một việc tốt – người khác nhận thêm một điều tốt.”',
  welcomeMessage:
    'Năm nay mỗi người sẽ là Santa bí mật của một đồng nghiệp! Khai hồ sơ sở thích, canh giờ G chọn người, tạo chuỗi bất ngờ góp quỹ TT và hẹn nhau đêm tiệc trao quà.',
  eventDate: '2026-12-24T18:00:00+07:00',
  eventDateLabel: 'Dự kiến 18:00 · Thứ Năm, 24/12/2026 (BTC thông báo sau)',
  venueName: 'Coming Soon',
  venueAddress: 'Tủ quà Noel mở 10:00 mỗi sáng · Địa điểm tiệc trao quà BTC sẽ thông báo sau!',
  mapsUrl: '',
  dresscodeTitle: 'Noel',
  dresscodeDesc:
    'Trang phục mang sắc màu Giáng Sinh như Đỏ Noel, Trắng Tuyết, Xanh Lá Thông hoặc điểm xuyết phụ kiện tuần lộc, mũ Santa thật xinh nhé!',
  dresscodeSwatches: [
    { name: 'Đỏ Noel', hex: '#B5121B' },
    { name: 'Trắng Tuyết', hex: '#FFFFFF' },
    { name: 'Xanh Thông', hex: '#146B53' },
    { name: 'Vàng Sao', hex: '#F2B705' },
  ],
  budgetText: 'Min 250.000đ',
  rules: [
    'Bước 1 (10:00 ngày 09/12/2026): Đăng nhập bằng mã cá nhân, khai hồ sơ sở thích để Santa hiểu bạn hơn. Bước 2 – GIỜ G (11:00 Thứ Tư 09/12): Mở chọn người (Random hoặc tự chọn), ai nhanh tay chọn trước — hạn chọn 17:00 10/12.',
    'Quà chính tối thiểu 250.000đ, khuyến khích kèm thiệp (ký tên hay ẩn danh tuỳ bạn). Trên hộp quà CHỈ dán duy nhất Mã ID bí mật (không ghi tên người nhận lẫn người gửi).',
    'Hành trình bất ngờ trước Noel: quà nhỏ, thông điệp, câu đố bỏ vào Tủ quà Noel — Admin mở tủ 10:00 mỗi sáng và trao tận tay! Nộp bill/bằng chứng trên app để khoản hoàn 50.000đ – 100.000đ được trả vào quỹ hoạt động TT.',
    'Luật vàng: Giữ bí mật tuyệt đối người bạn tặng cho đến tiệc trao quà! Mọi thắc mắc liên hệ BTC: Phương.',
  ],
  milestones: [
    {
      key: 'register',
      dateRange: '10:00 09/12 – 17:00 10/12',
      title: 'Khai Hồ Sơ & Mở Chọn',
      description:
        '10:00 ngày 09/12 đăng nhập khai sở thích. Giờ G 11:00 Thứ Tư 09/12 mở chọn người (Random hoặc tự chọn). Hạn chót: 17:00 10/12.',
      chibi: 'register',
    },
    {
      key: 'surprise',
      dateRange: '11/12 – 23/12',
      title: 'Chuỗi Ngày Bất Ngờ',
      description:
        'Gửi quà nhỏ, hint, câu đố vào Tủ quà Noel (mở tủ 10:00 mỗi sáng). Nộp bill/ảnh trên app để góp 50k–100k vào quỹ hoạt động TT!',
      chibi: 'surprise',
    },
    {
      key: 'dropoff',
      dateRange: '18/12 – 22/12',
      title: 'Tập Kết Quà Chính',
      description:
        'Chuẩn bị quà chính tối thiểu 250.000đ kèm thiệp (khuyến khích), dán duy nhất Mã ID bí mật lên hộp quà (không ghi tên!) và gửi tập kết.',
      chibi: 'dropoff',
    },
    {
      key: 'party',
      dateRange: 'Dự kiến 24/12 · 18:00',
      title: 'Tiệc Trao Quà Noel',
      description:
        'Tra Mã ID gọi chủ nhân bóc quà, công bố tổng tiền quỹ TT các Santa đã góp được và bật mí Ông Già Noel! (BTC sẽ thông báo chi tiết).',
      chibi: 'party',
    },
  ],
};

export const TT_DATA_AIML_GUEST_NAMES = TT_DATA_AIML_GUEST_DIRECTORY.map(
  (entry) => entry.name
);

export const SAMPLE_GUESTS = TT_DATA_AIML_GUEST_DIRECTORY.map((entry) => ({
  name: entry.name,
  email: normalizeNcbEmail(entry.email),
  employeeCode: normalizeEmployeeCode(entry.employeeCode),
  nickname: '',
  rsvpStatus: 'pending',
  hobbiesTags: [],
  hobbiesNote: '',
  wishlist: [],
  dislikes: '',
}));

function safeJsonParse(str, fallback) {
  if (!str) return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

export function normalizeGuestName(name) {
  return String(name || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('vi-VN');
}

export function formatEventRow(row) {
  if (!row) return null;
  const r = { ...row };
  return {
    id: r.id,
    title: r.title,
    subtitle: r.subtitle,
    welcomeMessage: r.welcome_message,
    eventDate: r.event_date,
    eventDateLabel: r.event_date_label || SAMPLE_EVENT.eventDateLabel,
    venueName: r.venue_name,
    venueAddress: r.venue_address,
    mapsUrl: r.maps_url,
    dresscodeTitle: r.dresscode_title,
    dresscodeDesc: r.dresscode_desc,
    dresscodeSwatches: safeJsonParse(r.dresscode_swatches_json, []),
    budgetText: r.budget_text,
    rules: safeJsonParse(r.rules_json, []),
    milestones: safeJsonParse(r.milestones_json, SAMPLE_EVENT.milestones),
    updatedAt: r.updated_at,
  };
}

export function formatGuestPublicProfile(row) {
  const r = { ...row };
  const hobbiesTags = safeJsonParse(r.hobbies_tags_json, []);
  const wishlist = safeJsonParse(r.wishlist_json, []);
  const hobbiesNote = r.hobbies_note || '';
  const dislikes = r.dislikes || '';
  const hasWishlist =
    wishlist.length > 0 || hobbiesTags.length > 0 || hobbiesNote.trim().length > 0;
  return {
    id: r.id,
    name: r.name,
    nickname: r.nickname || '',
    rsvpStatus: r.rsvp_status || 'pending',
    hobbiesTags,
    hobbiesNote,
    wishlist,
    dislikes,
    hasWishlist,
    active: Boolean(r.active),
    updatedAt: r.updated_at,
  };
}

/**
 * Định dạng hồ sơ đầy đủ cho chính thành viên đang đăng nhập (kèm email xác thực).
 * @param {Record<string, unknown>} row Bản ghi từ bảng guests
 * @returns {Record<string, unknown>} Hồ sơ cá nhân
 */
export function formatGuestSelfProfile(row) {
  return {
    ...formatGuestPublicProfile(row),
    email: String(row?.email || ''),
    googleEmail: String(row?.google_email || ''),
  };
}

/**
 * Đọc cấu hình Google OAuth hiệu lực (ưu tiên biến môi trường GOOGLE_CLIENT_ID, sau đó tới cấu hình lưu trong SQLite).
 * @param {DatabaseSync} db Kết nối SQLite
 * @returns {{ googleClientId: string, clientIdSource: 'env' | 'db' | 'none', allowGoogleSelfLink: boolean }}
 */
export function getGoogleAuthConfig(db) {
  const envClientId = String(process.env.GOOGLE_CLIENT_ID || '').trim();
  const row = db
    .prepare(
      'SELECT google_client_id, allow_google_self_link FROM event_settings WHERE id = 1'
    )
    .get();
  const dbClientId = String(row?.google_client_id || '').trim();
  const googleClientId = envClientId || dbClientId;
  const clientIdSource = envClientId ? 'env' : dbClientId ? 'db' : 'none';
  const allowGoogleSelfLink =
    row?.allow_google_self_link === undefined
      ? true
      : Boolean(row.allow_google_self_link);

  return {
    googleClientId,
    clientIdSource,
    allowGoogleSelfLink,
  };
}

export function formatCabinetDeclaration(row) {
  if (!row) return null;
  const r = { ...row };
  return {
    id: Number(r.id),
    guestId: Number(r.guest_id),
    guestName: r.guest_name !== undefined ? String(r.guest_name) : undefined,
    guestNickname: r.guest_nickname !== undefined ? String(r.guest_nickname || '') : undefined,
    activityType: String(r.activity_type || 'mini_gift'),
    note: String(r.note || ''),
    photoData: String(r.photo_data || ''),
    proofUrl: String(r.proof_url || ''),
    adminStatus: String(r.admin_status || 'pending'),
    specialCreative: Boolean(r.special_creative),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function getSharedHobbyOptions(db) {
  return db
    .prepare('SELECT label FROM hobby_options ORDER BY is_default DESC, id ASC')
    .all()
    .map((r) => String(r.label));
}

export function ensureSharedHobbyOptions(db, labels) {
  if (!Array.isArray(labels) || labels.length === 0) return;
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO hobby_options (label, normalized, is_default, created_at)
    VALUES (?, ?, 0, ?)
  `);
  for (const raw of labels) {
    const clean = String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!clean) continue;
    stmt.run(clean, normalizeGuestName(clean), now);
  }
}

export function createDb(dbPath = process.env.DB_PATH || DEFAULT_DB_PATH) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
  `);

  // Cleanly upgrade if an older v1 unencrypted schema exists on disk
  const assignCols = db.prepare('PRAGMA table_info(assignments)').all();
  if (assignCols.length > 0 && assignCols.some((c) => c.name === 'giver_id')) {
    db.exec('DROP TABLE IF EXISTS assignments; DROP TABLE IF EXISTS event_settings;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS event_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      welcome_message TEXT NOT NULL,
      event_date TEXT NOT NULL,
      event_date_label TEXT NOT NULL DEFAULT '',
      venue_name TEXT NOT NULL,
      venue_address TEXT NOT NULL,
      maps_url TEXT NOT NULL,
      dresscode_title TEXT NOT NULL,
      dresscode_desc TEXT NOT NULL,
      dresscode_swatches_json TEXT NOT NULL,
      budget_text TEXT NOT NULL,
      rules_json TEXT NOT NULL,
      milestones_json TEXT NOT NULL,
      google_client_id TEXT NOT NULL DEFAULT '',
      allow_google_self_link INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS guests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      google_email TEXT NOT NULL DEFAULT '',
      google_sub TEXT NOT NULL DEFAULT '',
      google_name TEXT NOT NULL DEFAULT '',
      employee_code TEXT NOT NULL DEFAULT '',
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

    CREATE TABLE IF NOT EXISTS hobby_options (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      label TEXT NOT NULL,
      normalized TEXT NOT NULL UNIQUE,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      giver_hmac TEXT NOT NULL UNIQUE,
      recipient_hmac TEXT NOT NULL UNIQUE,
      gift_code_hmac TEXT NOT NULL UNIQUE,
      payload_enc TEXT NOT NULL,
      gift_dropped_off INTEGER NOT NULL DEFAULT 0,
      dropped_off_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS secret_hints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      giver_hmac TEXT NOT NULL,
      recipient_id INTEGER NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
      alias TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cabinet_declarations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guest_id INTEGER NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
      activity_type TEXT NOT NULL DEFAULT 'mini_gift',
      note TEXT NOT NULL DEFAULT '',
      photo_data TEXT NOT NULL DEFAULT '',
      proof_url TEXT NOT NULL DEFAULT '',
      admin_status TEXT NOT NULL DEFAULT 'pending',
      special_creative INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  migrateGuestsAuthColumns(db);
  migrateGamificationSchema(db);
  seedIfEmpty(db);
  return db;
}

/**
 * Tự động nâng cấp bảng guests hiện có để bổ sung cột email và employee_code,
 * đồng thời điền email/mã nhân sự mặc định cho các khách đang có trên hệ thống mà không mất dữ liệu cũ.
 * @param {DatabaseSync} db Kết nối SQLite
 */
export function migrateGuestsAuthColumns(db) {
  const eventCols = db.prepare('PRAGMA table_info(event_settings)').all();
  const eventColNames = new Set(eventCols.map((c) => String(c.name)));
  if (eventCols.length > 0) {
    if (!eventColNames.has('google_client_id')) {
      db.exec(
        "ALTER TABLE event_settings ADD COLUMN google_client_id TEXT NOT NULL DEFAULT '';"
      );
    }
    if (!eventColNames.has('allow_google_self_link')) {
      db.exec(
        'ALTER TABLE event_settings ADD COLUMN allow_google_self_link INTEGER NOT NULL DEFAULT 1;'
      );
    }
  }

  const cols = db.prepare('PRAGMA table_info(guests)').all();
  const colNames = new Set(cols.map((c) => String(c.name)));

  if (!colNames.has('email')) {
    db.exec("ALTER TABLE guests ADD COLUMN email TEXT NOT NULL DEFAULT '';");
  }
  if (!colNames.has('google_email')) {
    db.exec("ALTER TABLE guests ADD COLUMN google_email TEXT NOT NULL DEFAULT '';");
  }
  if (!colNames.has('google_sub')) {
    db.exec("ALTER TABLE guests ADD COLUMN google_sub TEXT NOT NULL DEFAULT '';");
  }
  if (!colNames.has('google_name')) {
    db.exec("ALTER TABLE guests ADD COLUMN google_name TEXT NOT NULL DEFAULT '';");
  }
  if (!colNames.has('employee_code')) {
    db.exec("ALTER TABLE guests ADD COLUMN employee_code TEXT NOT NULL DEFAULT '';");
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_guests_email ON guests(email);');
  db.exec('CREATE INDEX IF NOT EXISTS idx_guests_google_email ON guests(google_email);');
  db.exec('CREATE INDEX IF NOT EXISTS idx_guests_google_sub ON guests(google_sub);');

  const existingGuests = db
    .prepare('SELECT id, name, email, employee_code FROM guests')
    .all();

  // Tự động gỡ các thành viên đã loại khỏi danh sách chính thức (vd: Nguyễn Hoài Nam)
  const removedEmailSet = new Set(REMOVED_DIRECTORY_EMAILS);
  const removedNameSet = new Set(REMOVED_DIRECTORY_NAMES);
  for (const row of existingGuests) {
    const rowEmail = normalizeNcbEmail(row.email);
    const rowNormName = normalizeDirectoryName(row.name);
    if (removedEmailSet.has(rowEmail) || removedNameSet.has(rowNormName)) {
      db.prepare('DELETE FROM secret_hints WHERE recipient_id = ?').run(Number(row.id));
      db.prepare('DELETE FROM cabinet_declarations WHERE guest_id = ?').run(Number(row.id));
      db.prepare('DELETE FROM guests WHERE id = ?').run(Number(row.id));
    }
  }

  const remainingGuests = db
    .prepare('SELECT id, name, email, employee_code FROM guests')
    .all();

  const usedEmails = new Set(
    remainingGuests
      .map((g) => normalizeNcbEmail(g.email))
      .filter(Boolean)
  );

  const updateStmt = db.prepare(
    'UPDATE guests SET email = ?, employee_code = ? WHERE id = ?'
  );

  for (const row of remainingGuests) {
    const currentEmail = normalizeNcbEmail(row.email);
    const currentCode = normalizeEmployeeCode(row.employee_code);
    if (currentEmail) continue;

    const matched = findDirectoryEntryByName(row.name);
    if (!matched || !matched.email) continue;
    if (usedEmails.has(matched.email)) continue;

    usedEmails.add(matched.email);
    updateStmt.run(
      matched.email,
      currentCode || matched.employeeCode,
      Number(row.id)
    );
  }
}

/**
 * Khôi phục toàn bộ cơ sở dữ liệu về trạng thái mặc định ban đầu (Factory Reset).
 * @param {DatabaseSync} db Kết nối SQLite
 */
export function factoryResetDatabase(db) {
  const prevRow = db
    .prepare(
      'SELECT google_client_id, allow_google_self_link FROM event_settings WHERE id = 1'
    )
    .get();
  const savedClientId = String(prevRow?.google_client_id || '');
  const savedAllowSelfLink =
    prevRow?.allow_google_self_link === undefined
      ? 1
      : Number(prevRow.allow_google_self_link)
        ? 1
        : 0;

  db.exec('BEGIN IMMEDIATE');
  try {
    clearGamificationTables(db);
    db.exec(`
      DELETE FROM cabinet_declarations;
      DELETE FROM secret_hints;
      DELETE FROM assignments;
      DELETE FROM guests;
      DELETE FROM hobby_options;
      DELETE FROM event_settings;
    `);
    seedIfEmpty(db);
    if (savedClientId || savedAllowSelfLink !== 1) {
      db.prepare(
        'UPDATE event_settings SET google_client_id = ?, allow_google_self_link = ? WHERE id = 1'
      ).run(savedClientId, savedAllowSelfLink);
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
}

export function seedIfEmpty(db) {
  const now = new Date().toISOString();

  const existingEvent = db.prepare('SELECT id FROM event_settings WHERE id = 1').get();
  if (!existingEvent) {
    db.prepare(`
      INSERT INTO event_settings (
        id, title, subtitle, welcome_message, event_date, event_date_label,
        venue_name, venue_address, maps_url,
        dresscode_title, dresscode_desc, dresscode_swatches_json,
        budget_text, rules_json, milestones_json, updated_at
      ) VALUES (
        1, ?, ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?
      )
    `).run(
      SAMPLE_EVENT.title,
      SAMPLE_EVENT.subtitle,
      SAMPLE_EVENT.welcomeMessage,
      SAMPLE_EVENT.eventDate,
      SAMPLE_EVENT.eventDateLabel,
      SAMPLE_EVENT.venueName,
      SAMPLE_EVENT.venueAddress,
      SAMPLE_EVENT.mapsUrl,
      SAMPLE_EVENT.dresscodeTitle,
      SAMPLE_EVENT.dresscodeDesc,
      JSON.stringify(SAMPLE_EVENT.dresscodeSwatches),
      SAMPLE_EVENT.budgetText,
      JSON.stringify(SAMPLE_EVENT.rules),
      JSON.stringify(SAMPLE_EVENT.milestones),
      now
    );
  }

  const hobbyCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM hobby_options').get();
  if (!hobbyCountRow || Number(hobbyCountRow.cnt) === 0) {
    const insertHobby = db.prepare(`
      INSERT OR IGNORE INTO hobby_options (label, normalized, is_default, created_at)
      VALUES (?, ?, 1, ?)
    `);
    for (const label of DEFAULT_HOBBY_OPTIONS) {
      insertHobby.run(label, normalizeGuestName(label), now);
    }
  }

  const guestCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM guests').get();
  const guestCount = guestCountRow ? Number(guestCountRow.cnt) : 0;

  if (guestCount === 0) {
    const insertGuest = db.prepare(`
      INSERT INTO guests (
        name, email, employee_code, nickname, pin_hash, rsvp_status,
        hobbies_tags_json, hobbies_note, wishlist_json, dislikes,
        active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, 1, ?, ?)
    `);

    for (const g of SAMPLE_GUESTS) {
      insertGuest.run(
        g.name,
        g.email,
        g.employeeCode,
        g.nickname,
        g.rsvpStatus,
        JSON.stringify(g.hobbiesTags),
        g.hobbiesNote,
        JSON.stringify(g.wishlist),
        g.dislikes,
        now,
        now
      );
      ensureSharedHobbyOptions(db, g.hobbiesTags);
    }
  }
}
