import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA = process.env.TAVERNCAS_DATA || path.join(ROOT, 'data');

function pwsh(script) {
  const res = spawnSync('pwsh', ['-NoProfile', '-Command', script], { stdio: 'inherit' });
  if (res.status !== 0) throw new Error('powershell failed: ' + script);
}

async function main() {
  const input = process.argv[2];
  if (!input) throw new Error('用法: node tools/import-pack.mjs <包路径.tcpack>');
  const unpackDir = path.join(DATA, '.tmp', 'import');
  await fs.rm(unpackDir, { recursive: true, force: true });
  await fs.mkdir(unpackDir, { recursive: true });
  pwsh("Expand-Archive -Path '" + path.resolve(input) + "' -DestinationPath '" + unpackDir + "' -Force");

  const manifest = JSON.parse(await fs.readFile(path.join(unpackDir, 'manifest.json'), 'utf8'));
  const snapRoot = path.join(DATA, 'snapshots');
  await fs.mkdir(snapRoot, { recursive: true });
  const existing = (await fs.readdir(snapRoot)).filter((n) => /^v\d+$/.test(n));
  const next = existing.length ? Math.max(...existing.map((n) => Number(n.slice(1)))) + 1 : 1;
  const target = path.join(snapRoot, 'v' + next);
  await fs.mkdir(target, { recursive: true });
  await fs.copyFile(path.join(unpackDir, 'cards.json'), path.join(target, 'cards.json'));
  await fs.copyFile(path.join(unpackDir, 'manifest.json'), path.join(target, 'manifest.json'));

  const imgSrc = path.join(unpackDir, 'images');
  const imgDst = path.join(DATA, 'images');
  await fs.mkdir(imgDst, { recursive: true });
  let copied = 0, skipped = 0;
  for (const name of await fs.readdir(imgSrc).catch(() => [])) {
    const dst = path.join(imgDst, name);
    try { await fs.access(dst); skipped++; } catch {}
    if (skipped && (await fs.access(dst).then(() => true).catch(() => false))) continue;
    await fs.copyFile(path.join(imgSrc, name), dst);
    copied++;
  }

  for (const name of ['seasons.json', 'dictionaries.json']) {
    const dst = path.join(DATA, 'meta', name);
    try { await fs.access(dst); } catch {
      await fs.mkdir(path.dirname(dst), { recursive: true });
      try { await fs.copyFile(path.join(unpackDir, name), dst); } catch {}
    }
  }

  await fs.writeFile(path.join(DATA, 'current.json'), JSON.stringify({ dataVersion: next }, null, 2), 'utf8');
  await fs.rm(unpackDir, { recursive: true, force: true });
  console.log('导入完成 → 本地快照 v' + next);
  console.log('  来源 ' + manifest.source + ' · 赛季 ' + (manifest.season || '未标注') + ' · 卡牌 ' + manifest.cardCount);
  console.log('  卡图新增 ' + copied + ' 个，已存在跳过 ' + skipped + ' 个');
}

main().catch((e) => { console.error(e); process.exit(1); });
