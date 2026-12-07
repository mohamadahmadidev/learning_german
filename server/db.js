import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import Database from 'better-sqlite3';

// Unambiguous alphabet: no 0/O, 1/I/l, so a code can be read out loud or copied by hand.
const ID_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const ID_LENGTH = 12;

export const USER_ID_PATTERN = /^[A-Za-z0-9]{10,12}$/;

let db;

export function openDatabase(dbPath) {
  fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id            TEXT PRIMARY KEY,
      lang          TEXT NOT NULL DEFAULT 'en',
      level         TEXT,
      created_at    TEXT NOT NULL,
      settings_json TEXT NOT NULL DEFAULT '{}'
    );

    CREATE TABLE IF NOT EXISTS progress (
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      level      TEXT NOT NULL,
      word_id    INTEGER NOT NULL,
      learned_at TEXT NOT NULL,
      PRIMARY KEY (user_id, level, word_id)
    );

    CREATE INDEX IF NOT EXISTS idx_progress_user_level ON progress (user_id, level);

    -- Furthest lesson a user has ever unlocked, per level. Unlock state is
    -- otherwise derived from the progress table, but unlocking has to be
    -- permanent: unticking a word must never take a lesson away again.
    CREATE TABLE IF NOT EXISTS level_unlocks (
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      level      TEXT NOT NULL,
      max_lesson INTEGER NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, level)
    );
  `);
  return db;
}

function generateId() {
  const bytes = crypto.randomBytes(ID_LENGTH);
  let out = '';
  for (let i = 0; i < ID_LENGTH; i += 1) {
    out += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
  }
  return out;
}

export function createUser({ lang = 'en', level = null, settings = {} } = {}) {
  const insert = db.prepare(
    'INSERT INTO users (id, lang, level, created_at, settings_json) VALUES (?, ?, ?, ?, ?)'
  );
  const createdAt = new Date().toISOString();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const id = generateId();
    try {
      insert.run(id, lang, level, createdAt, JSON.stringify(settings));
      return { id, lang, level, created_at: createdAt, settings };
    } catch (err) {
      if (err.code !== 'SQLITE_CONSTRAINT_PRIMARYKEY') throw err;
    }
  }
  throw new Error('Could not generate a unique user id');
}

export function getUser(id) {
  const row = db.prepare('SELECT id, lang, level, created_at, settings_json FROM users WHERE id = ?').get(id);
  if (!row) return null;
  let settings = {};
  try {
    settings = JSON.parse(row.settings_json) ?? {};
  } catch {
    settings = {};
  }
  return { id: row.id, lang: row.lang, level: row.level, created_at: row.created_at, settings };
}

export function updateUser(id, { lang, level, settings } = {}) {
  const current = getUser(id);
  if (!current) return null;
  const next = {
    lang: lang ?? current.lang,
    level: level === undefined ? current.level : level,
    settings: settings ? { ...current.settings, ...settings } : current.settings,
  };
  db.prepare('UPDATE users SET lang = ?, level = ?, settings_json = ? WHERE id = ?').run(
    next.lang,
    next.level,
    JSON.stringify(next.settings),
    id
  );
  return getUser(id);
}

/** @returns {Record<string, number[]>} learned word ids keyed by level id */
export function getProgress(userId) {
  const rows = db
    .prepare('SELECT level, word_id FROM progress WHERE user_id = ? ORDER BY level, word_id')
    .all(userId);
  const byLevel = {};
  for (const row of rows) {
    (byLevel[row.level] ??= []).push(row.word_id);
  }
  return byLevel;
}

export function markLearned(userId, level, wordId) {
  db.prepare(
    `INSERT INTO progress (user_id, level, word_id, learned_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (user_id, level, word_id) DO NOTHING`
  ).run(userId, level, wordId, new Date().toISOString());
}

export function unmarkLearned(userId, level, wordId) {
  db.prepare('DELETE FROM progress WHERE user_id = ? AND level = ? AND word_id = ?').run(
    userId,
    level,
    wordId
  );
}

/** @returns {Record<string, number>} furthest unlocked lesson keyed by level id */
export function getUnlockFloors(userId) {
  const rows = db.prepare('SELECT level, max_lesson FROM level_unlocks WHERE user_id = ?').all(userId);
  return Object.fromEntries(rows.map((row) => [row.level, row.max_lesson]));
}

/** Raises the stored high-water mark; it never goes down. */
export function raiseUnlockFloor(userId, level, lesson) {
  db.prepare(
    `INSERT INTO level_unlocks (user_id, level, max_lesson, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (user_id, level) DO UPDATE SET
       max_lesson = MAX(max_lesson, excluded.max_lesson),
       updated_at = excluded.updated_at`
  ).run(userId, level, lesson, new Date().toISOString());
}

export function closeDatabase() {
  db?.close();
}
