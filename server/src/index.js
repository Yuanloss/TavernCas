import Fastify from 'fastify';
import fs from 'node:fs';
import path from 'node:path';
import { openDb } from './db.js';
import {
  authUser,
  hashPassword,
  issueTokens,
  publicUser,
  revokeRefresh,
  rotateRefresh,
  verifyPassword,
} from './auth.js';

const PORT = Number(process.env.PORT || 8787);
const DATA_DIR = process.env.DATA_DIR || '/opt/taverncas/data';
const DEFAULT_VERSION = process.env.DEFAULT_VERSION || 's15';
const db = openDb(DATA_DIR);
const RELEASE_DIR = process.env.RELEASE_DIR || '/opt/taverncas/releases';
const DATA_FILES_DIR = process.env.DATA_FILES_DIR || '/opt/taverncas/data-files';

const app = Fastify({ logger: true, bodyLimit: 1024 * 1024 });

// ---------- 通用工具 ----------
const ok = (reply, data = {}) => reply.send({ ok: true, ...data });
const fail = (reply, status, code, message) => reply.code(status).send({ ok: false, error: { code, message } });

function requireAuth(req, reply) {
  const user = authUser(db, req);
  if (!user) {
    fail(reply, 401, 'unauthorized', '请先登录');
    return null;
  }
  return user;
}
function requireAdmin(req, reply) {
  const user = requireAuth(req, reply);
  if (!user) return null;
  if (user.role !== 'admin' && user.role !== 'super_admin') {
    fail(reply, 403, 'forbidden', '需要管理员权限');
    return null;
  }
  return user;
}
function requireSuper(req, reply) {
  const user = requireAuth(req, reply);
  if (!user) return null;
  if (user.role !== 'super_admin') {
    fail(reply, 403, 'forbidden', '需要超级管理员权限');
    return null;
  }
  return user;
}
function logAdmin(adminId, action, target, detail) {
  db.prepare('INSERT INTO admin_logs (admin_id, action, target, detail) VALUES (?,?,?,?)').run(
    adminId,
    action,
    target || null,
    detail || null
  );
}
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || ''));
const clean = (s, n) => String(s == null ? '' : s).trim().slice(0, n);
// SQLite datetime('now') 是 UTC 且不带时区，API 统一输出带 Z 的 ISO 时间，
// 避免客户端把它当成本地时间显示。
const isoUtc = (v) => {
  if (!v) return v;
  const s = String(v);
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) return s;
  return s.replace(' ', 'T') + 'Z';
};

// ---------- 更新/发布 ----------
const MIME = {
  '.json': 'application/json; charset=utf-8',
  '.zip': 'application/zip',
  '.exe': 'application/octet-stream',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};
function readRelease() {
  try {
    return JSON.parse(fs.readFileSync(path.join(RELEASE_DIR, 'release.json'), 'utf8'));
  } catch {
    return null;
  }
}
function verParts(v) {
  return String(v || '0').split(/[.-]/).map((x) => Number(x) || 0);
}
function verGt(a, b) {
  const x = verParts(a);
  const y = verParts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  return false;
}
function safeFile(base, rel) {
  const root = path.resolve(base);
  const full = path.resolve(base, rel);
  if (full !== root && !full.startsWith(root + path.sep)) return null;
  return full;
}
function sendFile(reply, file) {
  if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    return fail(reply, 404, 'not_found', '文件不存在');
  }
  const ext = path.extname(file).toLowerCase();
  reply.header('Content-Type', MIME[ext] || 'application/octet-stream');
  reply.header('Content-Length', fs.statSync(file).size);
  reply.header('Cache-Control', 'public, max-age=300');
  return reply.send(fs.createReadStream(file));
}

// 登录限流（内存）
const loginHits = new Map();
function loginLimited(ip) {
  const now = Date.now();
  const rec = loginHits.get(ip) || { n: 0, reset: now + 600000 };
  if (now > rec.reset) {
    rec.n = 0;
    rec.reset = now + 600000;
  }
  rec.n += 1;
  loginHits.set(ip, rec);
  return rec.n > 15;
}

// CORS（桌面端无需，Web/开发调试需要）
app.addHook('onSend', async (req, reply, payload) => {
  reply.header('Access-Control-Allow-Origin', '*');
  reply.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  reply.header('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  return payload;
});
app.options('/*', async (req, reply) => reply.code(204).send());

// ---------- 基础 ----------
app.get('/api/health', async () => ({
  ok: true,
  service: 'taverncas-api',
  version: '0.1.0',
  time: new Date().toISOString(),
}));

app.get('/api/meta', async () => {
  const row = db.prepare("SELECT v FROM meta WHERE k='data_version'").get();
  return { ok: true, appVersion: '0.1.0', dataVersion: row ? row.v : null };
});

// ---------- 认证 ----------
app.post('/api/auth/register', async (req, reply) => {
  const body = req.body || {};
  const email = clean(body.email, 120).toLowerCase();
  const username = clean(body.username, 24);
  const password = String(body.password || '');
  if (!isEmail(email)) return fail(reply, 400, 'invalid_email', '邮箱格式不正确');
  if (username.length < 2) return fail(reply, 400, 'invalid_username', '用户名至少 2 个字符');
  if (password.length < 8) return fail(reply, 400, 'weak_password', '密码至少 8 位');
  if (db.prepare('SELECT id FROM users WHERE email=?').get(email)) {
    return fail(reply, 409, 'email_exists', '该邮箱已注册');
  }
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const info = db
    .prepare(
      "INSERT INTO users (email, password_hash, username, role, status, created_at, updated_at) VALUES (?,?,?, 'user','active',?,?)"
    )
    .run(email, hashPassword(password), username, now, now);
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(info.lastInsertRowid);
  const tokens = issueTokens(db, user);
  return ok(reply, { user: publicUser(user), ...tokens });
});

app.post('/api/auth/login', async (req, reply) => {
  const ip = req.ip || 'unknown';
  if (loginLimited(ip)) return fail(reply, 429, 'rate_limited', '尝试过于频繁，请稍后再试');
  const body = req.body || {};
  const email = clean(body.email, 120).toLowerCase();
  const password = String(body.password || '');
  const user = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  if (!user || user.status !== 'active' || !verifyPassword(password, user.password_hash)) {
    return fail(reply, 401, 'login_failed', '邮箱或密码错误');
  }
  const tokens = issueTokens(db, user);
  return ok(reply, { user: publicUser(user), ...tokens });
});

app.post('/api/auth/refresh', async (req, reply) => {
  const result = rotateRefresh(db, (req.body || {}).refreshToken);
  if (!result) return fail(reply, 401, 'invalid_refresh', '登录已过期，请重新登录');
  return ok(reply, { user: publicUser(result.user), ...result.tokens });
});

app.post('/api/auth/logout', async (req, reply) => {
  revokeRefresh(db, (req.body || {}).refreshToken);
  return ok(reply, {});
});

app.get('/api/auth/me', async (req, reply) => {
  const user = requireAuth(req, reply);
  if (!user) return;
  return ok(reply, { user: publicUser(user) });
});

app.post('/api/auth/password', async (req, reply) => {
  const user = requireAuth(req, reply);
  if (!user) return;
  const { oldPassword, newPassword } = req.body || {};
  if (!verifyPassword(String(oldPassword || ''), user.password_hash)) {
    return fail(reply, 400, 'wrong_password', '原密码错误');
  }
  if (String(newPassword || '').length < 8) return fail(reply, 400, 'weak_password', '新密码至少 8 位');
  db.prepare('UPDATE users SET password_hash=?, updated_at=datetime(\'now\') WHERE id=?').run(
    hashPassword(String(newPassword)),
    user.id
  );
  db.prepare('UPDATE refresh_tokens SET revoked=1 WHERE user_id=?').run(user.id);
  const tokens = issueTokens(db, user);
  return ok(reply, { ...tokens });
});

// ---------- 更新 ----------
app.get('/api/update/check', async (req, reply) => {
  const release = readRelease();
  if (!release) return fail(reply, 503, 'no_release', '服务器还没有发布版本');
  const currentApp = clean(req.query.app, 32);
  const currentData = Number(req.query.data) || 0;
  const latestApp = release.app?.version || '';
  const latestData = Number(release.data?.version) || 0;
  return ok(reply, {
    current: { app: currentApp, data: currentData },
    latest: { app: latestApp, data: latestData },
    appUpdate: !currentApp || verGt(latestApp, currentApp),
    dataUpdate: currentData === 0 || latestData !== currentData,
    release,
  });
});

app.get('/api/update/release', async (req, reply) => {
  const release = readRelease();
  if (!release) return fail(reply, 404, 'not_found', '服务器还没有发布版本');
  return ok(reply, { release });
});

app.get('/api/update/manifest', async (req, reply) => {
  return sendFile(reply, path.join(DATA_FILES_DIR, 'manifest.json'));
});

app.get('/releases/*', async (req, reply) => {
  const rel = req.params['*'] || '';
  return sendFile(reply, safeFile(RELEASE_DIR, rel));
});

app.get('/data-files/*', async (req, reply) => {
  const rel = req.params['*'] || '';
  return sendFile(reply, safeFile(DATA_FILES_DIR, rel));
});

// ---------- 评分 ----------
app.get('/api/cards/:cardId/rating', async (req, reply) => {
  const cardId = Number(req.params.cardId);
  if (!Number.isInteger(cardId) || cardId <= 0) return fail(reply, 400, 'invalid_card', '卡牌 ID 不正确');
  const version = clean(req.query.version, 32) || DEFAULT_VERSION;
  const agg = db
    .prepare('SELECT COUNT(*) count, AVG(score) avg FROM card_ratings WHERE card_id=? AND version=?')
    .get(cardId, version);
  const dist = db
    .prepare('SELECT score, COUNT(*) count FROM card_ratings WHERE card_id=? AND version=? GROUP BY score')
    .all(cardId, version);
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const row of dist) distribution[row.score] = row.count;
  const result = {
    cardId,
    version,
    count: agg.count || 0,
    avg: agg.avg ? Math.round(agg.avg * 100) / 100 : 0,
    distribution,
  };
  const user = authUser(db, req);
  if (user) {
    const mine = db
      .prepare('SELECT score, body, updated_at FROM card_ratings WHERE user_id=? AND card_id=? AND version=?')
      .get(user.id, cardId, version);
    result.mine = mine ? { score: mine.score, body: mine.body || '', updatedAt: isoUtc(mine.updated_at) } : null;
  }
  return ok(reply, { rating: result });
});

app.put('/api/cards/:cardId/rating', async (req, reply) => {
  const user = requireAuth(req, reply);
  if (!user) return;
  const cardId = Number(req.params.cardId);
  const score = Number((req.body || {}).score);
  const version = clean((req.body || {}).version, 32) || DEFAULT_VERSION;
  const body = clean((req.body || {}).body, 1000);
  if (!Number.isInteger(cardId) || cardId <= 0) return fail(reply, 400, 'invalid_card', '卡牌 ID 不正确');
  if (!Number.isInteger(score) || score < 1 || score > 5) return fail(reply, 400, 'invalid_score', '评分需为 1-5');
  db.prepare(
    `INSERT INTO card_ratings (user_id, card_id, version, score, body) VALUES (?,?,?,?,?)
     ON CONFLICT(user_id, card_id, version) DO UPDATE SET
       score=excluded.score, body=excluded.body, updated_at=datetime('now')`
  ).run(user.id, cardId, version, score, body || null);
  const agg = db
    .prepare('SELECT COUNT(*) count, AVG(score) avg FROM card_ratings WHERE card_id=? AND version=?')
    .get(cardId, version);
  return ok(reply, { mine: { score, body }, count: agg.count, avg: Math.round((agg.avg || 0) * 100) / 100 });
});

app.get('/api/cards/:cardId/ratings', async (req, reply) => {
  const cardId = Number(req.params.cardId);
  if (!Number.isInteger(cardId) || cardId <= 0) return fail(reply, 400, 'invalid_card', '卡牌 ID 不正确');
  const version = clean(req.query.version, 32) || DEFAULT_VERSION;
  const sort = req.query.sort === 'hot' ? 'hot' : 'new';
  const user = authUser(db, req);
  const viewer = user ? user.id : 0;
  const order = sort === 'hot'
    ? 'likes DESC, r.updated_at DESC'
    : 'r.updated_at DESC';
  const items = db
    .prepare(
      `SELECT r.user_id, r.card_id, r.version, r.score, r.body, r.updated_at,
              u.username, u.role,
              (SELECT COUNT(*) FROM rating_likes l
                WHERE l.rater_id=r.user_id AND l.card_id=r.card_id AND l.version=r.version) AS likes,
              EXISTS(SELECT 1 FROM rating_likes l
                WHERE l.rater_id=r.user_id AND l.card_id=r.card_id AND l.version=r.version
                  AND l.liker_id=?) AS liked
       FROM card_ratings r JOIN users u ON u.id=r.user_id
       WHERE r.card_id=? AND r.version=?
       ORDER BY ${order}
       LIMIT 100`
    )
    .all(viewer, cardId, version);
  const agg = db
    .prepare('SELECT COUNT(*) count, AVG(score) avg FROM card_ratings WHERE card_id=? AND version=?')
    .get(cardId, version);
  const rows = db
    .prepare('SELECT score, COUNT(*) count FROM card_ratings WHERE card_id=? AND version=? GROUP BY score')
    .all(cardId, version);
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const row of rows) distribution[row.score] = row.count;
  return ok(reply, {
    rating: {
      cardId,
      version,
      count: agg.count || 0,
      avg: agg.avg ? Math.round(agg.avg * 100) / 100 : 0,
      distribution,
    },
    items: items.map((r) => ({
      userId: r.user_id,
      username: r.username,
      role: r.role,
      score: r.score,
      body: r.body || '',
      updatedAt: isoUtc(r.updated_at),
      likes: r.likes || 0,
      liked: !!r.liked,
    })),
  });
});

app.post('/api/cards/:cardId/rating/like', async (req, reply) => {
  const user = requireAuth(req, reply);
  if (!user) return;
  const cardId = Number(req.params.cardId);
  const version = clean((req.body || {}).version, 32) || DEFAULT_VERSION;
  const target = Number((req.body || {}).targetUserId);
  if (!Number.isInteger(target) || target <= 0) return fail(reply, 400, 'invalid_target', '目标用户不正确');
  if (target === user.id) return fail(reply, 400, 'self_like', '不能给自己的评分点赞');
  const row = db.prepare('SELECT 1 FROM card_ratings WHERE user_id=? AND card_id=? AND version=?').get(target, cardId, version);
  if (!row) return fail(reply, 404, 'not_found', '评分不存在');
  const exists = db
    .prepare('SELECT 1 FROM rating_likes WHERE rater_id=? AND card_id=? AND version=? AND liker_id=?')
    .get(target, cardId, version, user.id);
  if (exists) {
    db.prepare('DELETE FROM rating_likes WHERE rater_id=? AND card_id=? AND version=? AND liker_id=?').run(
      target,
      cardId,
      version,
      user.id
    );
  } else {
    db.prepare('INSERT INTO rating_likes (rater_id, card_id, version, liker_id) VALUES (?,?,?,?)').run(
      target,
      cardId,
      version,
      user.id
    );
  }
  const likes = db
    .prepare('SELECT COUNT(*) n FROM rating_likes WHERE rater_id=? AND card_id=? AND version=?')
    .get(target, cardId, version).n;
  return ok(reply, { liked: !exists, likes });
});

app.delete('/api/cards/:cardId/rating', async (req, reply) => {
  const user = requireAuth(req, reply);
  if (!user) return;
  const cardId = Number(req.params.cardId);
  const version = clean(req.query.version, 32) || DEFAULT_VERSION;
  db.prepare('DELETE FROM card_ratings WHERE user_id=? AND card_id=? AND version=?').run(user.id, cardId, version);
  return ok(reply, {});
});

// ---------- 留言 ----------
const commentRow = (r) => ({
  id: r.id,
  cardId: r.card_id,
  version: r.version,
  parentId: r.parent_id,
  content: r.content,
  status: r.status,
  createdAt: isoUtc(r.created_at),
  likes: r.likes || 0,
  liked: !!r.liked,
  user: { id: r.user_id, username: r.username, role: r.role },
});

app.get('/api/cards/:cardId/comments', async (req, reply) => {
  const cardId = Number(req.params.cardId);
  if (!Number.isInteger(cardId) || cardId <= 0) return fail(reply, 400, 'invalid_card', '卡牌 ID 不正确');
  const version = clean(req.query.version, 32) || DEFAULT_VERSION;
  const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 100);
  const cursor = Number(req.query.cursor) || 0;
  const viewer = authUser(db, req)?.id || 0;
  const rows = db
    .prepare(
      `SELECT c.*, u.username, u.role,
              (SELECT COUNT(*) FROM comment_likes l WHERE l.comment_id=c.id) AS likes,
              EXISTS(SELECT 1 FROM comment_likes l WHERE l.comment_id=c.id AND l.user_id=?) AS liked
       FROM card_comments c JOIN users u ON u.id=c.user_id
       WHERE c.card_id=? AND c.version=? AND c.status='published' AND c.id < ?
       ORDER BY c.id DESC LIMIT ?`
    )
    .all(viewer, cardId, version, cursor || 999999999, limit + 1);
  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit).map(commentRow);
  return ok(reply, { items, nextCursor: hasMore ? items[items.length - 1].id : null });
});

app.post('/api/cards/:cardId/comments', async (req, reply) => {
  const user = requireAuth(req, reply);
  if (!user) return;
  const cardId = Number(req.params.cardId);
  const version = clean((req.body || {}).version, 32) || DEFAULT_VERSION;
  const content = clean((req.body || {}).content, 2000);
  const parentId = (req.body || {}).parentId ? Number((req.body || {}).parentId) : null;
  if (!Number.isInteger(cardId) || cardId <= 0) return fail(reply, 400, 'invalid_card', '卡牌 ID 不正确');
  if (!content) return fail(reply, 400, 'empty_content', '留言内容不能为空');
  if (parentId) {
    const parent = db.prepare('SELECT id, card_id FROM card_comments WHERE id=? AND status!=?').get(parentId, 'deleted');
    if (!parent || parent.card_id !== cardId) return fail(reply, 400, 'invalid_parent', '回复的留言不存在');
  }
  const info = db
    .prepare('INSERT INTO card_comments (user_id, card_id, version, parent_id, content) VALUES (?,?,?,?,?)')
    .run(user.id, cardId, version, parentId, content);
  const row = db
    .prepare('SELECT c.*, u.username, u.role FROM card_comments c JOIN users u ON u.id=c.user_id WHERE c.id=?')
    .get(info.lastInsertRowid);
  return ok(reply, { comment: commentRow(row) });
});

app.post('/api/comments/:id/like', async (req, reply) => {
  const user = requireAuth(req, reply);
  if (!user) return;
  const id = Number(req.params.id);
  const row = db.prepare("SELECT * FROM card_comments WHERE id=? AND status='published'").get(id);
  if (!row) return fail(reply, 404, 'not_found', '留言不存在');
  const exists = db.prepare('SELECT 1 FROM comment_likes WHERE comment_id=? AND user_id=?').get(id, user.id);
  if (exists) db.prepare('DELETE FROM comment_likes WHERE comment_id=? AND user_id=?').run(id, user.id);
  else db.prepare('INSERT INTO comment_likes (comment_id, user_id) VALUES (?,?)').run(id, user.id);
  const likes = db.prepare('SELECT COUNT(*) n FROM comment_likes WHERE comment_id=?').get(id).n;
  return ok(reply, { liked: !exists, likes });
});

app.delete('/api/comments/:id', async (req, reply) => {
  const user = requireAuth(req, reply);
  if (!user) return;
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM card_comments WHERE id=?').get(id);
  if (!row) return fail(reply, 404, 'not_found', '留言不存在');
  const isAdmin = user.role === 'admin' || user.role === 'super_admin';
  if (row.user_id !== user.id && !isAdmin) return fail(reply, 403, 'forbidden', '只能删除自己的留言');
  db.prepare("UPDATE card_comments SET status='deleted', updated_at=datetime('now') WHERE id=?").run(id);
  db.prepare('DELETE FROM comment_likes WHERE comment_id=?').run(id);
  if (row.user_id !== user.id) logAdmin(user.id, 'delete_comment', `comment:${id}`, null);
  return ok(reply, {});
});

// ---------- 反馈 ----------
app.post('/api/feedback', async (req, reply) => {
  const user = authUser(db, req);
  const body = req.body || {};
  const content = clean(body.content, 4000);
  const contact = clean(body.contact, 120);
  const category = ['data', 'art', 'feature', 'other'].includes(body.category) ? body.category : 'other';
  if (!content) return fail(reply, 400, 'empty_content', '反馈内容不能为空');
  db.prepare('INSERT INTO feedback (user_id, contact, category, content) VALUES (?,?,?,?)').run(
    user ? user.id : null,
    contact || null,
    category,
    content
  );
  return ok(reply, {});
});

// ---------- 交流广场 ----------
const FORUM_CATEGORIES = ['guide', 'deck', 'question', 'chat'];
const forumPostRow = (r) => ({
  id: r.id,
  category: r.category,
  title: r.title,
  content: r.content,
  views: r.views || 0,
  likes: r.likes || 0,
  liked: !!r.liked,
  comments: r.comments || 0,
  createdAt: isoUtc(r.created_at),
  updatedAt: isoUtc(r.updated_at),
  user: { id: r.user_id, username: r.username, role: r.role },
});

const forumCommentRow = (r) => ({
  id: r.id,
  postId: r.post_id,
  parentId: r.parent_id,
  content: r.content,
  createdAt: isoUtc(r.created_at),
  likes: r.likes || 0,
  liked: !!r.liked,
  user: { id: r.user_id, username: r.username, role: r.role },
});

app.get('/api/forum/posts', async (req, reply) => {
  const category = FORUM_CATEGORIES.includes(req.query.category) ? req.query.category : '';
  const sort = req.query.sort === 'hot' ? 'hot' : 'new';
  const q = clean(req.query.q, 80);
  const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 100);
  const offset = Math.max(Number(req.query.offset) || 0, 0);
  const viewer = authUser(db, req)?.id || 0;
  const where = ["p.status='published'"];
  const params = [viewer];
  if (category) {
    where.push('p.category=?');
    params.push(category);
  }
  if (q) {
    where.push('(p.title LIKE ? OR p.content LIKE ?)');
    params.push(`%${q}%`, `%${q}%`);
  }
  const order = sort === 'hot'
    ? '(likes * 3 + comments) DESC, p.id DESC'
    : 'p.id DESC';
  const rows = db
    .prepare(
      `SELECT p.*, u.username, u.role,
              (SELECT COUNT(*) FROM forum_post_likes l WHERE l.post_id=p.id) AS likes,
              (SELECT COUNT(*) FROM forum_comments c WHERE c.post_id=p.id AND c.status='published') AS comments,
              EXISTS(SELECT 1 FROM forum_post_likes l WHERE l.post_id=p.id AND l.user_id=?) AS liked
       FROM forum_posts p JOIN users u ON u.id=p.user_id
       WHERE ${where.join(' AND ')}
       ORDER BY ${order}
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);
  return ok(reply, { items: rows.map(forumPostRow) });
});

app.post('/api/forum/posts', async (req, reply) => {
  const user = requireAuth(req, reply);
  if (!user) return;
  const body = req.body || {};
  const title = clean(body.title, 80);
  const content = clean(body.content, 5000);
  const category = FORUM_CATEGORIES.includes(body.category) ? body.category : 'chat';
  if (title.length < 4) return fail(reply, 400, 'invalid_title', '标题至少 4 个字');
  if (!content) return fail(reply, 400, 'empty_content', '内容不能为空');
  const info = db
    .prepare('INSERT INTO forum_posts (user_id, category, title, content) VALUES (?,?,?,?)')
    .run(user.id, category, title, content);
  const row = db
    .prepare(
      `SELECT p.*, u.username, u.role, 0 AS likes, 0 AS comments, 0 AS liked
       FROM forum_posts p JOIN users u ON u.id=p.user_id WHERE p.id=?`
    )
    .get(info.lastInsertRowid);
  return ok(reply, { post: forumPostRow(row) });
});

app.get('/api/forum/posts/:id', async (req, reply) => {
  const id = Number(req.params.id);
  const viewer = authUser(db, req)?.id || 0;
  const row = db
    .prepare(
      `SELECT p.*, u.username, u.role,
              (SELECT COUNT(*) FROM forum_post_likes l WHERE l.post_id=p.id) AS likes,
              (SELECT COUNT(*) FROM forum_comments c WHERE c.post_id=p.id AND c.status='published') AS comments,
              EXISTS(SELECT 1 FROM forum_post_likes l WHERE l.post_id=p.id AND l.user_id=?) AS liked
       FROM forum_posts p JOIN users u ON u.id=p.user_id
       WHERE p.id=? AND p.status='published'`
    )
    .get(viewer, id);
  if (!row) return fail(reply, 404, 'not_found', '帖子不存在');
  db.prepare('UPDATE forum_posts SET views=views+1 WHERE id=?').run(id);
  const comments = db
    .prepare(
      `SELECT c.*, u.username, u.role,
              (SELECT COUNT(*) FROM forum_comment_likes l WHERE l.comment_id=c.id) AS likes,
              EXISTS(SELECT 1 FROM forum_comment_likes l WHERE l.comment_id=c.id AND l.user_id=?) AS liked
       FROM forum_comments c JOIN users u ON u.id=c.user_id
       WHERE c.post_id=? AND c.status='published'
       ORDER BY c.id ASC LIMIT 300`
    )
    .all(viewer, id);
  return ok(reply, {
    post: { ...forumPostRow(row), views: (row.views || 0) + 1 },
    comments: comments.map(forumCommentRow),
  });
});

app.post('/api/forum/posts/:id/comments', async (req, reply) => {
  const user = requireAuth(req, reply);
  if (!user) return;
  const postId = Number(req.params.id);
  const content = clean((req.body || {}).content, 2000);
  const parentId = (req.body || {}).parentId ? Number((req.body || {}).parentId) : null;
  if (!content) return fail(reply, 400, 'empty_content', '评论内容不能为空');
  const post = db.prepare("SELECT id FROM forum_posts WHERE id=? AND status='published'").get(postId);
  if (!post) return fail(reply, 404, 'not_found', '帖子不存在');
  if (parentId) {
    const parent = db.prepare('SELECT id, post_id FROM forum_comments WHERE id=?').get(parentId);
    if (!parent || parent.post_id !== postId) return fail(reply, 400, 'invalid_parent', '回复的评论不存在');
  }
  const info = db
    .prepare('INSERT INTO forum_comments (post_id, user_id, parent_id, content) VALUES (?,?,?,?)')
    .run(postId, user.id, parentId, content);
  const row = db
    .prepare(
      `SELECT c.*, u.username, u.role, 0 AS likes, 0 AS liked
       FROM forum_comments c JOIN users u ON u.id=c.user_id WHERE c.id=?`
    )
    .get(info.lastInsertRowid);
  return ok(reply, { comment: forumCommentRow(row) });
});

app.post('/api/forum/posts/:id/like', async (req, reply) => {
  const user = requireAuth(req, reply);
  if (!user) return;
  const id = Number(req.params.id);
  const post = db.prepare("SELECT id FROM forum_posts WHERE id=? AND status='published'").get(id);
  if (!post) return fail(reply, 404, 'not_found', '帖子不存在');
  const exists = db.prepare('SELECT 1 FROM forum_post_likes WHERE post_id=? AND user_id=?').get(id, user.id);
  if (exists) db.prepare('DELETE FROM forum_post_likes WHERE post_id=? AND user_id=?').run(id, user.id);
  else db.prepare('INSERT INTO forum_post_likes (post_id, user_id) VALUES (?,?)').run(id, user.id);
  const likes = db.prepare('SELECT COUNT(*) n FROM forum_post_likes WHERE post_id=?').get(id).n;
  return ok(reply, { liked: !exists, likes });
});

app.post('/api/forum/comments/:id/like', async (req, reply) => {
  const user = requireAuth(req, reply);
  if (!user) return;
  const id = Number(req.params.id);
  const row = db.prepare("SELECT id FROM forum_comments WHERE id=? AND status='published'").get(id);
  if (!row) return fail(reply, 404, 'not_found', '评论不存在');
  const exists = db.prepare('SELECT 1 FROM forum_comment_likes WHERE comment_id=? AND user_id=?').get(id, user.id);
  if (exists) db.prepare('DELETE FROM forum_comment_likes WHERE comment_id=? AND user_id=?').run(id, user.id);
  else db.prepare('INSERT INTO forum_comment_likes (comment_id, user_id) VALUES (?,?)').run(id, user.id);
  const likes = db.prepare('SELECT COUNT(*) n FROM forum_comment_likes WHERE comment_id=?').get(id).n;
  return ok(reply, { liked: !exists, likes });
});

app.delete('/api/forum/posts/:id', async (req, reply) => {
  const user = requireAuth(req, reply);
  if (!user) return;
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM forum_posts WHERE id=?').get(id);
  if (!row) return fail(reply, 404, 'not_found', '帖子不存在');
  const isAdmin = user.role === 'admin' || user.role === 'super_admin';
  if (row.user_id !== user.id && !isAdmin) return fail(reply, 403, 'forbidden', '只能删除自己的帖子');
  db.prepare("UPDATE forum_posts SET status='deleted', updated_at=datetime('now') WHERE id=?").run(id);
  return ok(reply, {});
});

// ---------- 管理 ----------
app.get('/api/admin/feedback', async (req, reply) => {
  const admin = requireAdmin(req, reply);
  if (!admin) return;
  const status = clean(req.query.status, 20) || null;
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
  const rows = status
    ? db.prepare('SELECT * FROM feedback WHERE status=? ORDER BY id DESC LIMIT ?').all(status, limit)
    : db.prepare('SELECT * FROM feedback ORDER BY id DESC LIMIT ?').all(limit);
  return ok(reply, { items: rows });
});

app.patch('/api/admin/feedback/:id', async (req, reply) => {
  const admin = requireAdmin(req, reply);
  if (!admin) return;
  const id = Number(req.params.id);
  const body = req.body || {};
  const status = ['new', 'processing', 'resolved', 'closed'].includes(body.status) ? body.status : null;
  const note = body.admin_note != null ? clean(body.admin_note, 2000) : null;
  const row = db.prepare('SELECT id FROM feedback WHERE id=?').get(id);
  if (!row) return fail(reply, 404, 'not_found', '反馈不存在');
  if (status) db.prepare("UPDATE feedback SET status=?, updated_at=datetime('now') WHERE id=?").run(status, id);
  if (note != null) db.prepare("UPDATE feedback SET admin_note=?, updated_at=datetime('now') WHERE id=?").run(note, id);
  logAdmin(admin.id, 'handle_feedback', `feedback:${id}`, status || 'note');
  return ok(reply, {});
});

app.get('/api/admin/users', async (req, reply) => {
  const admin = requireAdmin(req, reply);
  if (!admin) return;
  const q = clean(req.query.q, 80).toLowerCase();
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
  const rows = q
    ? db.prepare('SELECT * FROM users WHERE lower(email) LIKE ? OR lower(username) LIKE ? ORDER BY id DESC LIMIT ?').all(`%${q}%`, `%${q}%`, limit)
    : db.prepare('SELECT * FROM users ORDER BY id DESC LIMIT ?').all(limit);
  return ok(reply, { items: rows.map(publicUser) });
});

app.post('/api/admin/users', async (req, reply) => {
  const admin = requireAdmin(req, reply);
  if (!admin) return;
  if (admin.role !== 'super_admin') return fail(reply, 403, 'forbidden', '只有超级管理员可以创建用户');
  const body = req.body || {};
  const email = clean(body.email, 160).toLowerCase();
  const username = clean(body.username, 30);
  const password = String(body.password || '');
  const role = body.role === 'admin' ? 'admin' : 'user';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(reply, 400, 'invalid_email', '邮箱格式不正确');
  if (username.length < 2 || username.length > 30) return fail(reply, 400, 'invalid_username', '用户名需为 2–30 个字符');
  if (password.length < 6) return fail(reply, 400, 'invalid_password', '密码至少 6 位');
  if (db.prepare('SELECT 1 FROM users WHERE lower(email)=?').get(email)) return fail(reply, 409, 'email_exists', '邮箱已注册');
  if (db.prepare('SELECT 1 FROM users WHERE lower(username)=?').get(username.toLowerCase())) {
    return fail(reply, 409, 'username_exists', '用户名已被使用');
  }
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const info = db
    .prepare(
      "INSERT INTO users (email, password_hash, username, role, status, created_at, updated_at) VALUES (?,?,?,?, 'active', ?, ?)"
    )
    .run(email, hashPassword(password), username, role, now, now);
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(info.lastInsertRowid);
  logAdmin(admin.id, 'create_user', `user:${user.id}`, `${email} / ${role}`);
  return ok(reply, { user: publicUser(user) });
});

app.patch('/api/admin/users/:id', async (req, reply) => {
  const admin = requireAdmin(req, reply);
  if (!admin) return;
  const id = Number(req.params.id);
  const target = db.prepare('SELECT * FROM users WHERE id=?').get(id);
  if (!target) return fail(reply, 404, 'not_found', '用户不存在');
  const body = req.body || {};
  const accountFields = ['email', 'username', 'password'].filter((k) => body[k] !== undefined);
  if (accountFields.length) {
    if (admin.role !== 'super_admin') return fail(reply, 403, 'forbidden', '只有超级管理员可以修改账号信息');
    for (const field of accountFields) {
      if (field === 'email') {
        const email = clean(body.email, 160).toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(reply, 400, 'invalid_email', '邮箱格式不正确');
        if (db.prepare('SELECT 1 FROM users WHERE lower(email)=? AND id!=?').get(email, id)) {
          return fail(reply, 409, 'email_exists', '邮箱已被其他账号使用');
        }
        db.prepare("UPDATE users SET email=?, updated_at=datetime('now') WHERE id=?").run(email, id);
      } else if (field === 'username') {
        const username = clean(body.username, 30);
        if (username.length < 2 || username.length > 30) return fail(reply, 400, 'invalid_username', '用户名需为 2–30 个字符');
        if (db.prepare('SELECT 1 FROM users WHERE lower(username)=? AND id!=?').get(username.toLowerCase(), id)) {
          return fail(reply, 409, 'username_exists', '用户名已被使用');
        }
        db.prepare("UPDATE users SET username=?, updated_at=datetime('now') WHERE id=?").run(username, id);
      } else if (field === 'password') {
        const password = String(body.password || '');
        if (password.length < 6) return fail(reply, 400, 'invalid_password', '密码至少 6 位');
        db.prepare("UPDATE users SET password_hash=?, updated_at=datetime('now') WHERE id=?").run(hashPassword(password), id);
        db.prepare('UPDATE refresh_tokens SET revoked=1 WHERE user_id=?').run(id);
      }
    }
    logAdmin(admin.id, 'update_user', `user:${id}`, accountFields.join(','));
  }
  if (body.role !== undefined) {
    if (admin.role !== 'super_admin') return fail(reply, 403, 'forbidden', '只有超级管理员可以调整角色');
    if (target.id === admin.id) return fail(reply, 400, 'self', '不能修改自己的角色');
    if (target.role === 'super_admin') return fail(reply, 403, 'forbidden', '不能修改超级管理员');
    if (!['user', 'admin'].includes(body.role)) return fail(reply, 400, 'invalid_role', '角色只能是 user/admin');
    db.prepare("UPDATE users SET role=?, updated_at=datetime('now') WHERE id=?").run(body.role, id);
    logAdmin(admin.id, 'set_role', `user:${id}`, body.role);
  }
  if (body.status !== undefined) {
    if (!['active', 'banned', 'deleted'].includes(body.status)) return fail(reply, 400, 'invalid_status', '状态不正确');
    if (body.status === 'deleted' && admin.role !== 'super_admin') return fail(reply, 403, 'forbidden', '只有超级管理员可以删除账号');
    if (target.role === 'super_admin' && admin.role !== 'super_admin') return fail(reply, 403, 'forbidden', '不能封禁超级管理员');
    db.prepare("UPDATE users SET status=?, updated_at=datetime('now') WHERE id=?").run(body.status, id);
    if (body.status !== 'active') db.prepare('UPDATE refresh_tokens SET revoked=1 WHERE user_id=?').run(id);
    logAdmin(admin.id, 'set_status', `user:${id}`, body.status);
  }
  return ok(reply, { user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(id)) });
});

app.delete('/api/admin/users/:id', async (req, reply) => {
  const admin = requireAdmin(req, reply);
  if (!admin) return;
  if (admin.role !== 'super_admin') return fail(reply, 403, 'forbidden', '只有超级管理员可以删除账号');
  const id = Number(req.params.id);
  const target = db.prepare('SELECT * FROM users WHERE id=?').get(id);
  if (!target) return fail(reply, 404, 'not_found', '用户不存在');
  if (target.id === admin.id) return fail(reply, 400, 'self', '不能删除自己');
  if (target.role === 'super_admin') return fail(reply, 403, 'forbidden', '不能删除超级管理员');
  db.prepare("UPDATE users SET status='deleted', updated_at=datetime('now') WHERE id=?").run(id);
  db.prepare('UPDATE refresh_tokens SET revoked=1 WHERE user_id=?').run(id);
  logAdmin(admin.id, 'delete_user', `user:${id}`, target.email);
  return ok(reply, {});
});

app.get('/api/admin/comments', async (req, reply) => {
  const admin = requireAdmin(req, reply);
  if (!admin) return;
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
  const hidden = req.query.status === 'hidden';
  const rows = db
    .prepare(
      hidden
        ? `SELECT c.*, u.username, u.role FROM card_comments c JOIN users u ON u.id=c.user_id WHERE c.status='deleted' ORDER BY c.id DESC LIMIT ?`
        : `SELECT c.*, u.username, u.role FROM card_comments c JOIN users u ON u.id=c.user_id WHERE c.status='published' ORDER BY c.id DESC LIMIT ?`
    )
    .all(limit);
  return ok(reply, { items: rows.map(commentRow) });
});

app.patch('/api/admin/comments/:id', async (req, reply) => {
  const admin = requireAdmin(req, reply);
  if (!admin) return;
  const id = Number(req.params.id);
  const hidden = (req.body || {}).hidden !== false;
  db.prepare("UPDATE card_comments SET status=?, updated_at=datetime('now') WHERE id=?").run(
    hidden ? 'deleted' : 'published',
    id
  );
  logAdmin(admin.id, hidden ? 'hide_comment' : 'show_comment', `comment:${id}`, null);
  return ok(reply, { hidden });
});

app.delete('/api/admin/comments/:id', async (req, reply) => {
  const admin = requireAdmin(req, reply);
  if (!admin) return;
  const id = Number(req.params.id);
  db.prepare("UPDATE card_comments SET status='deleted', updated_at=datetime('now') WHERE id=?").run(id);
  logAdmin(admin.id, 'hide_comment', `comment:${id}`, null);
  return ok(reply, {});
});

app.get('/api/admin/logs', async (req, reply) => {
  const admin = requireAdmin(req, reply);
  if (!admin) return;
  const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
  return ok(reply, { items: db.prepare('SELECT * FROM admin_logs ORDER BY id DESC LIMIT ?').all(limit) });
});

// ---------- 更新 ----------
app.get('/api/update/meta', async () => {
  const dataVersion = db.prepare("SELECT v FROM meta WHERE k='data_version'").get();
  const appRelease = db
    .prepare("SELECT * FROM releases WHERE kind='app' AND channel='stable' ORDER BY id DESC LIMIT 1")
    .get();
  return {
    ok: true,
    dataVersion: dataVersion ? dataVersion.v : null,
    app: appRelease
      ? { version: appRelease.version, url: appRelease.url, sha256: appRelease.sha256, note: appRelease.note }
      : null,
  };
});

app.get('/api/update/data/check', async (req) => {
  const current = clean(req.query.current, 64);
  const latest = db.prepare("SELECT v FROM meta WHERE k='data_version'").get();
  const version = latest ? latest.v : null;
  return { ok: true, current, latest: version, upToDate: !!version && version === current, url: null };
});

app.get('/api/update/app/check', async (req) => {
  const platform = clean(req.query.platform, 20) || 'win';
  const channel = clean(req.query.channel, 20) || 'stable';
  const latest = db
    .prepare('SELECT * FROM releases WHERE kind=? AND channel=? ORDER BY id DESC LIMIT 1')
    .get('app', channel);
  return { ok: true, platform, channel, latest: latest || null };
});

app.listen({ host: '127.0.0.1', port: PORT }).then(() => {
  app.log.info(`taverncas-api 0.1.0 listening on 127.0.0.1:${PORT}`);
});

