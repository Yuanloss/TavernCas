import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const pkg = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));

async function walk(dir, prefix) {
  const out = [];
  let names = [];
  try { names = await fs.readdir(dir, { recursive: true }); } catch { return out; }
  for (const name of names) {
    const full = path.join(dir, name);
    const stat = await fs.stat(full).catch(() => null);
    if (!stat || !stat.isFile()) continue;
    out.push({ full, rel: (prefix + '/' + name).split(path.sep).join('/'), size: stat.size });
  }
  return out;
}

async function main() {
  const files = [];
  const skip = new Set(['hsjson-latest.json', 'bgdb-372.json', 'removed-art-report.json', 'notes.json']);
  for (const rel of ['data/images', 'data/meta', 'data/snapshots']) {
    const list = await walk(path.join(ROOT, rel), rel);
    files.push(...list.filter((f) => !skip.has(path.basename(f.rel))));
  }
  const rows = [];
  for (const f of files) {
    const buf = await fs.readFile(f.full);
    rows.push({ path: f.rel, size: f.size, sha256: crypto.createHash('sha256').update(buf).digest('hex') });
  }
  const current = JSON.parse(await fs.readFile(path.join(ROOT, 'data', 'current.json'), 'utf8').catch(() => '{"dataVersion":1}'));
  const manifest = {
    schema: 1,
    generatedAt: new Date().toISOString(),
    app: {
      version: pkg.version,
      url: 'https://your-server.example/taverncas/TavernCas-' + pkg.version + '-desktop.zip',
      notes: '把这里换成你的更新说明',
    },
    data: {
      version: current.dataVersion,
      patch: '37.2',
      files: rows,
      packUrl: '',
    },
  };
  await fs.mkdir(DIST, { recursive: true });
  const out = path.join(DIST, 'manifest.json');
  await fs.writeFile(out, JSON.stringify(manifest, null, 1), 'utf8');
  const total = rows.reduce((s, r) => s + r.size, 0);
  console.log('manifest 写好: ' + out);
  console.log('  文件 ' + rows.length + ' 个 · 合计 ' + (total / 1048576).toFixed(1) + ' MB');
  console.log('  上传方式：把 manifest.json 放服务器根目录，文件按 /files/<path> 暴露（data/images/... 同结构）');
}

main().catch((e) => { console.error(e); process.exit(1); });
