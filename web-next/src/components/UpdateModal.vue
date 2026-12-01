<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useUiStore } from '../stores/ui';

interface CheckResult {
  ok: boolean;
  error?: string;
  local?: { app: string; data: number };
  current?: { app: string; data: number };
  latest?: { app: string; data: number };
  appUpdate?: boolean;
  dataUpdate?: boolean;
  release?: {
    app?: {
      version?: string;
      notes?: string;
      desktop?: { size?: number };
      standalone?: { size?: number };
    };
    data?: { version?: number; patch?: string; fileCount?: number; size?: number };
  };
}

interface UpdateStatus {
  running: boolean;
  phase: string;
  done: number;
  total: number;
  message: string;
  ok: boolean | null;
  error: string;
  appPath: string;
  version: string;
  installKind: string;
  log: string[];
}

const ui = useUiStore();
const check = ref<CheckResult | null>(null);
const checking = ref(false);
const error = ref('');
const phase = ref<'idle' | 'data' | 'app' | 'all'>('idle');
const status = ref<UpdateStatus | null>(null);
const log = ref<string[]>([]);
let timer: ReturnType<typeof setInterval> | null = null;

const tc = (window as unknown as {
  tcWin?: { standalone?: boolean; installUpdate?: (o: unknown) => Promise<unknown> };
}).tcWin;
const kind = tc?.standalone ? 'standalone' : 'core';
const canInstall = typeof tc?.installUpdate === 'function';
const updateAvailable = computed(() => !!(check.value?.appUpdate || check.value?.dataUpdate));
const percent = computed(() => {
  const s = status.value;
  if (!s || !s.total) return 0;
  return Math.min(100, Math.round((s.done / s.total) * 100));
});
const localApp = computed(() => check.value?.local?.app || check.value?.current?.app || '-');
const localData = computed(() => check.value?.local?.data ?? check.value?.current?.data ?? '-');
const latestApp = computed(() => check.value?.latest?.app || '-');
const latestData = computed(() => check.value?.latest?.data ?? '-');
const busy = computed(() => phase.value !== 'idle' || !!status.value?.running);

async function loadCheck() {
  checking.value = true;
  error.value = '';
  try {
    const res = await fetch('/api/update/check', { cache: 'no-store' });
    const data = (await res.json()) as CheckResult;
    if (!res.ok || !data.ok) throw new Error(data.error || `检查失败（${res.status}）`);
    check.value = data;
  } catch (e) {
    error.value = e instanceof Error ? e.message : '检查更新失败';
  } finally {
    checking.value = false;
  }
}

async function fetchStatus(): Promise<UpdateStatus> {
  const res = await fetch('/api/update/status', { cache: 'no-store' });
  const data = (await res.json()) as { ok: boolean } & UpdateStatus;
  status.value = data;
  log.value = (data.log || []).slice(-8);
  return data;
}

async function waitForTask(): Promise<UpdateStatus> {
  return new Promise((resolve, reject) => {
    let ticks = 0;
    if (timer) clearInterval(timer);
    timer = setInterval(async () => {
      ticks += 1;
      try {
        const s = await fetchStatus();
        if (!s.running) {
          if (timer) clearInterval(timer);
          timer = null;
          if (s.ok) resolve(s);
          else reject(new Error(s.error || '更新失败'));
        }
        if (ticks > 900) {
          if (timer) clearInterval(timer);
          timer = null;
          reject(new Error('更新超时'));
        }
      } catch (e) {
        if (timer) clearInterval(timer);
        timer = null;
        reject(e);
      }
    }, 700);
  });
}

async function startTask(path: string, body?: unknown): Promise<UpdateStatus> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  const data = (await res.json()) as { ok: boolean; error?: string } & UpdateStatus;
  if (!res.ok || !data.ok) throw new Error(data.error || '任务启动失败');
  return waitForTask();
}

async function syncData() {
  phase.value = 'data';
  error.value = '';
  try {
    await startTask('/api/update/data');
    await loadCheck();
  } catch (e) {
    error.value = e instanceof Error ? e.message : '数据同步失败';
  } finally {
    phase.value = 'idle';
  }
}

async function updateApp() {
  if (!canInstall) {
    error.value = '当前环境不支持自动替换软件，请下载后手动更新';
    return;
  }
  phase.value = 'app';
  error.value = '';
  try {
    const s = await startTask('/api/update/app', { kind });
    if (!s.appPath) throw new Error('没有拿到更新包路径');
    await tc!.installUpdate!({
      packagePath: s.appPath,
      kind: s.installKind || kind,
      version: s.version || latestApp.value,
    });
    ui.showToast('正在重启完成更新…');
  } catch (e) {
    error.value = e instanceof Error ? e.message : '软件更新失败';
    phase.value = 'idle';
  }
}

async function all() {
  if (!canInstall) {
    await syncData();
    error.value = '数据已同步；当前环境不支持自动替换软件';
    return;
  }
  if (check.value?.dataUpdate) {
    phase.value = 'data';
    try {
      await startTask('/api/update/data');
      await loadCheck();
    } catch (e) {
      error.value = e instanceof Error ? e.message : '数据同步失败';
      phase.value = 'idle';
      return;
    }
  }
  phase.value = 'all';
  await updateApp();
}

function reload() {
  location.reload();
}

onMounted(() => {
  loadCheck();
});
</script>

<template>
  <div class="overlay" @click.self="ui.updateOpen = false">
    <div class="modal">
      <header class="head">
        <div>
          <h3>检查更新</h3>
          <p class="muted small">软件本体与卡牌数据都从服务器同步</p>
        </div>
        <button class="close" type="button" aria-label="关闭" @click="ui.updateOpen = false">✕</button>
      </header>

      <section v-if="error" class="block error">{{ error }}</section>

      <section class="block">
        <div class="ver-row">
          <div class="ver">
            <span class="muted">当前软件</span>
            <b>{{ localApp }}</b>
          </div>
          <div class="ver">
            <span class="muted">服务器软件</span>
            <b>{{ latestApp }}</b>
          </div>
          <div class="ver">
            <span class="muted">当前数据</span>
            <b>v{{ localData }}</b>
          </div>
          <div class="ver">
            <span class="muted">服务器数据</span>
            <b>v{{ latestData }}</b>
          </div>
        </div>
        <p v-if="check && !updateAvailable" class="ok-line">已经是最新版本</p>
        <p v-else-if="check" class="update-line">
          有可用更新：
          <span v-if="check.appUpdate">软件 {{ check.latest?.app }}</span>
          <span v-if="check.appUpdate && check.dataUpdate"> · </span>
          <span v-if="check.dataUpdate">数据 v{{ check.latest?.data }}</span>
        </p>
      </section>

      <section v-if="check?.release?.app?.notes" class="block">
        <b>更新说明</b>
        <p class="notes">{{ check.release.app.notes }}</p>
      </section>

      <section class="block">
        <div class="row">
          <button class="btn" type="button" :disabled="busy || !check?.dataUpdate" @click="syncData">
            同步数据
          </button>
          <button class="btn" type="button" :disabled="busy || !check?.appUpdate || !canInstall" @click="updateApp">
            更新软件
          </button>
          <button
            class="btn primary"
            type="button"
            :disabled="busy || !updateAvailable"
            @click="all"
          >
            全部更新
          </button>
          <button class="btn ghost" type="button" :disabled="checking || busy" @click="loadCheck">
            重新检查
          </button>
        </div>
        <p v-if="!canInstall" class="muted small">当前不是桌面客户端，无法自动替换软件；可只同步数据。</p>
        <p v-else class="muted small">软件更新会下载新版本、重启并保留本地评分/批注。</p>
      </section>

      <section v-if="status && (busy || status.phase === 'done' || status.phase === 'error')" class="block">
        <div class="progress-head">
          <b>{{ status.phase === 'data' ? '同步数据' : status.phase === 'app' ? '下载软件' : status.phase === 'done' ? '完成' : '处理中' }}</b>
          <span class="muted">{{ status.message }}</span>
        </div>
        <div class="bar">
          <span :style="{ width: percent + '%' }" />
        </div>
        <p class="muted small">{{ status.done }} / {{ status.total }}（{{ percent }}%）</p>
        <pre v-if="log.length" class="log">{{ log.join('\n') }}</pre>
        <button v-if="status.phase === 'done' && !check?.appUpdate" class="btn ghost mini" type="button" @click="reload">
          刷新页面查看新数据
        </button>
      </section>
    </div>
  </div>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 110;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgba(20, 12, 4, 0.62);
  backdrop-filter: blur(4px);
}
.modal {
  width: min(640px, 100%);
  max-height: 90vh;
  overflow: auto;
  background: var(--modal-bg);
  border: 1px solid var(--line-2);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
}
.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: 14px 18px;
  border-bottom: 1px solid var(--line);
}
h3 {
  margin: 0;
  font-family: var(--serif);
  font-size: 18px;
}
.small {
  font-size: 11px;
  margin: 3px 0 0;
}
.close {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 1px solid var(--line-2);
  background: var(--panel);
}
.block {
  padding: 12px 18px;
  border-bottom: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.block.error {
  color: var(--red);
  background: rgba(163, 59, 46, 0.08);
}
.ver-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.ver {
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 6px 9px;
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-size: 12px;
}
.ver b {
  color: var(--gold-2);
}
.ok-line {
  color: #3f7a2f;
  font-size: 12px;
  margin: 0;
}
.update-line {
  color: var(--gold-2);
  font-size: 12px;
  margin: 0;
}
.notes {
  margin: 0;
  font-size: 12px;
  line-height: 1.7;
  white-space: pre-wrap;
  color: var(--muted);
}
.row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.progress-head {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
}
.bar {
  height: 7px;
  border-radius: 999px;
  background: var(--panel-2);
  overflow: hidden;
}
.bar span {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, var(--gold), #e8b45a);
  transition: width 0.25s;
}
.log {
  margin: 0;
  max-height: 150px;
  overflow: auto;
  background: var(--panel-2);
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 6px 8px;
  font-size: 11px;
  line-height: 1.6;
  color: var(--muted);
}
.mini {
  align-self: flex-start;
  font-size: 11px;
}
</style>

