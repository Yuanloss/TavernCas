import fs from 'node:fs/promises';
import { existsSync, createReadStream } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const pkg = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));
const version = pkg.version;
const out = path.join(DIST, 'release');

const SKIP = new Set(['notes.json', 'update-config.json', 'custom.json']);
const SKIP_DIRS = ['.backup-', '.tmp'];

function skipName(name) {
  if (SKIP.has(name)) return true;
  return SKIP_DIRS.some((x) => name.startsWith(x));
}

async function walk(dir, rel) {
  const out = [];
  let names = [];
  try {
    names = await fs.readdir(dir, { recursive: true });
  } catch {
    return out;
  }
  for (const name of names) {
    const full = path.join(dir, name);
    const stat = await fs.stat(full).catch(() => null);
    if (!stat || !stat.isFile()) continue;
    if (skipName(path.basename(name))) continue;
    out.push({ full, rel: (rel + '/' + name).split(path.sep).join('/'), size: stat.size });
  }
  return out;
}

async function sha256(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    const s = createReadStream(file);
    s.on('data', (c) => h.update(c));
    s.on('end', () => resolve(h.digest('hex')));
    s.on('error', reject);
  });
}

async function main() {
  await fs.rm(out, { recursive: true, force: true });
  await fs.mkdir(path.join(out, 'releases'), { recursive: true });
  await fs.mkdir(path.join(out, 'data-files', 'data'), { recursive: true });

  const packages = [
    { kind: 'desktop', file: path.join(DIST, `TavernCas-${version}-desktop.zip`) },
    { kind: 'standalone', file: path.join(DIST, `TavernCas-${version}-standalone.exe`) },
  ];
  for (const p of packages) {
    if (!existsSync(p.file)) throw new Error('缺少安装包：' + p.file);
    await fs.copyFile(p.file, path.join(out, 'releases', path.basename(p.file)));
  }

  // 应用核心包：只含 resources/app 代码，不含 data / Electron 运行时
  const appDir = path.join(DIST, `TavernCas-${version}-desktop`, 'resources', 'app');
  if (!existsSync(appDir)) throw new Error('缺少桌面版 app 目录：' + appDir);
  const coreDir = path.join(out, 'app-core');
  await fs.mkdir(coreDir, { recursive: true });
  const coreItems = ['main.mjs', 'preload.cjs', 'package.json', 'cloud-cert.pem', 'icon.ico', 'web', 'tools'];
  for (const name of coreItems) {
    const src = path.join(appDir, name);
    if (!existsSync(src)) continue;
    await fs.cp(src, path.join(coreDir, name), { recursive: true });
  }
  const coreZip = path.join(out, 'releases', `TavernCas-${version}-core.zip`);
  const coreTar = spawnSync('tar', ['-a', '-c', '-f', coreZip, '-C', coreDir, '.'], { stdio: 'inherit' });
  if (coreTar.status !== 0) throw new Error('core 包打包失败');

  const files = [];
  for (const rel of ['data/images', 'data/meta', 'data/snapshots']) {
    files.push(...(await walk(path.join(ROOT, rel), rel)));
  }
  files.push({ full: path.join(ROOT, 'data/current.json'), rel: 'data/current.json', size: (await fs.stat(path.join(ROOT, 'data/current.json'))).size });

  const rows = [];
  for (const f of files) {
    const dest = path.join(out, 'data-files', f.rel.split('/').join(path.sep));
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.copyFile(f.full, dest);
    rows.push({ path: f.rel, size: f.size, sha256: await sha256(f.full) });
  }

  const current = JSON.parse(
    await fs.readFile(path.join(ROOT, 'data/current.json'), 'utf8').catch(() => '{"dataVersion":1}')
  );
  const dataVersion = Number(current.dataVersion) || 1;
  const dataManifest = JSON.parse(await fs.readFile(path.join(ROOT, 'data/snapshots', 'v' + dataVersion, 'manifest.json'), 'utf8').catch(() => '{}'));
  const manifest = {
    schema: 1,
    version: dataVersion,
    appVersion: version,
    patch: dataManifest.patch || '37.2',
    generatedAt: new Date().toISOString(),
    files: rows,
  };
  await fs.writeFile(path.join(out, 'data-files', 'manifest.json'), JSON.stringify(manifest, null, 1), 'utf8');

  const app = {
    version,
    notes: process.env.TAVERNCAS_NOTES || '0.7.13：37.2.3 数据整理、饰品大小、时空扭曲移除分类、英雄技能费用与衍生牌图片。',
  };
  for (const p of packages) {
    const stat = await fs.stat(p.file);
    app[p.kind] = {
      url: '/releases/' + path.basename(p.file),
      size: stat.size,
      sha256: await sha256(p.file),
      version,
    };
  }
  const coreStat = await fs.stat(coreZip);
  app.core = {
    url: '/releases/' + path.basename(coreZip),
    size: coreStat.size,
    sha256: await sha256(coreZip),
    version,
  };

  const total = rows.reduce((s, r) => s + r.size, 0);
  const release = {
    schema: 1,
    channel: 'stable',
    generatedAt: new Date().toISOString(),
    app,
    data: {
      version: dataVersion,
      patch: manifest.patch,
      manifestUrl: '/data-files/manifest.json',
      fileCount: rows.length,
      size: total,
    },
  };
  await fs.writeFile(path.join(out, 'releases', 'release.json'), JSON.stringify(release, null, 1), 'utf8');

  const tar = path.join(out, 'data-files.tar.gz');
  const r = spawnSync('tar', ['-czf', tar, '-C', path.join(out, 'data-files'), 'data'], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('data tar 打包失败');

  console.log('发布包生成完成：' + out);
  console.log('  软件版本 ' + version + ' · 数据文件 ' + rows.length + ' 个 · ' + (total / 1048576).toFixed(1) + ' MB');
  console.log('  上传清单：');
  console.log('    releases/release.json');
  console.log('    releases/' + path.basename(packages[0].file));
  console.log('    releases/' + path.basename(packages[1].file));
  console.log('    releases/' + path.basename(coreZip));
  console.log('    data-files/manifest.json');
  console.log('    data-files.tar.gz');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

