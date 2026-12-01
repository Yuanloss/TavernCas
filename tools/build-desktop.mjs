import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const pkg = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));
const stage = path.join(DIST, 'TavernCas-' + pkg.version + '-desktop');
const electronDist = path.join(ROOT, 'node_modules', 'electron', 'dist');

// 只打包运行期需要的 meta：排除抓取/校验用的中间缓存（游戏 dbf 提取物、页面原始数据等）
const META_SKIP = new Set([
  'game-carddb.json', 'game-cardtags.json', 'game-carddef-map.json', 'game-texture-map.json',
  'hsbg-37.2.page.json', 'backup-v1-cards.json', 'build-37.2.report.json',
]);
const META_SKIP_DIRS = new Set(['game-art']);

function run(cmd, args) {
  const useShell = process.platform === 'win32' && !path.isAbsolute(cmd);
  const finalArgs = useShell ? args.map((a) => (String(a).includes(' ') ? '"' + a + '"' : a)) : args;
  const res = spawnSync(cmd, finalArgs, { cwd: ROOT, stdio: 'inherit', shell: useShell });
  if (res.status !== 0) throw new Error(cmd + ' failed');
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
  if (!(await fs.stat(electronDist).catch(() => null))) throw new Error('没有找到 Electron 运行时，先 npm i electron');
  await fs.rm(stage, { recursive: true, force: true });
  await fs.mkdir(stage, { recursive: true });

  console.log('[1/4] 复制 Electron 运行时…');
  await copyDir(electronDist, stage);
  await fs.rename(path.join(stage, 'electron.exe'), path.join(stage, 'TavernCas.exe'));
  await fs.rm(path.join(stage, 'resources', 'default_app.asar'), { force: true });

  console.log('[2/4] 组装应用目录…');
  const appDir = path.join(stage, 'resources', 'app');
  await fs.mkdir(appDir, { recursive: true });
  await fs.copyFile(path.join(ROOT, 'main.mjs'), path.join(appDir, 'main.mjs'));
  await fs.copyFile(path.join(ROOT, 'preload.cjs'), path.join(appDir, 'preload.cjs'));
  await fs.copyFile(path.join(ROOT, 'cloud-cert.pem'), path.join(appDir, 'cloud-cert.pem')).catch(() => {});

  await fs.copyFile(path.join(DIST, 'icon.ico'), path.join(appDir, 'icon.ico'));
  await fs.writeFile(path.join(appDir, 'package.json'), JSON.stringify({
    name: 'taverncas', productName: 'TavernCas', version: pkg.version, main: 'main.mjs', type: 'module',
  }, null, 2), 'utf8');
  await copyDir(path.join(ROOT, 'tools'), path.join(appDir, 'tools'));
  await copyDir(path.join(ROOT, 'web'), path.join(appDir, 'web'));
  await fs.mkdir(path.join(appDir, 'data'), { recursive: true });
  await copyDir(path.join(ROOT, 'data', 'snapshots'), path.join(appDir, 'data', 'snapshots'));
  await fs.mkdir(path.join(appDir, 'data', 'meta'), { recursive: true });
  for (const entry of await fs.readdir(path.join(ROOT, 'data', 'meta'), { withFileTypes: true })) {
    if (META_SKIP.has(entry.name)) continue;
    if (entry.isDirectory() && META_SKIP_DIRS.has(entry.name)) continue;
    const src = path.join(ROOT, 'data', 'meta', entry.name);
    const dst = path.join(appDir, 'data', 'meta', entry.name);
    if (entry.isDirectory()) await copyDir(src, dst);
    else await fs.copyFile(src, dst);
  }
  await copyDir(path.join(ROOT, 'data', 'images'), path.join(appDir, 'data', 'images'));
  await fs.copyFile(path.join(ROOT, 'data', 'current.json'), path.join(appDir, 'data', 'current.json')).catch(() => {});
  await fs.writeFile(path.join(appDir, 'data', 'meta', 'notes.json'), '{}\r\n', 'utf8').catch(() => {});

  await fs.writeFile(path.join(stage, '启动 TavernCas.cmd'),
    '@echo off\r\ncd /d "%~dp0"\r\nset ELECTRON_RUN_AS_NODE=\r\nstart "" "TavernCas.exe"\r\n', 'utf8');

  console.log('[3/4] 写入图标与版本信息…');
  run('npx', ['resedit-cli', '--ignore-signed', '--delete-allicon',
    '--in', path.join(stage, 'TavernCas.exe'),
    '--out', path.join(DIST, 'TavernCas.desktop.exe'),
    '--icon', '1,' + path.join(DIST, 'icon.ico'),
    '--product-name', 'TavernCas',
    '--file-description', 'TavernCas desktop',
    '--file-version', pkg.version + '.0',
    '--product-version', pkg.version + '.0']);
  await fs.rm(path.join(stage, 'TavernCas.exe'));
  await fs.rename(path.join(DIST, 'TavernCas.desktop.exe'), path.join(stage, 'TavernCas.exe'));

  console.log('[4/4] 压缩…');
  const zip = path.join(DIST, 'TavernCas-' + pkg.version + '-desktop.zip');
  await fs.rm(zip, { force: true });
  run('pwsh', ['-NoProfile', '-Command', "Compress-Archive -Path '" + path.join(stage, '*') + "' -DestinationPath '" + zip + "' -CompressionLevel Optimal -Force"]);

  let files = 0, bytes = 0;
  async function walk(dir) {
    for (const e of await fs.readdir(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) await walk(p);
      else { files++; bytes += (await fs.stat(p)).size; }
    }
  }
  await walk(stage);
  const zs = (await fs.stat(zip)).size;
  console.log('完成 ' + path.join(stage, 'TavernCas.exe') + ' · 文件 ' + files + ' · 解压 ' + (bytes / 1048576).toFixed(1) + ' MB · 压缩包 ' + (zs / 1048576).toFixed(1) + ' MB');
}

main().catch((e) => { console.error(e); process.exit(1); });
