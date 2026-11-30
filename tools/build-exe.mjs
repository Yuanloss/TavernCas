import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const BUILD = path.join(DIST, 'build');

function run(cmd, args, cwd) {
  const useShell = process.platform === 'win32' && !path.isAbsolute(cmd);
  const finalArgs = useShell ? args.map((a) => (String(a).includes(' ') ? '"' + a + '"' : a)) : args;
  const res = spawnSync(cmd, finalArgs, { cwd: cwd || ROOT, stdio: 'inherit', shell: useShell });
  if (res.status !== 0) throw new Error(cmd + ' failed');
}

async function copyDir(from, to) {
  await fs.mkdir(to, { recursive: true });
  for (const e of await fs.readdir(from, { withFileTypes: true })) {
    const s = path.join(from, e.name), d = path.join(to, e.name);
    if (e.isDirectory()) await copyDir(s, d); else await fs.copyFile(s, d);
  }
}

async function main() {
  const pkg = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));
  await fs.rm(BUILD, { recursive: true, force: true });
  await fs.mkdir(BUILD, { recursive: true });

  console.log('[1/5] 打包 Node 代码为单文件…');
  run('npx', ['esbuild', 'tools/cli.mjs', '--bundle', '--platform=node', '--format=cjs', '--target=node24', '--outfile=' + path.join(BUILD, 'app.cjs'), '--log-level=warning']);

  console.log('[2/5] 生成 SEA blob…');
  const assets = {};
  for (const rel of [
    'web/index.html', 'web/app.js', 'web/style.css', 'web/panel.html', 'web/favicon.ico',
    'web/mechanics.html', 'web/mechanics.js', 'web/lists.html', 'web/lists.js',
    'web/patch.html', 'web/patch.js', 'web/shell.js',
    'data/meta/dictionaries.json', 'data/meta/seasons.json', 'data/meta/mechanics.json',
  ]) {
    try { await fs.access(path.join(ROOT, rel)); assets[rel] = path.join(ROOT, rel); } catch {}
  }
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

  console.log('[3/6] 复制并写入图标 / 版本信息…');
  const exe = path.join(DIST, 'TavernCas.exe');
  const tmpExe = path.join(BUILD, 'TavernCas.raw.exe');
  await fs.copyFile(process.execPath, tmpExe);
  run('npx', [
    'resedit-cli',
    '--ignore-signed',
    '--delete-allicon',
    '--in', tmpExe,
    '--out', exe,
    '--icon', '1,' + path.join(DIST, 'icon.ico'),
    '--product-name', 'TavernCas',
    '--file-description', 'TavernCas - Battlegrounds card library by Bob',
    '--company-name', 'TavernCas',
    '--original-filename', 'TavernCas.exe',
    '--internal-name', 'TavernCas',
    '--file-version', pkg.version + '.0',
    '--product-version', pkg.version + '.0',
  ]);

  console.log('[4/6] 注入 SEA blob…');
  run('npx', ['postject', exe, 'NODE_SEA_BLOB', path.join(BUILD, 'sea-prep.blob'), '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2']);

  console.log('[5/6] 组装发布目录…');
  const stage = path.join(DIST, 'TavernCas-' + pkg.version + '-exe');
  await fs.rm(stage, { recursive: true, force: true });
  await fs.mkdir(stage, { recursive: true });
  await fs.copyFile(exe, path.join(stage, 'TavernCas.exe'));
  await copyDir(path.join(ROOT, 'web'), path.join(stage, 'web'));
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
  await fs.copyFile(path.join(ROOT, 'data', 'current.json'), path.join(stage, 'data', 'current.json'));
  await fs.writeFile(path.join(stage, 'data', 'meta', 'notes.json'), '{}\r\n', 'utf8');
  await copyDir(path.join(ROOT, 'data', 'images'), path.join(stage, 'data', 'images'));
  await fs.copyFile(path.join(ROOT, 'README.md'), path.join(stage, 'README.md'));
  await fs.writeFile(path.join(stage, '更新数据.cmd'), '@echo off\r\nchcp 65001 >nul\r\ncd /d "%~dp0"\r\nTavernCas.exe fetch\r\npause\r\n', 'utf8');
  await fs.copyFile(path.join(DIST, 'icon.ico'), path.join(stage, 'icon.ico'));

  console.log('[6/6] 压缩发布包…');

  const zip = path.join(DIST, 'TavernCas-' + pkg.version + '-exe.zip');
  await fs.rm(zip, { force: true });
  run('pwsh', ['-NoProfile', '-Command', "Compress-Archive -Path '" + path.join(stage, '*') + "' -DestinationPath '" + zip + "' -CompressionLevel Optimal -Force"]);

  const exeSize = (await fs.stat(path.join(stage, 'TavernCas.exe'))).size;
  const zipSize = (await fs.stat(zip)).size;
  await fs.rm(exe, { force: true });
  await fs.rm(BUILD, { recursive: true, force: true });
  console.log('完成: ' + path.join(stage, 'TavernCas.exe') + ' (' + (exeSize / 1024 / 1024).toFixed(1) + ' MB)');
  console.log('发布包: ' + zip + ' (' + (zipSize / 1024 / 1024).toFixed(1) + ' MB)');
  console.log('运行方式：解压后双击 ' + path.join(stage, 'TavernCas.exe') + '（需与 web\ data\ 同目录）');
}

main().catch((e) => { console.error(e); process.exit(1); });
