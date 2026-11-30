import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const full = process.argv.includes('--full');
const variant = full ? 'full' : 'lite';

function pwsh(script) {
  const res = spawnSync('pwsh', ['-NoProfile', '-Command', script], { stdio: 'inherit' });
  if (res.status !== 0) throw new Error('powershell failed');
}

async function copyDir(from, to) {
  await fs.mkdir(to, { recursive: true });
  for (const entry of await fs.readdir(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    if (entry.isDirectory()) await copyDir(src, dst);
    else await fs.copyFile(src, dst);
  }
}

async function main() {
  const pkg = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));
  const stage = path.join(DIST, 'stage-' + variant);
  await fs.rm(stage, { recursive: true, force: true });
  await fs.mkdir(stage, { recursive: true });

  for (const name of ['tools', 'web']) await copyDir(path.join(ROOT, name), path.join(stage, name));
  for (const name of ['package.json', 'README.md', 'TavernCas.vbs', 'TavernCas.cmd', '更新数据.cmd']) {
    try { await fs.copyFile(path.join(ROOT, name), path.join(stage, name)); } catch {}
  }

  try { await fs.copyFile(path.join(ROOT, 'dist', 'icon.ico'), path.join(stage, 'icon.ico')); } catch {}

  await fs.mkdir(path.join(stage, 'runtime'), { recursive: true });
  await fs.copyFile(process.execPath, path.join(stage, 'runtime', 'node.exe'));

  await fs.mkdir(path.join(stage, 'data', 'snapshots'), { recursive: true });
  await copyDir(path.join(ROOT, 'data', 'snapshots'), path.join(stage, 'data', 'snapshots'));
  await fs.mkdir(path.join(stage, 'data', 'meta'), { recursive: true });
  const metaSkip = new Set(['notes.json', 'hsjson-latest.json', 'bgdb-372.json', 'removed-art-report.json',
    'game-carddb.json', 'game-cardtags.json', 'game-carddef-map.json', 'game-texture-map.json',
    'hsbg-37.2.page.json', 'backup-v1-cards.json', 'build-37.2.report.json']);
  for (const name of await fs.readdir(path.join(ROOT, 'data', 'meta'))) {
    if (metaSkip.has(name)) continue;
    if (name === 'game-art') continue;
    try { await fs.copyFile(path.join(ROOT, 'data', 'meta', name), path.join(stage, 'data', 'meta', name)); } catch {}
  }
  try { await fs.copyFile(path.join(ROOT, 'data', 'current.json'), path.join(stage, 'data', 'current.json')); } catch {}
  await fs.writeFile(path.join(stage, 'data', 'meta', 'notes.json'), '{}\r\n', 'utf8');
  await fs.mkdir(path.join(stage, 'logs'), { recursive: true });

  if (full) await copyDir(path.join(ROOT, 'data', 'images'), path.join(stage, 'data', 'images'));
  else await fs.mkdir(path.join(stage, 'data', 'images'), { recursive: true });

  const zip = path.join(DIST, 'TavernCas-' + pkg.version + '-' + variant + '.zip');
  await fs.rm(zip, { force: true });
  pwsh("Compress-Archive -Path '" + path.join(stage, '*') + "' -DestinationPath '" + zip + "' -CompressionLevel Optimal -Force");

  let files = 0, bytes = 0;
  async function walk(dir) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(p);
      else { files++; bytes += (await fs.stat(p)).size; }
    }
  }
  await walk(stage);
  const zipSize = (await fs.stat(zip)).size;
  await fs.rm(stage, { recursive: true, force: true });

  console.log('打包完成 ' + zip);
  console.log('  变体 ' + variant + ' · 文件 ' + files + ' 个 · 解压后 ' + (bytes / 1024 / 1024).toFixed(1) + ' MB · 压缩包 ' + (zipSize / 1024 / 1024).toFixed(1) + ' MB');
  console.log(full ? '  含全部卡图，离线可用' : '  不含卡图：首次运行「更新数据.cmd」下载，或改用 full 包');
}

main().catch((e) => { console.error(e); process.exit(1); });
