// 构建「单文件离线 exe」：把 web、快照、meta、全部卡图都嵌进 exe，双击即用。
// 用法: node tools/build-standalone-exe.mjs
// 产物: dist/TavernCas-standalone.exe（首次启动自行释放数据到同目录）
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const BUILD = path.join(DIST, 'build-standalone');

function run(cmd, args, cwd) {
  const useShell = process.platform === 'win32' && !path.isAbsolute(cmd);
  const finalArgs = useShell ? args.map((a) => (String(a).includes(' ') ? '"' + a + '"' : a)) : args;
  const res = spawnSync(cmd, finalArgs, { cwd: cwd || ROOT, stdio: 'inherit', shell: useShell });
  if (res.status !== 0) throw new Error(cmd + ' failed');
}

const SKIP_META = new Set([
  'game-carddb.json', 'game-cardtags.json', 'game-carddef-map.json', 'game-texture-map.json',
  'hsbg-37.2.page.json', 'backup-v1-cards.json', 'build-37.2.report.json',
]);

async function collect(dir, relBase, out) {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    if (SKIP_META.has(e.name) || e.name === 'game-art') continue;
    const p = path.join(dir, e.name);
    const rel = relBase ? relBase + '/' + e.name : e.name;
    if (e.isDirectory()) await collect(p, rel, out);
    else out[rel] = p;
  }
}

async function main() {
  const pkg = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));
  await fs.rm(BUILD, { recursive: true, force: true });
  await fs.mkdir(BUILD, { recursive: true });

  console.log('[1/5] 打包 Node 代码…');
  run('npx', ['esbuild', 'tools/cli.mjs', '--bundle', '--platform=node', '--format=cjs', '--target=node24',
    '--outfile=' + path.join(BUILD, 'app.cjs'), '--log-level=warning']);

  console.log('[2/5] 收集内嵌资源（web + 数据 + 全部卡图）…');
  const assets = {};
  for (const rel of [
    'web/index.html', 'web/app.js', 'web/style.css', 'web/panel.html', 'web/favicon.ico',
    'web/icon.png', 'web/icon-32.png', 'web/mechanics.html', 'web/mechanics.js',
    'web/lists.html', 'web/lists.js', 'web/patch.html', 'web/patch.js', 'web/shell.js',
    'cloud-cert.pem',
    'data/current.json', 'data/meta/dictionaries.json', 'data/meta/seasons.json', 'data/meta/mechanics.json',
  ]) {
    try { await fs.access(path.join(ROOT, rel)); assets[rel] = path.join(ROOT, rel); } catch {}
  }
  const webAssets = {};
  await collect(path.join(ROOT, 'web', 'next'), 'web/next', webAssets);
  Object.assign(assets, webAssets);
  const dataAssets = {};
  await collect(path.join(ROOT, 'data', 'snapshots'), 'data/snapshots', dataAssets);
  await collect(path.join(ROOT, 'data', 'meta'), 'data/meta', dataAssets);
  await collect(path.join(ROOT, 'data', 'images'), 'data/images', dataAssets);
  Object.assign(assets, dataAssets);
  const manifest = [...Object.keys(dataAssets), ...Object.keys(webAssets)].sort();
  const manifestPath = path.join(BUILD, 'embedded-manifest.json');
  await fs.writeFile(manifestPath, JSON.stringify(manifest), 'utf8');
  assets['embedded-manifest.json'] = manifestPath;
  const totalBytes = Object.values(dataAssets).reduce((n, p) => n + requireSize(p), 0);  console.log('    资源 ' + Object.keys(assets).length + ' 个 · 约 ' + (totalBytes / 1048576).toFixed(1) + ' MB');

  console.log('[3/5] 生成 SEA blob…');
  const seaConfig = {
    main: path.join(BUILD, 'app.cjs'),
    output: path.join(BUILD, 'sea-prep.blob'),
    disableExperimentalSEAWarning: true,
    useSnapshot: false,
    useCodeCache: false,
    assets,
  };
  await fs.writeFile(path.join(BUILD, 'sea-config.json'), JSON.stringify(seaConfig, null, 2), 'utf8');
  run(process.execPath, ['--experimental-sea-config', path.join(BUILD, 'sea-config.json')]);

  console.log('[4/5] 注入图标与版本…');
  const exe = path.join(DIST, 'TavernCas-' + pkg.version + '-standalone.exe');
  const tmpExe = path.join(BUILD, 'TavernCas.raw.exe');
  await fs.copyFile(process.execPath, tmpExe);
  run('npx', ['resedit-cli', '--ignore-signed', '--delete-allicon',
    '--in', tmpExe, '--out', exe,
    '--icon', '1,' + path.join(DIST, 'icon.ico'),
    '--product-name', 'TavernCas',
    '--file-description', 'TavernCas 单文件离线版',
    '--company-name', 'TavernCas',
    '--original-filename', 'TavernCas-standalone.exe',
    '--internal-name', 'TavernCas',
    '--file-version', pkg.version + '.0',
    '--product-version', pkg.version + '.0'
  ]);
  run('npx', ['postject', exe, 'NODE_SEA_BLOB', path.join(BUILD, 'sea-prep.blob'),
    '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2']);

  console.log('[5/5] 收尾…');
  const size = (await fs.stat(exe)).size;
  await fs.rm(BUILD, { recursive: true, force: true });
  console.log('完成: ' + exe + ' (' + (size / 1048576).toFixed(1) + ' MB)');
  console.log('用法：把 exe 放到空目录双击；首次启动会释放 web/data 到同目录，之后可直接用。');
}

function requireSize(p) {
  try { return fsSync.statSync(p).size; } catch { return 0; }
}

main().catch((e) => { console.error(e); process.exit(1); });
