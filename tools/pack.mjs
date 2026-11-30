import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA = process.env.TAVERNCAS_DATA || path.join(ROOT, 'data');
const DIST = path.join(ROOT, 'dist');

function pwsh(script) {
  const res = spawnSync('pwsh', ['-NoProfile', '-Command', script], { stdio: 'inherit' });
  if (res.status !== 0) throw new Error('powershell failed: ' + script);
}

async function main() {
  const argVersion = process.argv.find((a) => a.startsWith('--version='));
  let version = argVersion ? Number(argVersion.split('=')[1]) : null;
  if (!version) {
    const current = JSON.parse(await fs.readFile(path.join(DATA, 'current.json'), 'utf8'));
    version = current.dataVersion;
  }
  const snapDir = path.join(DATA, 'snapshots', 'v' + version);
  const cards = JSON.parse(await fs.readFile(path.join(snapDir, 'cards.json'), 'utf8'));
  const manifest = JSON.parse(await fs.readFile(path.join(snapDir, 'manifest.json'), 'utf8'));

  const stage = path.join(DATA, '.tmp', 'pack-v' + version);
  await fs.rm(stage, { recursive: true, force: true });
  await fs.mkdir(path.join(stage, 'images'), { recursive: true });
  await fs.copyFile(path.join(snapDir, 'cards.json'), path.join(stage, 'cards.json'));
  await fs.copyFile(path.join(snapDir, 'manifest.json'), path.join(stage, 'manifest.json'));
  for (const name of ['seasons.json', 'dictionaries.json']) {
    try { await fs.copyFile(path.join(DATA, 'meta', name), path.join(stage, name)); } catch {}
  }

  let copied = 0, missing = 0;
  for (const c of cards) {
    for (const suffix of ['-n', '-g']) {
      let ok = false;
      for (const ext of ['.webp', '.png']) {
        const src = path.join(DATA, 'images', c.id + suffix + ext);
        const dst = path.join(stage, 'images', c.id + suffix + ext);
        try { await fs.copyFile(src, dst); copied++; ok = true; break; } catch {}
      }
      if (!ok && suffix === '-n') missing++;
    }
  }

  await fs.mkdir(DIST, { recursive: true });
  const label = 'TavernCas-v' + version + (manifest.patch ? '-' + manifest.patch : '') + '.tcpack';
  const out = path.join(DIST, label);
  await fs.rm(out, { force: true });
  pwsh("Compress-Archive -Path '" + path.join(stage, '*') + "' -DestinationPath '" + out + "' -CompressionLevel Optimal -Force");
  const stat = await fs.stat(out);
  await fs.rm(stage, { recursive: true, force: true });

  console.log('打包完成 ' + out);
  console.log('  卡牌 ' + cards.length + ' 张 · 卡图 ' + copied + ' 个 · 缺图 ' + missing);
  console.log('  体积 ' + (stat.size / 1024 / 1024).toFixed(1) + ' MB · 赛季 ' + (manifest.season || '未标注'));
}

main().catch((e) => { console.error(e); process.exit(1); });
