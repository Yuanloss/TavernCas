import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import fsSync from 'node:fs';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

let SEA = false;
try { SEA = createRequire(process.execPath)('node:sea').isSea(); } catch {}

function devRoot() {
  return path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
}

const HERE = SEA ? path.dirname(process.execPath) : devRoot();
const ROOT = process.env.TAVERNCAS_ROOT || HERE;
const WEB = path.join(ROOT, 'web');
const DATA = process.env.TAVERNCAS_DATA || path.join(ROOT, 'data');
const PORT = Number(process.env.TAVERNCAS_PORT || 5178);
const OPEN = !process.argv.includes('--no-browser') && !process.env.TAVERNCAS_NO_OPEN;

import { diffSnapshots, readJson as libReadJson, norm as libNorm } from './lib/cards.mjs';

const panel = { ids: [], index: 0, gold: false };

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };

let hsCache = null;

async function hsIndex() {
  if (hsCache) return hsCache;
  const raw = await libReadJson(path.join(DATA, 'meta', 'hsjson-latest.json'), []);
  const map = new Map();
  for (const c of raw) {
    if (!c || !c.name) continue;
    if (!map.has(c.name)) map.set(c.name, c);
  }
  hsCache = map;
  return map;
}

async function readJsonSafe(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return fallback; }
}

async function loadCards(version) {
  return readJsonSafe(path.join(DATA, 'snapshots', 'v' + version, 'cards.json'), []);
}

function matchesMechanism(card, mech) {
  if (mech.cardTypes && mech.cardTypes.includes(card.type)) return true;
  if (mech.keywordId && (card.keywordIds || []).map(Number).includes(Number(mech.keywordId))) return true;
  const hay = (card.name || '') + ' ' + (card.text || '');
  return (mech.aliases || []).some((a) => hay.includes(a));
}

function dedupeByName(cards) {
  const seen = new Set();
  return cards.filter((c) => (seen.has(c.name) ? false : seen.add(c.name)));
}

async function mechanicsReport(version) {
  const mechanics = await readJsonSafe(path.join(DATA, 'meta', 'mechanics.json'), []);
  const snapshots = await listSnapshots();
  const current = snapshots.find((s) => s.version === version);
  const older = snapshots
    .filter((s) => !current || new Date(s.fetchedAt) < new Date(current.fetchedAt))
    .sort((a, b) => new Date(b.fetchedAt) - new Date(a.fetchedAt))[0];
  const cards = await loadCards(version);
  const baseCards = older ? await loadCards(older.version) : [];
  const baseIds = new Set(baseCards.map((c) => c.id));
  const out = mechanics.map((m) => {
    const hit = cards.filter((c) => matchesMechanism(c, m));
    return {
      ...m,
      count: hit.length,
      newCount: hit.filter((c) => !baseIds.has(c.id)).length,
      cards: dedupeByName(hit).slice(0, 24).map((c) => ({ id: c.id, name: c.name, tier: c.tier, type: c.type })),
      baseVersion: older ? older.version : null,
    };
  });
  return { version, baseVersion: older ? older.version : null, mechanics: out };
}

const updateState = { running: false, startedAt: null, finishedAt: null, ok: null, log: [] };

const UPDATE_CONFIG = path.join(DATA, 'meta', 'update-config.json');

async function readUpdateConfig() {
  const cfg = await libReadJson(UPDATE_CONFIG, {});
  return { baseUrl: (cfg.baseUrl || '').replace(/\/+$/, ''), channel: cfg.channel || 'stable' };
}

const DEFAULT_UPDATE_BASE = 'https://58.87.104.12:8443';
const CLOUD_CERT = path.join(ROOT, 'cloud-cert.pem');
const updateSync = {
  running: false,
  phase: 'idle',
  done: 0,
  total: 0,
  message: '',
  ok: null,
  error: '',
  log: [],
  appPath: '',
  version: '',
  installKind: '',
};

function syncLog(line) {
  updateSync.log.push(String(line).slice(0, 300));
  if (updateSync.log.length > 80) updateSync.log.shift();
  updateSync.message = String(line).slice(0, 300);
}

async function updateBase() {
  const cfg = await readUpdateConfig();
  return cfg.baseUrl || DEFAULT_UPDATE_BASE;
}

function remoteUrl(base, rel) {
  return base + '/' + String(rel || '').replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/');
}

async function remoteJson(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      { ca: fsSync.readFileSync(CLOUD_CERT), timeout: 30000, headers: { 'User-Agent': 'TavernCas-Update' } },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error('更新服务器返回 ' + res.statusCode));
          return;
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (body += c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch {
            reject(new Error('更新服务器返回格式错误'));
          }
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('更新服务器超时')));
    req.on('error', reject);
  });
}

async function remoteDownload(url, dest) {
  await fs.mkdir(path.dirname(dest), { recursive: true });
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      { ca: fsSync.readFileSync(CLOUD_CERT), timeout: 60000, headers: { 'User-Agent': 'TavernCas-Update' } },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error('下载失败 ' + res.statusCode + ' ' + path.basename(dest)));
          return;
        }
        const hash = crypto.createHash('sha256');
        let size = 0;
        const ws = fsSync.createWriteStream(dest);
        res.on('data', (b) => {
          hash.update(b);
          size += b.length;
        });
        res.pipe(ws);
        ws.on('finish', () => resolve({ size, sha256: hash.digest('hex') }));
        ws.on('error', reject);
        res.on('error', reject);
      }
    );
    req.on('timeout', () => req.destroy(new Error('下载超时：' + path.basename(dest))));
    req.on('error', reject);
  });
}

async function localVersions() {
  const pkg = await fs.readFile(path.join(ROOT, 'package.json'), 'utf8').then(JSON.parse).catch(() => ({}));
  const cur = await libReadJson(path.join(DATA, 'current.json'), { dataVersion: 1 });
  return { app: pkg.version || '0.0.0', data: Number(cur.dataVersion) || 1 };
}

async function checkRemoteUpdate() {
  const base = await updateBase();
  const local = await localVersions();
  const data = await remoteJson(
    base + '/api/update/check?app=' + encodeURIComponent(local.app) + '&data=' + encodeURIComponent(local.data)
  );
  return { base, local, ...data };
}

async function syncDataFromServer() {
  if (updateSync.running) return;
  updateSync.running = true;
  updateSync.phase = 'data';
  updateSync.done = 0;
  updateSync.total = 0;
  updateSync.ok = null;
  updateSync.error = '';
  updateSync.appPath = '';
  updateSync.log = [];
  syncLog('开始同步数据…');
  try {
    const base = await updateBase();
    const rel = await remoteJson(base + '/api/update/release');
    const release = rel.release || {};
    const manifestPath = release.data?.manifestUrl || '/data-files/manifest.json';
    const manifest = await remoteJson(remoteUrl(base, manifestPath));
    const files = Array.isArray(manifest.files) ? manifest.files : [];
    updateSync.total = files.length;
    syncLog(`服务器数据 v${release.data?.version ?? manifest.version ?? '?'} · ${files.length} 个文件`);

    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const backupRoot = path.join(DATA, '.backup-update-' + stamp);
    let changed = 0;
    for (const item of files) {
      const relPath = String(item.path || '').replace(/^\/+/, '');
      if (!relPath.startsWith('data/')) {
        updateSync.done += 1;
        continue;
      }
      const localPath = path.join(ROOT, relPath.split('/').join(path.sep));
      let needs = true;
      const stat = await fs.stat(localPath).catch(() => null);
      if (stat && stat.size === item.size) {
        const hash = await fileSha256(localPath);
        needs = hash !== item.sha256;
      }
      if (needs) {
        const tmp = localPath + '.update-tmp';
        await fs.mkdir(path.dirname(localPath), { recursive: true });
        const got = await remoteDownload(remoteUrl(base, '/data-files/' + relPath), tmp);
        if (item.size && got.size !== item.size) throw new Error('大小不符：' + relPath);
        if (item.sha256 && got.sha256 !== item.sha256) throw new Error('校验失败：' + relPath);
        if (stat) {
          const backup = path.join(backupRoot, relPath.split('/').join(path.sep));
          await fs.mkdir(path.dirname(backup), { recursive: true });
          await fs.copyFile(localPath, backup).catch(() => undefined);
        }
        await fs.rename(tmp, localPath);
        changed += 1;
      }
      updateSync.done += 1;
      if (updateSync.done % 25 === 0 || updateSync.done === files.length) {
        syncLog(`数据 ${updateSync.done}/${files.length}`);
      }
    }

    if (release.data?.version) {
      await fs.writeFile(
        path.join(DATA, 'current.json'),
        JSON.stringify({ dataVersion: Number(release.data.version) }, null, 1),
        'utf8'
      );
    }
    updateSync.ok = true;
    updateSync.phase = 'done';
    syncLog(`数据同步完成，更新 ${changed} 个文件`);
  } catch (e) {
    updateSync.ok = false;
    updateSync.phase = 'error';
    updateSync.error = e instanceof Error ? e.message : String(e);
    syncLog('ERR ' + updateSync.error);
  } finally {
    updateSync.running = false;
  }
}

async function downloadAppPackage(kind) {
  if (updateSync.running) return;
  updateSync.running = true;
  updateSync.phase = 'app';
  updateSync.done = 0;
  updateSync.total = 1;
  updateSync.ok = null;
  updateSync.error = '';
  updateSync.appPath = '';
  updateSync.installKind = '';
  updateSync.log = [];
  syncLog('检查软件版本…');
  try {
    const base = await updateBase();
    const rel = await remoteJson(base + '/api/update/release');
    const app = rel.release?.app || {};
    let installKind = kind;
    let info = kind === 'core' ? app.core : kind === 'standalone' ? app.standalone : app.desktop;
    if (!info && kind === 'core') {
      info = app.desktop;
      installKind = 'desktop';
    }
    if (!info || !info.url) throw new Error('服务器没有提供该软件包');
    const ext = path.extname(new URL(info.url, base).pathname) || '.zip';
    const dest = path.join(ROOT, 'updates', `TavernCas-${info.version || app.version}-${installKind}${ext}`);
    syncLog(`下载 ${info.url}`);
    const got = await remoteDownload(new URL(info.url, base).toString(), dest);
    if (info.size && got.size !== info.size) throw new Error('软件包大小不符');
    if (info.sha256 && got.sha256 !== info.sha256) throw new Error('软件包校验失败');
    updateSync.appPath = dest;
    updateSync.installKind = installKind;
    updateSync.version = info.version || app.version || '';
    updateSync.done = 1;
    updateSync.ok = true;
    updateSync.phase = 'done';
    syncLog('软件包下载并校验完成');
  } catch (e) {
    updateSync.ok = false;
    updateSync.phase = 'error';
    updateSync.error = e instanceof Error ? e.message : String(e);
    syncLog('ERR ' + updateSync.error);
  } finally {
    updateSync.running = false;
  }
}

async function fileSha256(file) {
  const buf = await fs.readFile(file);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function localDataFiles() {
  const out = [];
  const roots = ['data/images', 'data/meta', 'data/snapshots'];
  for (const rel of roots) {
    const dir = path.join(ROOT, rel);
    let names = [];
    try { names = await fs.readdir(dir, { recursive: true }); } catch { continue; }
    for (const name of names) {
      const full = path.join(dir, name);
      const stat = await fs.stat(full).catch(() => null);
      if (!stat || !stat.isFile()) continue;
      out.push({ path: path.join(rel, name).split(path.sep).join('/'), size: stat.size });
    }
  }
  return out;
}

// 只比对「远端有的文件」的缺失与哈希，避免把构建缓存也算进差异
async function remoteDiff(manifest) {
  const files = (manifest && manifest.data && manifest.data.files) || [];
  const missing = [];
  const corrupt = [];
  for (const item of files) {
    const full = path.join(ROOT, item.path.split('/').join(path.sep));
    const stat = await fs.stat(full).catch(() => null);
    if (!stat) { missing.push(item.path); continue; }
    if (item.sha256 && stat.size !== item.size) { corrupt.push(item.path); continue; }
  }
  return { missing, corrupt };
}

function pushUpdateLog(line) {
  updateState.log.push(String(line).slice(0, 400));
  if (updateState.log.length > 40) updateState.log.shift();
}

function runUpdate() {
  if (updateState.running) return updateState;
  updateState.running = true;
  updateState.ok = null;
  updateState.startedAt = new Date().toISOString();
  updateState.finishedAt = null;
  updateState.log = [];
  pushUpdateLog('开始更新…');

  const isElectron = Boolean(process.versions && process.versions.electron);
  const args = SEA ? ['fetch'] : [path.join(ROOT, 'tools', 'fetch.mjs')];
  const env = { ...process.env };
  if (isElectron) env.ELECTRON_RUN_AS_NODE = '1';
  const child = spawn(process.execPath, args, { cwd: ROOT, env });
  child.stdout.on('data', (b) => String(b).split(/\r?\n/).filter(Boolean).forEach(pushUpdateLog));
  child.stderr.on('data', (b) => String(b).split(/\r?\n/).filter(Boolean).forEach((l) => pushUpdateLog('ERR ' + l)));
  child.on('close', (code) => {
    updateState.running = false;
    updateState.ok = code === 0;
    updateState.finishedAt = new Date().toISOString();
    pushUpdateLog(code === 0 ? '更新完成' : '更新失败，退出码 ' + code);
    log('数据更新结束，退出码 ' + code);
  });
  return updateState;
}

async function buildLists(url) {
  const snaps = await listSnapshots();
  const byTime = [...snaps].sort((a, b) => new Date(b.fetchedAt) - new Date(a.fetchedAt));
  const wanted = Number(url.searchParams.get('v'));
  const version = (wanted && byTime.find((s) => s.version === wanted)) ? wanted : (byTime[0] ? byTime[0].version : 1);
  const idx = byTime.findIndex((s) => s.version === version);
  const base = idx >= 0 ? byTime[idx + 1] : null;
  const older = idx >= 0 ? byTime[idx + 2] : null;

  const current = await loadCards(version);
  const baseCards = base ? await loadCards(base.version) : [];
  const olderCards = older ? await loadCards(older.version) : [];
  const diff = diffSnapshots(current, baseCards, olderCards);

  // 官方接口只给当前卡池，diff 判不出「本次移除/回归」；用公告/社区数据补齐
  const patchData = await libReadJson(path.join(DATA, 'meta', 'community-37.2.2.json'), {});
  const removedIndex = await libReadJson(path.join(DATA, 'meta', 'removed-index.json'), []);
  const removedRows = Array.isArray(removedIndex) ? removedIndex : [];
  const hs = await hsIndex();
  if (removedRows.length) {
    diff.removed = removedRows.map((r) => {
      const meta = hs.get(r.name) || {};
      return {
        id: r.dbfId,
        name: r.name,
        type: r.type === 'MINION' ? '随从' : (meta.type || ''),
        tier: r.tier ?? meta.techLevel ?? 0,
        attack: meta.attack ?? null,
        health: meta.health ?? null,
        text: meta.text || '',
        minionTypeId: 0,
        keywordIds: [],
        childIds: [],
        removedSection: r.section,
      };
    });
  }
  const overrides = await libReadJson(path.join(DATA, 'meta', 'overrides-37.2.2.json'), {});
  const returningIds = new Set(Object.entries(overrides)
    .filter(([, v]) => v && (v.isReturning === true || (typeof v.status === 'string' && v.status.includes('回归'))))
    .map(([id]) => Number(id)));
  if (returningIds.size) {
    diff.returning = current.filter((c) => returningIds.has(Number(c.id)));
  }

  const compact = (c) => ({ id: c.id, name: c.name, type: c.type, tier: c.tier, attack: c.attack, health: c.health, text: c.text, minionTypeId: c.minionTypeId });
  return {
    version,
    baseVersion: base ? base.version : null,
    olderVersion: older ? older.version : null,
    basePoolRestricted: Boolean(base && base.poolRestricted),
    hasBase: Boolean(base),
    counts: {
      added: diff.added.length,
      adjusted: diff.adjusted.length,
      removed: diff.removed.length,
      returning: diff.returning.length,
    },
    added: diff.added.map(compact),
    adjusted: diff.adjusted,
    removed: diff.removed.map(compact),
    returning: diff.returning.map(compact),
  };
}

function buildScript({ kind, label, cards, adjustedById, notes, season, patch }) {
  const lines = [];
  lines.push('# TavernCas · ' + label + (season ? ' · ' + season : '') + (patch ? ' · ' + patch : ''));
  lines.push('');
  lines.push('共 ' + cards.length + ' 张');
  lines.push('');
  for (const c of cards) {
    const meta = c.type + (c.tier > 0 ? ' · ' + c.tier + '星' : '') + ' · ' + libNorm(c.attack) + '/' + libNorm(c.health);
    lines.push('## ' + c.name + '（' + meta + '）');
    const note = notes[String(c.id)];
    if (note && (note.rating || note.text)) {
      const RATING_LABEL = { S: '夯', A: '顶级', B: '人上人', C: 'NPC', D: '拉完了' };
      const label = RATING_LABEL[note.rating] ? note.rating + ' · ' + RATING_LABEL[note.rating] : (note.rating || '—');
      lines.push('- 我的评级：' + label);
      if (note.text) lines.push('- 点评：' + note.text);
    }
    if (c.text) lines.push('- 原文：' + c.text);
    const change = adjustedById?.get(c.id);
    if (change) {
      const b = change.before, a = change.after;
      if (b.attack !== a.attack || b.health !== a.health) lines.push('- 属性：' + b.attack + '/' + b.health + ' → ' + a.attack + '/' + a.health);
      if (b.tier !== a.tier) lines.push('- 星级：' + (b.tier || '—') + ' → ' + (a.tier || '—'));
      if (b.text !== a.text) {
        lines.push('- 旧文本：' + b.text);
        lines.push('- 新文本：' + a.text);
      }
    }
    lines.push('');
  }
  return lines.join(String.fromCharCode(10));
}

function buildOverview({ label, cards }) {
  const items = cards.map((c) => '<figure><img src="cards/' + c.id + '-n.webp" onerror="this.src=\'cards/' + c.id + '-n.png\'" alt=""><figcaption>' + c.name + '</figcaption></figure>').join('');
  return '<!doctype html><meta charset="utf-8"><title>' + label + '</title>' +
    '<style>body{margin:0;background:#0e1014;color:#e8eaed;font:14px/1.5 "Microsoft YaHei UI",sans-serif;padding:24px}' +
    'h1{font-size:22px;margin:0 0 4px}p{color:#8b93a1;margin:0 0 20px}' +
    '.grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(140px,1fr))}' +
    'figure{margin:0;background:#161a21;border:1px solid #262c37;border-radius:10px;padding:8px}' +
    'img{width:100%;display:block;border-radius:6px}figcaption{font-size:12px;color:#8b93a1;text-align:center;margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}</style>' +
    '<h1>' + label + '</h1><p>共 ' + cards.length + ' 张 · 直接截图即可当封面/开场</p>' +
    '<div class="grid">' + items + '</div>';
}

async function handleExport(req, res, url) {
  const kind = url.searchParams.get('kind') || 'added';
  const format = url.searchParams.get('format') || 'md';
  const lists = await buildLists(url);
  const notes = await libReadJson(path.join(DATA, 'meta', 'notes.json'), {});
  const labels = { added: '新增清单', adjusted: '调整清单', removed: '移除清单', returning: '回归清单' };
  const label = labels[kind] || kind;

  let cards;
  if (kind === 'adjusted') {
    const byId = new Map((await loadCards(lists.version)).map((c) => [c.id, c]));
    cards = lists.adjusted.map((a) => byId.get(a.id)).filter(Boolean);
  } else {
    cards = lists[kind] || [];
  }
  const wantedIds = (url.searchParams.get('ids') || '').split(',').map(Number).filter(Boolean);
  if (wantedIds.length) {
    const keep = new Set(wantedIds);
    cards = cards.filter((c) => keep.has(c.id));
    if (kind === 'adjusted') lists.adjusted = lists.adjusted.filter((a) => keep.has(a.id));
  }

  const cards2 = await loadCards(lists.version);
  const meta = (await listSnapshots()).find((s) => s.version === lists.version) || {};
  const adjustedById = new Map((lists.adjusted || []).map((a) => [a.id, a]));
  const md = buildScript({ kind, label, cards, adjustedById, notes, season: meta.season, patch: meta.patch });

  if (format === 'md') {
    res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8', 'Content-Disposition': 'attachment; filename="taverncas-' + kind + '.md"' });
    return res.end(md);
  }

  const stage = path.join(DATA, '.tmp', 'export-' + kind);
  await fs.rm(stage, { recursive: true, force: true });
  await fs.mkdir(path.join(stage, 'cards'), { recursive: true });
  await fs.writeFile(path.join(stage, 'script.md'), md, 'utf8');
  await fs.writeFile(path.join(stage, '00-overview.html'), buildOverview({ label, cards }), 'utf8');
  await fs.writeFile(path.join(stage, 'playlist.json'), JSON.stringify({ version: lists.version, kind, ids: cards.map((c) => c.id) }, null, 2), 'utf8');
  for (const c of cards) {
    for (const suffix of ['-n', '-g']) {
      for (const ext of ['.webp', '.png']) {
        try {
          await fs.copyFile(path.join(DATA, 'images', c.id + suffix + ext), path.join(stage, 'cards', c.id + suffix + ext));
          break;
        } catch {}
      }
    }
  }
  const zipPath = stage + '.zip';
  await fs.rm(zipPath, { force: true });
  const cmd = "Compress-Archive -Path '" + path.join(stage, '*') + "' -DestinationPath '" + zipPath + "' -CompressionLevel Optimal -Force";
  const out = spawnSync('pwsh', ['-NoProfile', '-Command', cmd], { stdio: 'ignore' });
  if (out.status !== 0) return send(res, 500, '{"error":"zip failed"}');
  const buf = await fs.readFile(zipPath);
  await fs.rm(stage, { recursive: true, force: true });
  await fs.rm(zipPath, { force: true });
  res.writeHead(200, {
    'Content-Type': 'application/zip',
    'Content-Disposition': 'attachment; filename="taverncas-' + kind + '.zip"',
    'Content-Length': buf.length,
  });
  return res.end(buf);
}

async function listSnapshots() {
  const dir = path.join(DATA, 'snapshots');
  const names = await fs.readdir(dir).catch(() => []);
  const out = [];
  for (const name of names.filter((n) => /^v\d+$/.test(n))) {
    try {
      const manifest = JSON.parse(await fs.readFile(path.join(dir, name, 'manifest.json'), 'utf8'));
      out.push({ ...manifest, version: Number(name.slice(1)) });
    } catch {}
  }
  return out.sort((a, b) => b.version - a.version);
}

function send(res, status, body, type) {
  res.writeHead(status, { 'Content-Type': type || 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
}

async function panelState() {
  const id = panel.ids[panel.index] ?? null;
  return { index: panel.index, total: panel.ids.length, gold: panel.gold, id };
}

async function handler(req, res) {
  const url = new URL(req.url, 'http://127.0.0.1');
  const p = decodeURIComponent(url.pathname);

  if (p.startsWith('/api/panel/')) {
    const action = p.slice('/api/panel/'.length);
    if (action === 'state' && req.method === 'GET') return send(res, 200, JSON.stringify(await panelState()));
    const body = req.method === 'POST' ? await readBody(req) : {};
    if (action === 'set') {
      panel.ids = Array.isArray(body.ids) ? body.ids.map(Number).filter(Boolean) : [];
      panel.index = 0;
      panel.gold = false;
    } else if (action === 'ids') {
      panel.ids = Array.isArray(body.ids) ? body.ids.map(Number).filter(Boolean) : [];
      panel.index = Math.max(0, Math.min(panel.ids.length - 1, Number(body.index) || 0));
      panel.gold = false;
    } else if (action === 'step') {
      const total = panel.ids.length;
      if (total) panel.index = (panel.index + (Number(body.delta) || 1) + total) % total;
    } else if (action === 'gold') {
      panel.gold = Boolean(body.value);
    } else if (action === 'toggle-gold') {
      panel.gold = !panel.gold;
    }
    return send(res, 200, JSON.stringify(await panelState()));
  }

  if (p === '/api/update/check') {
    try {
      const result = await checkRemoteUpdate();
      return send(res, 200, JSON.stringify({ ok: true, ...result }));
    } catch (e) {
      return send(res, 502, JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e) }));
    }
  }
  if (p === '/api/update/status') {
    return send(res, 200, JSON.stringify({ ok: true, ...updateSync }));
  }
  if (p === '/api/update/data' && req.method === 'POST') {
    if (updateSync.running) return send(res, 409, JSON.stringify({ ok: false, error: '已有更新任务在进行' }));
    syncDataFromServer();
    return send(res, 200, JSON.stringify({ ok: true }));
  }
  if (p === '/api/update/app' && req.method === 'POST') {
    if (updateSync.running) return send(res, 409, JSON.stringify({ ok: false, error: '已有更新任务在进行' }));
    const body = await readBody(req);
    const kind = body.kind === 'core' ? 'core' : body.kind === 'standalone' ? 'standalone' : 'desktop';
    downloadAppPackage(kind);
    return send(res, 200, JSON.stringify({ ok: true }));
  }

  if (p === '/api/update') {
    if (req.method === 'POST') { runUpdate(); return send(res, 200, JSON.stringify(updateState)); }
    return send(res, 200, JSON.stringify(updateState));
  }

  if (p === '/api/about') {
    const pkg = await libReadJson(path.join(ROOT, 'package.json'), {});
    const snaps = await listSnapshots();
    const latest = [...snaps].sort((a, b) => new Date(b.fetchedAt || 0) - new Date(a.fetchedAt || 0))[0] || null;
    const pool = await libReadJson(path.join(DATA, 'meta', 'pool-index.json'), { timewarp: [], buddy: [] });
    let imgCount = 0;
    try {
      imgCount = (await fs.readdir(path.join(DATA, 'images'))).filter((f) => f.endsWith('.webp')).length;
    } catch {}
    const info = {
      name: 'TavernCas',
      version: pkg.version || '0.1.0',
      author: 'Yuanloss',
      node: process.versions.node,
      electron: process.versions.electron || null,
      chrome: process.versions.chrome || null,
      platform: process.platform + ' ' + process.arch,
      root: ROOT,
      dataVersion: (await libReadJson(path.join(DATA, 'current.json'), {})).dataVersion
        || (latest ? latest.version : null),
      stats: {
        cards: latest ? latest.cardCount : 0,
        images: imgCount,
        timewarp: (pool.timewarp || []).length,
        buddy: (pool.buddy || []).length,
        snapshots: snaps.length,
        patch: latest ? latest.patch || '' : '',
        season: latest ? latest.season || '' : '',
        fetchedAt: latest ? latest.fetchedAt || '' : '',
      },
    };
    return send(res, 200, JSON.stringify(info));
  }

  if (p === '/api/logs') {
    const tail = Math.min(Number(url.searchParams.get('tail')) || 200, 2000);
    const files = ['logs/serve.log', 'logs/electron.log'];
    const parts = [];
    for (const rel of files) {
      const text = await fs.readFile(path.join(ROOT, rel), 'utf8').catch(() => '');
      if (!text) continue;
      const lines = text.trimEnd().split(/\r?\n/);
      parts.push('=== ' + rel + ' (最后 ' + Math.min(tail, lines.length) + ' 行) ===');
      parts.push(lines.slice(-tail).join('\n'));
    }
    return send(res, 200, JSON.stringify({ text: parts.length ? parts.join('\n\n') : '（暂无日志）' }));
  }

  if (p === '/api/update/config') {
    if (req.method === 'GET') return send(res, 200, JSON.stringify(await readUpdateConfig()));
    const body = await readBody(req);
    const cfg = await readUpdateConfig();
    const next = { baseUrl: String(body.baseUrl ?? cfg.baseUrl).replace(/\/+$/, ''), channel: String(body.channel || cfg.channel) };
    await fs.writeFile(UPDATE_CONFIG, JSON.stringify(next, null, 1), 'utf8');
    return send(res, 200, JSON.stringify(next));
  }

  if (p === '/api/update/remote') {
    const cfg = await readUpdateConfig();
    if (!cfg.baseUrl) return send(res, 200, JSON.stringify({ configured: false }));
    let manifest;
    try {
      const res2 = await fetch(cfg.baseUrl + '/manifest.json', { headers: { 'User-Agent': 'TavernCas' } });
      if (!res2.ok) throw new Error('HTTP ' + res2.status);
      manifest = await res2.json();
    } catch (e) {
      return send(res, 200, JSON.stringify({ configured: true, error: String(e.message || e) }));
    }
    const local = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));
    const diff = await remoteDiff(manifest);
  const files = (manifest && manifest.data && manifest.data.files) || [];
    const remoteApp = (manifest.app && manifest.app.version) || '';
    return send(res, 200, JSON.stringify({
      configured: true,
      app: {
        local: local.version,
        remote: remoteApp,
        outdated: Boolean(remoteApp && remoteApp !== local.version),
        url: (manifest.app && manifest.app.url) || '',
        notes: (manifest.app && manifest.app.notes) || '',
      },
      data: {
        remoteVersion: (manifest.data && manifest.data.version) || null,
        patch: (manifest.data && manifest.data.patch) || '',
        generatedAt: (manifest.data && manifest.data.generatedAt) || '',
        totalFiles: ((manifest.data && manifest.data.files) || []).length,
        missing: diff.missing,
        corrupt: diff.corrupt,
        missingItems: (files || []).filter((f) => diff.missing.includes(f.path) || diff.corrupt.includes(f.path)),
        corruptItems: (files || []).filter((f) => diff.corrupt.includes(f.path)),
      },
    }));
  }

  if (p === '/api/update/pull') {
    const cfg = await readUpdateConfig();
    const body = await readBody(req);
    const want = Array.isArray(body.files) ? body.files.slice(0, 500) : [];
    if (!cfg.baseUrl) return send(res, 400, JSON.stringify({ error: '未配置更新服务器' }));
    const results = [];
    for (const item of want) {
      const rel = String(item.path || '');
      if (!rel.startsWith('data/')) { results.push({ path: rel, ok: false, error: '路径不允许' }); continue; }
      try {
        const res3 = await fetch(cfg.baseUrl + '/files/' + rel, { headers: { 'User-Agent': 'TavernCas' } });
        if (!res3.ok) throw new Error('HTTP ' + res3.status);
        const buf = Buffer.from(await res3.arrayBuffer());
        if (item.sha256) {
          const got = crypto.createHash('sha256').update(buf).digest('hex');
          if (got !== item.sha256) throw new Error('sha256 不匹配');
        }
        const full = path.join(ROOT, rel.split('/').join(path.sep));
        await fs.mkdir(path.dirname(full), { recursive: true });
        await fs.writeFile(full, buf);
        results.push({ path: rel, ok: true, bytes: buf.length });
      } catch (e) {
        results.push({ path: rel, ok: false, error: String(e.message || e) });
      }
    }
    log('远端补下 ' + results.filter((r) => r.ok).length + '/' + results.length + ' 个文件');
    return send(res, 200, JSON.stringify({ ok: true, results }));
  }

  if (p === '/api/import') {
    if (req.method !== 'POST') {
      const ov = await libReadJson(path.join(DATA, 'meta', 'overrides-37.2.2.json'), {});
      const custom = await libReadJson(path.join(DATA, 'meta', 'custom.json'), {});
      return send(res, 200, JSON.stringify({
        overrides: Object.keys(ov).length,
        customCards: Object.keys(custom.cards || {}).length,
        lastImport: custom.importedAt || null,
      }));
    }
    const body = await readBody(req);
    const mode = body.mode === 'cards' ? 'cards' : 'overrides';
    if (mode === 'overrides') {
      const file = path.join(DATA, 'meta', 'overrides-37.2.2.json');
      const current = await libReadJson(file, {});
      const incoming = body.payload && typeof body.payload === 'object' ? body.payload : {};
      let count = 0;
      for (const [id, val] of Object.entries(incoming)) {
        if (!/^\d+$/.test(String(id)) || !val || typeof val !== 'object') continue;
        current[id] = { ...(current[id] || {}), ...val, source: val.source || 'manual' };
        count++;
      }
      await fs.writeFile(file, JSON.stringify(current, null, 1), 'utf8');
      log('导入 overrides ' + count + ' 条');
      return send(res, 200, JSON.stringify({ ok: true, mode, merged: count, total: Object.keys(current).length }));
    }
    const file = path.join(DATA, 'meta', 'custom.json');
    const current = await libReadJson(file, { cards: {} });
    current.cards = current.cards || {};
    const incoming = (body.payload && body.payload.cards) || body.payload || {};
    let count = 0;
    for (const [id, val] of Object.entries(incoming)) {
      if (!val || typeof val !== 'object') continue;
      current.cards[String(id)] = { ...(current.cards[String(id)] || {}), ...val, source: val.source || 'manual' };
      count++;
    }
    current.importedAt = new Date().toISOString();
    await fs.writeFile(file, JSON.stringify(current, null, 1), 'utf8');
    log('导入自定义卡牌 ' + count + ' 条');
    return send(res, 200, JSON.stringify({ ok: true, mode, merged: count, total: Object.keys(current.cards).length }));
  }

  if (p === '/api/pool') {
    const pool = await libReadJson(path.join(DATA, 'meta', 'pool-index.json'), { timewarp: [], buddy: [] });
    return send(res, 200, JSON.stringify(pool));
  }

  if (p === '/api/changed-cards') {
    const data = await libReadJson(path.join(DATA, 'meta', 'changed-cards-37.2.2.json'), { cards: [] });
    return send(res, 200, JSON.stringify(data));
  }

  if (p === '/api/changes') {
    const changes = await libReadJson(path.join(DATA, 'meta', 'changes-37.2.2.json'), { entries: [] });
    return send(res, 200, JSON.stringify(changes));
  }

  if (p === '/api/overrides') {
    return send(res, 200, await fs.readFile(path.join(DATA, 'meta', 'overrides-37.2.2.json'), 'utf8').catch(() => '{}'));
  }

  if (p === '/api/heroes') {
    return send(res, 200, await fs.readFile(path.join(DATA, 'meta', 'hero-extras.json'), 'utf8').catch(() => '{}'));
  }

  if (p === '/api/hsbg') {
    const data = await libReadJson(path.join(DATA, 'meta', 'hsbg-37.2.2.json'), null);
    if (!data) return send(res, 404, '{"error":"hsbg data not found"}');
    return send(res, 200, JSON.stringify(data));
  }

  if (p === '/api/patch') {
    const patchFile = path.join(DATA, 'meta', 'community-37.2.2.json');
    const data = await libReadJson(patchFile, {});    const cards = data.cards || {};
    const hs = await hsIndex();
    const removedIndex = await libReadJson(path.join(DATA, 'meta', 'removed-index.json'), []);
    const removedById = new Map((Array.isArray(removedIndex) ? removedIndex : []).map((r) => [r.name, r]));
    const removedCards = [];
    for (const section of data.sections || []) {
      if (!/移除/.test(section.title)) continue;
      for (const name of section.names || []) {
        const meta = hs.get(name);
        const ri = removedById.get(name) || {};
        removedCards.push({
          name,
          section: section.title,
          dbfId: ri.dbfId || (meta ? meta.dbfId : null),
          hsId: ri.hsId || (meta ? meta.id : null),
          tier: ri.tier ?? (meta ? (meta.techLevel || null) : null),
          attack: ri.attack ?? (meta ? (meta.attack ?? null) : null),
          health: ri.health ?? (meta ? (meta.health ?? null) : null),
          minionTypeId: ri.minionTypeId || 0,
          minionTypeIds: ri.minionTypeIds || (ri.minionTypeId ? [ri.minionTypeId] : [0]),
          text: ri.text || (meta ? (meta.text || '') : ''),
          kind: ri.type || (meta ? meta.type : null),
        });
      }
    }
    return send(res, 200, JSON.stringify({
      patch: data.patch || '',
      launch: data.launch || '',
      status: data.status || '',
      reviewed: data.reviewed || '',
      source: data.source || '',
      scope: data.scope || '',
      overview: data.overview || [],
      sections: data.sections || [],
      cardCount: Object.keys(cards).length,
      removedCount: removedCards.length,
      removed: removedCards,
    }));
  }

  if (p === '/api/lists') {
    if (!url.searchParams.get('v')) {
      const fixed = await libReadJson(path.join(DATA, 'meta', 'lists-37.2.2.json'), null);
      if (fixed) return send(res, 200, JSON.stringify(fixed));
    }
    return send(res, 200, JSON.stringify(await buildLists(url)));
  }

  if (p === '/api/export') {
    return handleExport(req, res, url);
  }

  if (p === '/api/mechanics') {
    const snaps = await listSnapshots();
    const newest = [...snaps].sort((a, b) => new Date(b.fetchedAt) - new Date(a.fetchedAt))[0];
    const v = Number(url.searchParams.get('v')) || (newest ? newest.version : 1);
    return send(res, 200, JSON.stringify(await mechanicsReport(v)));
  }

  if (p === '/api/notes') {
    const file = path.join(DATA, 'meta', 'notes.json');
    if (req.method === 'GET') return send(res, 200, JSON.stringify(await readJsonSafe(file, {})));
    const body = await readBody(req);
    const notes = await readJsonSafe(file, {});
    const id = String(body.id || '');
    if (!id) return send(res, 400, '{"error":"id required"}');
    if (!body.rating && !body.text) delete notes[id];
    else notes[id] = { rating: body.rating || '', text: body.text || '', updatedAt: new Date().toISOString() };
    await fs.writeFile(file, JSON.stringify(notes, null, 1), 'utf8');
    return send(res, 200, JSON.stringify({ ok: true, id, note: notes[id] || null }));
  }

  if (p === '/api/snapshots') return send(res, 200, JSON.stringify(await listSnapshots()));
  if (p === '/api/dicts') {
    try { return send(res, 200, await fs.readFile(path.join(DATA, 'meta', 'dictionaries.json'), 'utf8')); }
    catch { return send(res, 200, '{}'); }
  }
  if (p === '/api/trinket-extras') {
    const data = await libReadJson(path.join(DATA, 'meta', 'trinket-extras.json'), { items: {} });
    return send(res, 200, JSON.stringify(data.items || {}));
  }
  const m = p.match(/^\/api\/cards\/(\d+)$/);
  if (m) {
    try {
      const raw = JSON.parse(await fs.readFile(path.join(DATA, 'snapshots', 'v' + m[1], 'cards.json'), 'utf8'));
      const custom = await libReadJson(path.join(DATA, 'meta', 'custom.json'), { cards: {} });
      const extra = custom.cards || {};
      const merged = raw.map((c) => (extra[String(c.id)] ? { ...c, ...extra[String(c.id)], custom: true } : c));
      for (const [id, val] of Object.entries(extra)) {
        if (!raw.some((c) => String(c.id) === String(id))) merged.push({ id: Number(id), keywordIds: [], childIds: [], ...val, custom: true });
      }
      return send(res, 200, JSON.stringify(merged));
    } catch {
      return send(res, 404, '{"error":"snapshot not found"}');
    }
  }
  let file;
  if (p === '/next' || p === '/next/') file = path.join(WEB, 'next', 'index.html');
  else if (p.startsWith('/next/')) file = path.join(WEB, 'next', p.slice('/next/'.length));
  else if (p.startsWith('/data/')) file = path.join(DATA, p.slice(6));
  else {
    const rel = p === '/' ? 'index.html' : p.replace(/^\/+/, '');
    file = path.extname(rel) ? path.join(WEB, rel) : path.join(WEB, rel + '.html');
  }
  const inside = (dir, f) => {
    const rel = path.relative(dir, f);
    return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel);
  };
  if (!inside(DATA, file) && !inside(WEB, file)) return send(res, 403, 'forbidden', 'text/plain');
  try {
    const buf = await fs.readFile(file);
    return send(res, 200, buf, MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
  } catch {
    return send(res, 404, 'not found', 'text/plain');
  }
}

const EMBEDDED = [
  'web/index.html', 'web/app.js', 'web/style.css', 'web/panel.html', 'web/favicon.ico',
  'web/mechanics.html', 'web/mechanics.js', 'web/lists.html', 'web/lists.js',
  'web/patch.html', 'web/patch.js', 'web/shell.js',
  'cloud-cert.pem',
  'data/meta/dictionaries.json', 'data/meta/seasons.json', 'data/meta/mechanics.json',
];

function materializeEmbedded() {
  if (!SEA) return 0;
  const sea = createRequire(process.execPath)('node:sea');
  let written = 0;
  for (const dir of ['data/snapshots', 'data/images', 'data/meta', 'logs']) {
    try { fsSync.mkdirSync(path.join(ROOT, dir), { recursive: true }); } catch {}
  }
  // 单文件离线版会内嵌一份 manifest（快照 / meta / 全部卡图），首启一次性释放
  const list = EMBEDDED.slice();
  try {
    const man = sea.getAsset('embedded-manifest.json');
    if (man) {
      const arr = JSON.parse(Buffer.from(man).toString('utf8'));
      for (const rel of arr) list.push(rel);
    }
  } catch {}
  const seen = new Set();
  for (const rel of list) {
    if (seen.has(rel)) continue;
    seen.add(rel);
    const dst = path.join(ROOT, rel);
    if (fsSync.existsSync(dst)) continue;
    try {
      const buf = sea.getAsset(rel);
      if (!buf) continue;
      fsSync.mkdirSync(path.dirname(dst), { recursive: true });
      fsSync.writeFileSync(dst, Buffer.from(buf));
      written++;
    } catch {}
  }
  return written;
}

const LOG = path.join(ROOT, 'logs', 'serve.log');

function log(line) {
  const text = '[' + new Date().toLocaleString('zh-CN') + '] ' + line;
  console.log(text);
  try {
    fsSync.mkdirSync(path.dirname(LOG), { recursive: true });
    fsSync.appendFileSync(LOG, text + '\r\n', 'utf8');
  } catch {}
}

function openWindow() {
  const target = 'http://127.0.0.1:' + PORT + '/';
  const edge = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].find((f) => existsSync(f));
  try {
    if (edge) spawn(edge, ['--app=' + target, '--window-size=1440,960'], { detached: true, stdio: 'ignore' }).unref();
    else spawn('cmd', ['/c', 'start', target], { detached: true, stdio: 'ignore' }).unref();
    log('已打开窗口 ' + target);
  } catch (e) {
    log('打开窗口失败：' + e.message);
  }
}

const server = http.createServer((req, res) => {
  handler(req, res).catch((e) => send(res, 500, String(e), 'text/plain'));
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    const isElectron = Boolean(process.versions && process.versions.electron);
    log('端口 ' + PORT + ' 已被占用' + (isElectron ? '（桌面版交由外壳处理）' : '（通常说明已有一个 TavernCas 在跑）'));
    if (isElectron) return;
    if (OPEN) openWindow();
    process.exit(0);
  }
  log('启动失败：' + (err && err.message ? err.message : String(err)));
  process.exit(1);
});

server.listen(PORT, '127.0.0.1', () => {
  const wrote = materializeEmbedded();
  if (wrote) log('首次运行：已释放内嵌文件 ' + wrote + ' 个到 ' + ROOT);
  log('TavernCas 已启动 http://127.0.0.1:' + PORT + '/ · 数据目录 ' + DATA);
  if (OPEN) openWindow();
});


