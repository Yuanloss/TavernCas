import { openDb } from './db.js';
import { hashPassword } from './auth.js';

const DATA_DIR = process.env.DATA_DIR || '/opt/taverncas/data';
const db = openDb(DATA_DIR);
const [cmd, ...args] = process.argv.slice(2);

const clean = (s, n) => String(s == null ? '' : s).trim().slice(0, n);

if (cmd === 'create-super') {
  const email = clean(args[0], 120).toLowerCase();
  const password = args[1] || '';
  const username = clean(args[2], 24) || '超级管理员';
  if (!email || password.length < 8) {
    console.error('用法: node src/cli.js create-super <email> <password> [username]');
    process.exit(1);
  }
  const existing = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  if (existing) {
    db.prepare("UPDATE users SET password_hash=?, role='super_admin', status='active', updated_at=datetime('now') WHERE id=?").run(
      hashPassword(password),
      existing.id
    );
    console.log('已更新为超级管理员:', email, '(id', existing.id + ')');
  } else {
    const info = db
      .prepare("INSERT INTO users (email, password_hash, username, role, status) VALUES (?,?,?, 'super_admin','active')")
      .run(email, hashPassword(password), username);
    console.log('已创建超级管理员:', email, '(id', info.lastInsertRowid + ')');
  }
} else if (cmd === 'set-role') {
  const email = clean(args[0], 120).toLowerCase();
  const role = args[1];
  const user = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  if (!user) {
    console.error('用户不存在:', email);
    process.exit(1);
  }
  if (!['user', 'admin', 'super_admin'].includes(role)) {
    console.error('角色只能是 user/admin/super_admin');
    process.exit(1);
  }
  db.prepare("UPDATE users SET role=?, updated_at=datetime('now') WHERE id=?").run(role, user.id);
  console.log('已设置', email, '→', role);
} else if (cmd === 'list-users') {
  const rows = db.prepare('SELECT id, email, username, role, status, created_at FROM users ORDER BY id').all();
  for (const r of rows) console.log(r.id, r.role.padEnd(11), r.status.padEnd(7), r.email, r.username);
} else {
  console.log('可用命令:');
  console.log('  create-super <email> <password> [username]');
  console.log('  set-role <email> <user|admin|super_admin>');
  console.log('  list-users');
}

db.close();
