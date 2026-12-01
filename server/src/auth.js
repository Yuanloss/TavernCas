import crypto from 'node:crypto';

const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const ACCESS_TTL = 900; // 15 分钟
const REFRESH_TTL_DAYS = 30;

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString('hex');
  return `scrypt$32768$8$1$${salt}$${hash}`;
}

export function verifyPassword(pw, stored) {
  try {
    const [alg, N, r, p, salt, hash] = String(stored).split('$');
    if (alg !== 'scrypt' || !salt || !hash) return false;
    const calc = crypto.scryptSync(pw, salt, 64, { N: Number(N), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024 }).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(calc, 'hex'), Buffer.from(hash, 'hex'));
  } catch {
    return false;
  }
}

const b64u = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

export function signAccess(user) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64u({ alg: 'HS256', typ: 'JWT' });
  const body = b64u({ sub: user.id, role: user.role, name: user.username, iat: now, exp: now + ACCESS_TTL });
  const data = `${header}.${body}`;
  const sig = crypto.createHmac('sha256', SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyAccess(token) {
  try {
    const [h, b, s] = String(token).split('.');
    if (!h || !b || !s) return null;
    const expect = crypto.createHmac('sha256', SECRET).update(`${h}.${b}`).digest('base64url');
    if (expect.length !== s.length) return null;
    if (!crypto.timingSafeEqual(Buffer.from(expect), Buffer.from(s))) return null;
    const payload = JSON.parse(Buffer.from(b, 'base64url').toString());
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function issueTokens(db, user) {
  const accessToken = signAccess(user);
  const refreshToken = crypto.randomBytes(32).toString('base64url');
  const hash = crypto.createHash('sha256').update(refreshToken).digest('hex');
  const expires = new Date(Date.now() + REFRESH_TTL_DAYS * 864e5)
    .toISOString()
    .slice(0, 19)
    .replace('T', ' ');
  db.prepare('INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (?,?,?)').run(user.id, hash, expires);
  return { accessToken, refreshToken, expiresIn: ACCESS_TTL };
}

export function rotateRefresh(db, token) {
  if (!token) return null;
  const hash = crypto.createHash('sha256').update(String(token)).digest('hex');
  const row = db
    .prepare(
      "SELECT * FROM refresh_tokens WHERE token_hash=? AND revoked=0 AND expires_at > datetime('now')"
    )
    .get(hash);
  if (!row) return null;
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(row.user_id);
  if (!user || user.status !== 'active') return null;
  db.prepare('UPDATE refresh_tokens SET revoked=1 WHERE id=?').run(row.id);
  return { user, tokens: issueTokens(db, user) };
}

export function revokeRefresh(db, token) {
  if (!token) return;
  const hash = crypto.createHash('sha256').update(String(token)).digest('hex');
  db.prepare('UPDATE refresh_tokens SET revoked=1 WHERE token_hash=?').run(hash);
}

export function authUser(db, req) {
  const header = req.headers.authorization || '';
  const m = header.match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  const payload = verifyAccess(m[1]);
  if (!payload) return null;
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(payload.sub);
  if (!user || user.status !== 'active') return null;
  return user;
}

const isoUtc = (v) => {
  if (!v) return v;
  const s = String(v);
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) return s;
  return s.replace(' ', 'T') + 'Z';
};

export function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    role: u.role,
    status: u.status,
    avatar: u.avatar || null,
    bio: u.bio || null,
    createdAt: isoUtc(u.created_at),
  };
}

