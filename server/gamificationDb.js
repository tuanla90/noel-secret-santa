/**
 * Quản lý schema SQLite, cấu hình mặc định và auto-migration cho Chuỗi Sự Kiện & Hệ Kinh Tế Điểm/Xu.
 */

export const PHASE_KEYS = [
  'profile_quest',
  'blind_box',
  'auction',
  'drink_order',
  'secret_whisper',
  'fortune_match',
  'guess_santa',
  'leaderboard',
];

export const DEFAULT_DRINK_CONFIG = {
  shopName: 'Tiệm Trà & Cà Phê Giáng Sinh TT Data & AIML',
  menuItems: [
    'Trà Sữa Ô Long Nướng',
    'Trà Đào Cam Sả',
    'Matcha Latte Kem Sữa',
    'Cà Phê Muối',
    'Cà Phê Sữa Đá',
    'Bạc Xỉu Ấm',
    'Hồng Trà Macchiato',
    'Trà Hoa Quả Nhiệt Đới',
    'Nước Ép Cam Tươi',
  ],
};

export const DEFAULT_PHASES = [
  { key: 'profile_quest', status: 'open', config: {} },
  { key: 'blind_box', status: 'closed', config: {} },
  {
    key: 'auction',
    status: 'closed',
    config: { resolved: false, fallbackOpen: false },
  },
  { key: 'drink_order', status: 'closed', config: DEFAULT_DRINK_CONFIG },
  { key: 'secret_whisper', status: 'closed', config: {} },
  { key: 'fortune_match', status: 'closed', config: {} },
  { key: 'guess_santa', status: 'closed', config: { scored: false } },
  {
    key: 'leaderboard',
    status: 'open',
    config: { frozen: false, frozenTop10: [] },
  },
];

function safeParseJson(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(String(raw));
  } catch {
    return fallback;
  }
}

/**
 * Khởi tạo và nâng cấp các bảng phục vụ hệ thống tính điểm, túi mù, đấu giá và chuỗi sự kiện.
 * Đảm bảo an toàn tuyệt đối (không làm mất dữ liệu hiện có trên Railway Volume).
 * @param {import('node:sqlite').DatabaseSync} db Kết nối SQLite
 */
export function migrateGamificationSchema(db) {
  const guestCols = db.prepare('PRAGMA table_info(guests)').all();
  const guestColNames = new Set(guestCols.map((c) => String(c.name)));

  if (!guestColNames.has('xp_total')) {
    db.exec('ALTER TABLE guests ADD COLUMN xp_total INTEGER NOT NULL DEFAULT 0;');
  }
  if (!guestColNames.has('coins_balance')) {
    db.exec(
      'ALTER TABLE guests ADD COLUMN coins_balance INTEGER NOT NULL DEFAULT 0;'
    );
  }
  if (!guestColNames.has('profile_completed_rank')) {
    db.exec('ALTER TABLE guests ADD COLUMN profile_completed_rank INTEGER;');
  }
  if (!guestColNames.has('profile_completed_at')) {
    db.exec('ALTER TABLE guests ADD COLUMN profile_completed_at TEXT;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS event_phases (
      phase_key TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'closed',
      config_json TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS point_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guest_id INTEGER NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
      event_key TEXT NOT NULL,
      xp_delta INTEGER NOT NULL DEFAULT 0,
      coins_delta INTEGER NOT NULL DEFAULT 0,
      reason TEXT NOT NULL,
      dedupe_key TEXT UNIQUE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS blind_box_states (
      giver_id INTEGER PRIMARY KEY REFERENCES guests(id) ON DELETE CASCADE,
      purchased_tags_json TEXT NOT NULL DEFAULT '[]',
      preview_recipient_id INTEGER,
      seen_recipient_ids_json TEXT NOT NULL DEFAULT '[]',
      reroll_count INTEGER NOT NULL DEFAULT 0,
      locked_target_id INTEGER,
      locked_at TEXT,
      bid_coins INTEGER,
      bid_at TEXT,
      auction_outcome TEXT NOT NULL DEFAULT 'pending',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS drink_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      giver_id INTEGER NOT NULL UNIQUE REFERENCES guests(id) ON DELETE CASCADE,
      recipient_id INTEGER NOT NULL UNIQUE REFERENCES guests(id) ON DELETE CASCADE,
      drink_name TEXT NOT NULL,
      sugar_level TEXT NOT NULL DEFAULT '50% đường',
      ice_level TEXT NOT NULL DEFAULT 'Đá bình thường',
      topping_note TEXT NOT NULL DEFAULT '',
      cup_message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS secret_whispers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      giver_id INTEGER NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
      recipient_id INTEGER NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
      card_theme TEXT NOT NULL DEFAULT 'warm_pine',
      alias TEXT NOT NULL,
      message TEXT NOT NULL,
      reply_message TEXT NOT NULL DEFAULT '',
      replied_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS santa_detective (
      recipient_id INTEGER PRIMARY KEY REFERENCES guests(id) ON DELETE CASCADE,
      fortune_drawn INTEGER NOT NULL DEFAULT 0,
      unlocked_tags_json TEXT NOT NULL DEFAULT '[]',
      unlocked_dislikes INTEGER NOT NULL DEFAULT 0,
      suspect1_id INTEGER,
      suspect2_id INTEGER,
      guessed_at TEXT,
      scored_xp INTEGER,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_point_tx_guest ON point_transactions(guest_id);
    CREATE INDEX IF NOT EXISTS idx_blind_box_target ON blind_box_states(locked_target_id);
    CREATE INDEX IF NOT EXISTS idx_whispers_recipient ON secret_whispers(recipient_id);
    CREATE INDEX IF NOT EXISTS idx_whispers_giver ON secret_whispers(giver_id);
  `);

  // Auto-migration bổ sung cột mới an toàn cho dữ liệu đang chạy trên Railway Volume
  const drinkCols = new Set(
    db.prepare('PRAGMA table_info(drink_orders)').all().map((c) => String(c.name))
  );
  if (!drinkCols.has('is_vip')) {
    db.exec('ALTER TABLE drink_orders ADD COLUMN is_vip INTEGER NOT NULL DEFAULT 0;');
  }

  const whisperCols = new Set(
    db.prepare('PRAGMA table_info(secret_whispers)').all().map((c) => String(c.name))
  );
  if (!whisperCols.has('direction')) {
    db.exec(
      "ALTER TABLE secret_whispers ADD COLUMN direction TEXT NOT NULL DEFAULT 'santa_to_recipient';"
    );
  }
  if (!whisperCols.has('is_public')) {
    db.exec(
      'ALTER TABLE secret_whispers ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0;'
    );
  }

  const hintCols = new Set(
    db.prepare('PRAGMA table_info(secret_hints)').all().map((c) => String(c.name))
  );
  if (hintCols.size > 0 && !hintCols.has('target_label')) {
    db.exec(
      "ALTER TABLE secret_hints ADD COLUMN target_label TEXT NOT NULL DEFAULT '';"
    );
  }

  const detCols = new Set(
    db.prepare('PRAGMA table_info(santa_detective)').all().map((c) => String(c.name))
  );
  if (!detCols.has('eliminated_ids_json')) {
    db.exec(
      "ALTER TABLE santa_detective ADD COLUMN eliminated_ids_json TEXT NOT NULL DEFAULT '[]';"
    );
  }
  if (!detCols.has('radar_uses')) {
    db.exec(
      'ALTER TABLE santa_detective ADD COLUMN radar_uses INTEGER NOT NULL DEFAULT 0;'
    );
  }

  seedDefaultEventPhases(db);
}

/**
 * Điền cấu hình mặc định cho các chặng sự kiện nếu chưa tồn tại.
 * @param {import('node:sqlite').DatabaseSync} db Kết nối SQLite
 */
export function seedDefaultEventPhases(db) {
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO event_phases (phase_key, status, config_json, updated_at)
    VALUES (?, ?, ?, ?)
  `);
  for (const p of DEFAULT_PHASES) {
    stmt.run(p.key, p.status, JSON.stringify(p.config), now);
  }
}

/**
 * Đọc toàn bộ trạng thái và cấu hình của các chặng sự kiện thành object tiện tra cứu.
 * @param {import('node:sqlite').DatabaseSync} db Kết nối SQLite
 * @returns {Record<string, { key: string, status: 'open' | 'closed', config: Record<string, unknown>, updatedAt: string }>}
 */
export function getAllEventPhases(db) {
  const rows = db.prepare('SELECT * FROM event_phases').all();
  const map = {};
  for (const def of DEFAULT_PHASES) {
    map[def.key] = {
      key: def.key,
      status: def.status,
      config: { ...def.config },
      updatedAt: '',
    };
  }
  for (const row of rows) {
    const key = String(row.phase_key);
    const baseDef = DEFAULT_PHASES.find((d) => d.key === key);
    const parsedConfig = safeParseJson(row.config_json, {});
    map[key] = {
      key,
      status: row.status === 'open' ? 'open' : 'closed',
      config: { ...(baseDef ? baseDef.config : {}), ...parsedConfig },
      updatedAt: String(row.updated_at || ''),
    };
  }
  return map;
}

/**
 * Cập nhật trạng thái mở/đóng hoặc cấu hình JSON của một chặng sự kiện.
 * @param {import('node:sqlite').DatabaseSync} db Kết nối SQLite
 * @param {string} phaseKey Khóa định danh sự kiện
 * @param {{ status?: 'open' | 'closed', configPatch?: Record<string, unknown> }} patch Dữ liệu cập nhật
 */
export function updateEventPhase(db, phaseKey, patch = {}) {
  const currentMap = getAllEventPhases(db);
  const curr = currentMap[phaseKey];
  if (!curr) {
    throw new Error(`Chặng sự kiện "${phaseKey}" không hợp lệ.`);
  }
  const nextStatus =
    patch.status === 'open' || patch.status === 'closed'
      ? patch.status
      : curr.status;
  const nextConfig = patch.configPatch
    ? { ...curr.config, ...patch.configPatch }
    : curr.config;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO event_phases (phase_key, status, config_json, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(phase_key) DO UPDATE SET
      status = excluded.status,
      config_json = excluded.config_json,
      updated_at = excluded.updated_at
  `).run(phaseKey, nextStatus, JSON.stringify(nextConfig), now);

  return getAllEventPhases(db)[phaseKey];
}

/**
 * Xóa toàn bộ dữ liệu các bảng gamification khi thực hiện Factory Reset hoặc Reset toàn bộ lượt chọn.
 * @param {import('node:sqlite').DatabaseSync} db Kết nối SQLite
 * @param {{ keepPointsAndPhases?: boolean }} options Tùy chọn giữ điểm khi chỉ reset lượt chọn
 */
export function clearGamificationTables(db, options = {}) {
  db.exec(`
    DELETE FROM blind_box_states;
    DELETE FROM drink_orders;
    DELETE FROM secret_whispers;
    DELETE FROM santa_detective;
  `);

  if (!options.keepPointsAndPhases) {
    db.exec(`
      DELETE FROM point_transactions;
      DELETE FROM event_phases;
    `);
    seedDefaultEventPhases(db);
  } else {
    updateEventPhase(db, 'auction', {
      status: 'closed',
      configPatch: { resolved: false, fallbackOpen: false },
    });
    updateEventPhase(db, 'guess_santa', {
      configPatch: { scored: false },
    });
  }
}
