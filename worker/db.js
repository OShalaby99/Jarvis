// Cloudflare D1 (SQLite) storage. Tables are created automatically on first use.
import { HttpError, randomToken } from "./http.js";

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
     display_name TEXT, role TEXT NOT NULL, pass TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1,
     created INTEGER NOT NULL, last_login INTEGER)`,
  `CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created INTEGER NOT NULL,
     expires INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS login_attempts (ip TEXT NOT NULL, ts INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)`,
  `CREATE TABLE IF NOT EXISTS pageviews (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, day TEXT NOT NULL, path TEXT,
     ref_host TEXT, country TEXT, device TEXT, visitor TEXT, utm_source TEXT)`,
  `CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, day TEXT NOT NULL, name TEXT NOT NULL,
     path TEXT, visitor TEXT, detail TEXT)`,
  `CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, visitor_token TEXT NOT NULL, name TEXT, email TEXT,
     status TEXT NOT NULL DEFAULT 'open', created INTEGER NOT NULL, updated INTEGER NOT NULL, last_from TEXT,
     unread_staff INTEGER NOT NULL DEFAULT 0, unread_visitor INTEGER NOT NULL DEFAULT 0, page TEXT, country TEXT, ip TEXT)`,
  `CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY, chat_id TEXT NOT NULL, sender TEXT NOT NULL,
     staff_id INTEGER, staff_name TEXT, body TEXT NOT NULL, ts INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS leads (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, source TEXT NOT NULL, name TEXT,
     email TEXT, phone TEXT, detail TEXT, amount_egp INTEGER)`,
  `CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY, ref TEXT NOT NULL UNIQUE, ts INTEGER NOT NULL, name TEXT,
     email TEXT, phone TEXT, items TEXT, due_egp INTEGER, status TEXT NOT NULL DEFAULT 'pending', paymob_order TEXT,
     paymob_txn TEXT, paid_ts INTEGER, reminded_ts INTEGER, reminders INTEGER NOT NULL DEFAULT 0, note TEXT)`,
  `CREATE TABLE IF NOT EXISTS questions (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL,
     business TEXT, question TEXT NOT NULL, page TEXT, status TEXT NOT NULL DEFAULT 'new', answered_by TEXT,
     answered_ts INTEGER, ip TEXT)`,
  `CREATE INDEX IF NOT EXISTS q_ts ON questions(ts)`,
  `CREATE INDEX IF NOT EXISTS ord_ts ON orders(ts)`,
  `CREATE INDEX IF NOT EXISTS ord_pm ON orders(paymob_order)`,
  `CREATE INDEX IF NOT EXISTS pv_day ON pageviews(day)`,
  `CREATE INDEX IF NOT EXISTS ev_day ON events(day)`,
  `CREATE INDEX IF NOT EXISTS msg_chat ON messages(chat_id, id)`,
  `CREATE INDEX IF NOT EXISTS chat_upd ON chats(updated)`,
  `CREATE INDEX IF NOT EXISTS la_ip ON login_attempts(ip, ts)`,
];

// Columns added after the first release. Existing databases get them on first use; "duplicate column" errors are expected.
const UPGRADES = [
  "ALTER TABLE leads ADD COLUMN business TEXT",
  "ALTER TABLE orders ADD COLUMN business TEXT",
  "ALTER TABLE chats ADD COLUMN business TEXT",
];

let ready = null;

async function prepare(db) {
  await db.batch(SCHEMA.map((s) => db.prepare(s)));
  for (const sql of UPGRADES) {
    try { await db.prepare(sql).run(); } catch (e) { if (!/duplicate column/i.test(String(e && e.message))) throw e; }
  }
}

export async function getDB(env) {
  if (!env.DB) throw new HttpError(503, "The CRM database isn't connected yet.", "database_not_connected");
  if (!ready) ready = prepare(env.DB).catch((e) => { ready = null; throw e; });
  await ready;
  return env.DB;
}

export const all = async (db, sql, ...args) => (await db.prepare(sql).bind(...args).all()).results;
export const first = (db, sql, ...args) => db.prepare(sql).bind(...args).first();
export const run = (db, sql, ...args) => db.prepare(sql).bind(...args).run();

export async function setting(db, key, make) {
  const row = await first(db, "SELECT value FROM settings WHERE key=?", key);
  if (row) return row.value;
  const value = make();
  await run(db, "INSERT OR IGNORE INTO settings(key, value) VALUES(?,?)", key, value);
  return (await first(db, "SELECT value FROM settings WHERE key=?", key)).value;
}

export const analyticsSalt = (db) => setting(db, "analytics_salt", () => randomToken(24));
