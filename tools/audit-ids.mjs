import fs from 'node:fs';
import path from 'node:path';

const WEB = path.join(process.cwd(), 'web');
const pairs = [
  ['app.js', 'index.html'],
  ['lists.js', 'lists.html'],
  ['mechanics.js', 'mechanics.html'],
  ['patch.js', 'patch.html'],
];

function idsOf(file) {
  const text = fs.readFileSync(path.join(WEB, file), 'utf8');
  return new Set([...text.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
}

for (const [js, html] of pairs) {
  const src = fs.readFileSync(path.join(WEB, js), 'utf8');
  const used = [...new Set([...src.matchAll(/\$\('([^']+)'\)/g)].map((m) => m[1]))];
  const have = idsOf(html);
  if (html !== 'index.html') for (const id of idsOf('index.html')) have.add(id);
  const missing = used.filter((u) => !have.has(u));
  console.log(js.padEnd(14) + ' missing: ' + (missing.length ? missing.join(', ') : 'none'));
}

// 反向：HTML 里定义但 JS 从未使用的 id（提示死代码）
const appHtml = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
const appIds = [...appHtml.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
const appJs = fs.readFileSync(path.join(WEB, 'app.js'), 'utf8');
const unused = appIds.filter((id) => !appJs.includes("'" + id + "'"));
console.log('index.html 未被 JS 引用的 id: ' + (unused.length ? unused.join(', ') : 'none'));
