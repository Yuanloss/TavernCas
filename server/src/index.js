import Fastify from 'fastify';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const PORT = Number(process.env.PORT || 8787);
const DATA_DIR = process.env.DATA_DIR || '/opt/taverncas/data';
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'app.db'));
db.exec('PRAGMA journal_mode = WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS meta (
  k TEXT PRIMARY KEY, v TEXT
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  username TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS card_ratings (
  user_id INTEGER NOT NULL, card_id INTEGER NOT NULL, version TEXT NOT NULL,
  score INTEGER NOT NULL CHECK(score BETWEEN 1 AND 5),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(user_id, card_id, version)
);
CREATE TABLE IF NOT EXISTS card_comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL, card_id INTEGER NOT NULL, version TEXT NOT NULL,
  parent_id INTEGER, content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'published',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER, contact TEXT, category TEXT NOT NULL DEFAULT 'other',
  content TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new',
  admin_note TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS admin_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id INTEGER, action TEXT NOT NULL, target TEXT, detail TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS releases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL, version TEXT NOT NULL, url TEXT, size_bytes INTEGER, sha256 TEXT,
  min_data_version TEXT, note TEXT, channel TEXT NOT NULL DEFAULT 'stable',
  released_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

const app = Fastify({ logger: true });

app.get('/api/health', async () => ({
  ok: true,
  service: 'taverncas-api',
  version: '0.0.1',
  time: new Date().toISOString(),
}));

app.get('/api/meta', async () => {
  const row = db.prepare("SELECT v FROM meta WHERE k='data_version'").get();
  return {
    ok: true,
    appVersion: '0.0.1',
    dataVersion: row ? row.v : null,
  };
});

app.listen({ host: '127.0.0.1', port: PORT }).then(() => {
  app.log.info(`taverncas-api listening on 127.0.0.1:${PORT}`);
});
