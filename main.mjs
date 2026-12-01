import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, Menu, shell, screen, ipcMain, Tray, nativeImage } from 'electron';

const here = path.dirname(fileURLToPath(import.meta.url));
const logFile = path.join(here, 'logs', 'electron.log');
function log(msg) {
  try {
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    fs.appendFileSync(logFile, '[' + new Date().toLocaleString('zh-CN') + '] ' + msg + '\r\n', 'utf8');
  } catch {}
}

process.env.TAVERNCAS_ROOT = here;
process.env.TAVERNCAS_NO_OPEN = '1';
const basePort = Number(process.env.TAVERNCAS_PORT || 5178);
let port = basePort;

async function isOurApp(p) {
  try {
    const res = await fetch('http://127.0.0.1:' + p + '/api/snapshots', { signal: AbortSignal.timeout(1200) });
    return res.ok;
  } catch {
    return false;
  }
}

async function portBusy(p) {
  try {
    const res = await fetch('http://127.0.0.1:' + p + '/', { signal: AbortSignal.timeout(800) });
    return res.ok || res.status > 0;
  } catch (e) {
    return false;
  }
}

log('main 启动 · root=' + here + ' basePort=' + basePort + ' electron=' + process.versions.electron);

let needServer = true;
if (await isOurApp(port)) {
  needServer = false;
  log('端口 ' + port + ' 上已有 TavernCas 在运行，直接复用');
} else if (await portBusy(port)) {
  for (let p = basePort + 1; p <= basePort + 20; p += 1) {
    if (!(await portBusy(p))) { port = p; break; }
  }
  log('端口 ' + basePort + ' 被其他程序占用，改用 ' + port);
}

process.env.TAVERNCAS_PORT = String(port);

if (needServer) {
  try {
    await import('./tools/serve.mjs');
    log('server 模块加载完成 · port=' + port);
  } catch (e) {
    log('server 加载失败: ' + (e && e.stack ? e.stack : e));
  }
}

async function waitForServer(timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch('http://127.0.0.1:' + port + '/api/snapshots');
      if (res.ok) return true;
    } catch (e) {}
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

const ORIGIN = 'http://127.0.0.1:' + port + '/';
// 优先加载 Vue 版（/next/），没有构建产物时回退到旧版
let UI_URL = ORIGIN;
try {
  const r = await fetch(ORIGIN + 'next/');
  if (r.ok) UI_URL = ORIGIN + 'next/';
} catch {}
log('UI 入口: ' + UI_URL);

const APP_ID = 'com.taverncas.app';
const ICON = path.join(here, 'icon.ico');

// 云端 API 使用自签证书；按指纹固定（cert pinning），只信任打包进来的这一张
const CLOUD_ORIGIN = 'https://58.87.104.12:8443';
let cloudFingerprint = '';
try {
  cloudFingerprint = new crypto.X509Certificate(fs.readFileSync(path.join(here, 'cloud-cert.pem'))).fingerprint256;
} catch (e) {
  log('云端证书未找到，登录/评分/留言将不可用: ' + e);
}
app.on('certificate-error', (event, webContents, url, error, certificate, callback) => {
  try {
    if (url.startsWith(CLOUD_ORIGIN) && cloudFingerprint) {
      const fp = new crypto.X509Certificate(certificate.data).fingerprint256;
      if (fp === cloudFingerprint) {
        event.preventDefault();
        callback(true);
        return;
      }
      log('云端证书指纹不匹配，已拒绝: ' + url);
    }
  } catch (e) {}
  callback(false);
});

function fitSize(width, height) {
  const work = screen.getPrimaryDisplay().workAreaSize;
  return {
    width: Math.min(width, Math.max(900, work.width - 80)),
    height: Math.min(height, Math.max(600, work.height - 80)),
    small: work.width < 1500 || work.height < 980,
  };
}

function makeWindow(url, width, height) {
  const size = fitSize(width, height);
  const win = new BrowserWindow({
    width: size.width,
    height: size.height,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#efe4cf',
    title: 'TavernCas',
    icon: ICON,
    frame: false,
    titleBarStyle: 'hidden',
    thickFrame: true,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      devTools: false,
      preload: path.join(here, 'preload.cjs'),
    },
  });
  win.setMenuBarVisibility(false);
  win.webContents.on('context-menu', (_event, params) => {
    const items = [];
    if (params.selectionText && params.selectionText.trim()) {
      items.push({ role: 'copy', label: '复制' });
    }
    if (params.isEditable) {
      items.push({ role: 'cut', label: '剪切' });
      items.push({ role: 'paste', label: '粘贴' });
    }
    if (items.length) items.push({ type: 'separator' });
    items.push({ role: 'selectAll', label: '全选' });
    Menu.buildFromTemplate(items).popup({ window: win });
  });
  try { win.setIcon(ICON); } catch {}
  const pushState = () => {
    if (!win.isDestroyed()) win.webContents.send('win:state', { maximized: win.isMaximized() });
  };
  win.on('maximize', pushState);
  win.on('unmaximize', pushState);
  if (url.endsWith('/')) mainWindow = win;
  win.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    win.hide();
    if (tray && !tray.hintShown) {
      tray.hintShown = true;
      try { tray.displayBalloon({ title: 'TavernCas 仍在运行', content: '窗口已收进托盘，点右下角图标可重新打开，右键可退出。' }); } catch {}
    }
  });
  win.webContents.on('did-finish-load', pushState);
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^http:\/\/127\.0\.0\.1:\d+\//.test(url)) makeWindow(url, 980, 780);
    else if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, target) => {
    const base = 'http://127.0.0.1:' + port + '/';
    if (!target.startsWith(base)) {
      event.preventDefault();
      if (/^https?:\/\//.test(target)) shell.openExternal(target);
    }
  });
  win.loadURL(url);
  log('窗口已创建并加载 ' + url);
  return win;
}

let tray = null;
let mainWindow = null;
let quitting = false;

function showMain() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = makeWindow(UI_URL, 1480, 940);
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function trayImage() {
  const candidates = [
    path.join(here, 'icon.ico'),
    path.join(here, '..', 'icon.ico'),
    path.join(here, '..', '..', 'icon.ico'),
    path.join(here, '..', '..', '..', 'icon.ico'),
  ];
  for (const file of candidates) {
    try {
      const img = nativeImage.createFromPath(file);
      if (!img.isEmpty()) return img.resize({ width: 16, height: 16 });
    } catch {}
  }
  return null;
}

function ensureTray() {
  if (tray) return tray;
  const img = trayImage();
  if (!img) {
    log('托盘图标未找到，跳过系统托盘（窗口仍可正常使用）');
    return null;
  }
  tray = new Tray(img);
  tray.setToolTip('TavernCas');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '显示主窗口', click: showMain },
    { label: '打开更新中心', click: () => {
      showMain();
      if (mainWindow) mainWindow.webContents.executeJavaScript("document.getElementById('updateBtn')?.click()").catch(() => {});
    } },
    { label: '切换到夜间 / 日间', click: () => {
      showMain();
      if (mainWindow) mainWindow.webContents.executeJavaScript("document.getElementById('themeBtn')?.click()").catch(() => {});
    } },
    { type: 'separator' },
    { label: '退出 TavernCas', click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on('click', showMain);
  tray.on('double-click', showMain);
  log('托盘图标已创建（右键菜单：显示 / 更新 / 主题 / 退出）');
  return tray;
}

ipcMain.on('win:minimize', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) win.minimize();
});
ipcMain.on('win:toggle-max', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return;
  if (win.isMaximized()) win.unmaximize();
  else win.maximize();
});
ipcMain.on('win:close', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) win.close();
});

ipcMain.handle('update:install', async (_event, payload) => {
  const pkg = String(payload?.packagePath || '');
  const kind = payload?.kind === 'core' ? 'core' : payload?.kind === 'standalone' ? 'standalone' : 'desktop';
  if (!pkg || !fs.existsSync(pkg)) throw new Error('更新包不存在');
  const appRoot = path.dirname(process.execPath);
  // core 只覆盖 resources/app（web/主进程/工具），保留 data
  const targetRoot = kind === 'core' ? path.join(appRoot, 'resources', 'app') : appRoot;
  const updates = path.join(targetRoot, 'updates');
  fs.mkdirSync(updates, { recursive: true });
  const script = path.join(updates, 'apply-update.ps1');
  const ps = [
    'param([int]$WaitPid,[string]$Root,[string]$Package,[string]$Kind,[string]$ExePath,[string]$Version)',
    "$log = Join-Path $Root 'updates\\update.log'",
    'function Log($m) { Add-Content -LiteralPath $log -Value ("[" + (Get-Date -Format "yyyy-MM-dd HH:mm:ss") + "] " + $m) }',
    "Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue",
    'try { Wait-Process -Id $WaitPid -Timeout 30 -ErrorAction SilentlyContinue } catch {}',
    'Start-Sleep -Milliseconds 800',
    'try {',
    "  if ($Kind -eq 'standalone') {",
    '    Copy-Item -LiteralPath $Package -Destination $ExePath -Force',
    '  } else {',
    "    $stage = Join-Path $Root 'updates\\staging'",
    '    Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue',
    '    New-Item -ItemType Directory -Path $stage -Force | Out-Null',
    '    tar.exe -xf $Package -C $stage',
    '    if ($LASTEXITCODE -ne 0) { throw ("tar exit " + $LASTEXITCODE) }',
    "    $rc = Start-Process -FilePath 'robocopy.exe' -ArgumentList @($stage, $Root, '/E', '/XD', 'data', 'logs', 'updates', '/NFL', '/NDL', '/NJH', '/NJS', '/NP') -Wait -PassThru",
    '    if ($rc.ExitCode -ge 8) { throw ("robocopy exit " + $rc.ExitCode) }',
    '    Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue',
    '  }',
    '  Log ("updated to " + $Version)',
    '  Start-Process -FilePath $ExePath -WorkingDirectory $Root',
    '} catch { Log ("ERR " + $_) }',
  ].join('\r\n');
  fs.writeFileSync(script, ps, 'utf8');
  const args = [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-WindowStyle',
    'Hidden',
    '-File',
    script,
    '-WaitPid',
    String(process.pid),
    '-Root',
    targetRoot,
    '-Package',
    pkg,
    '-Kind',
    kind,
    '-ExePath',
    process.execPath,
    '-Version',
    String(payload?.version || ''),
  ];
  const psExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const launcher = path.join(updates, 'apply-update.cmd');
  const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
  fs.writeFileSync(launcher, '@echo off\r\nstart "" /b ' + q(psExe) + ' ' + args.map(q).join(' ') + '\r\n', 'utf8');
  const child = spawn('cmd.exe', ['/c', launcher], { cwd: targetRoot, detached: true, stdio: 'ignore', windowsHide: true });
  child.on('error', (e) => log('更新脚本启动失败: ' + (e && e.message ? e.message : e)));
  child.unref();
  await new Promise((r) => setTimeout(r, 2000));
  app.quit();
  return { ok: true };
});

app.whenReady().then(async () => {
  app.setAppUserModelId(APP_ID);
  app.setName('TavernCas');
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: '编辑',
        submenu: [
          { role: 'undo', label: '撤销' },
          { role: 'redo', label: '重做' },
          { type: 'separator' },
          { role: 'cut', label: '剪切' },
          { role: 'copy', label: '复制' },
          { role: 'paste', label: '粘贴' },
          { role: 'selectAll', label: '全选' },
        ],
      },
    ])
  );
  const ok = await waitForServer();
  log('服务就绪: ' + ok);
  if (!ok) {
    app.quit();
    return;
  }
  mainWindow = makeWindow(UI_URL, 1480, 940);
  ensureTray();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = makeWindow(UI_URL, 1480, 940);
    } else {
      showMain();
    }
  });
}).catch((e) => log('whenReady 失败: ' + (e && e.stack ? e.stack : e)));

app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => {
  if (quitting) app.quit();
});




