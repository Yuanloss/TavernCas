<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router';
import { TABS, useCardsStore } from '../stores/cards';
import { useUiStore } from '../stores/ui';
import { useAuthStore } from '../stores/auth';
import { useCompareStore } from '../stores/compare';
import { useTheme } from '../stores/theme';
import CardDetail from './CardDetail.vue';
import CompareBar from './CompareBar.vue';
import CompareModal from './CompareModal.vue';
import PickBar from './PickBar.vue';
import WindowControls from './WindowControls.vue';
import BackToTop from './BackToTop.vue';
import ExportMenu from './ExportMenu.vue';
import PanelModal from './PanelModal.vue';
import ProjectionBar from './ProjectionBar.vue';
import UpdateModal from './UpdateModal.vue';
import { useProjectionStore } from '../stores/projection';

const route = useRoute();
const router = useRouter();
const cards = useCardsStore();
const ui = useUiStore();
const auth = useAuthStore();
const cmp = useCompareStore();
const proj = useProjectionStore();
const { theme, toggleTheme } = useTheme();
const hasWin = !!(window as unknown as { tcWin?: unknown }).tcWin;

watch(() => route.path, () => { if (ui.selected) ui.closeDetail(); });

const versionLabel = computed(() => {
  const c = cards.current;
  return c ? `${c.patch} · ${c.seasonState === 'archived' ? 'S14' : 'S15'}` : '';
});

function onVersion(e: Event) {
  const dv = Number((e.target as HTMLSelectElement).value);
  ui.closeDetail();
  ui.resetFilters();
  cards.loadVersion(dv);
}
async function onLogout() {
  await auth.logout();
  ui.showToast('已退出登录');
}
function onTab(k: (typeof TABS)[number]['key']) {
  ui.setTab(k);
  if (route.path !== '/') router.push('/');
}
function goBack() {
  if (window.history.length > 1) router.back();
  else router.push('/');
}

function onKey(e: KeyboardEvent) {
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
    e.preventDefault();
    (document.querySelector('.search-input') as HTMLInputElement | null)?.focus();
  }
}
function onTopbarDblclick(e: MouseEvent) {
  const w = (window as unknown as { tcWin?: { toggleMax: () => void } }).tcWin;
  if (!w) return;
  const el = e.target as HTMLElement;
  if (el.closest('button, input, select, a, .win-controls')) return;
  w.toggleMax();
}
const updateAvailable = ref(false);
async function checkUpdates() {
  try {
    const res = await fetch('/api/update/check', { cache: 'no-store' });
    const data = (await res.json()) as { ok?: boolean; appUpdate?: boolean; dataUpdate?: boolean };
    updateAvailable.value = !!data.ok && !!(data.appUpdate || data.dataUpdate);
  } catch {
    updateAvailable.value = false;
  }
}
onMounted(() => {
  window.addEventListener('keydown', onKey);
  checkUpdates();
});
onUnmounted(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="shell">
    <header class="topbar" :class="{ electron: hasWin }" @dblclick="onTopbarDblclick">
      <button v-if="route.path !== '/'" class="back" type="button" title="返回上一页" @click="goBack">
        ←
      </button>
      <div class="brand">
        <span class="logo">TavernCas</span>
        <span class="sub">酒馆牌库</span>
      </div>

      <div class="version">
        <select class="select" :value="cards.dataVersion" @change="onVersion">
          <option v-for="s in cards.snapshots" :key="s.dataVersion" :value="s.dataVersion">
            {{ s.patch }} · {{ s.seasonState === 'archived' ? 'S14' : 'S15' }}
          </option>
        </select>
      </div>

      <div class="search">
        <input v-model="ui.search" class="search-input" placeholder="搜索卡牌 / 描述…" />
        <button v-if="ui.search" class="clear" type="button" @click="ui.search = ''">✕</button>
      </div>

      <div class="actions">
        <button class="btn ghost update-btn" type="button" @click="ui.updateOpen = true">
          更新<span v-if="updateAvailable" class="update-dot" />
        </button>
        <button class="btn ghost" :class="{ active: proj.source }" type="button" @click="ui.panelOpen = true">投屏</button>
        <RouterLink class="btn ghost" to="/forum">交流广场</RouterLink>
        <button class="btn ghost" type="button" @click="ui.exportOpen = true">导出</button>
        <button class="btn ghost" type="button" @click="toggleTheme">
          {{ theme === 'light' ? '🌙 夜间' : '☀ 日间' }}
        </button>
        <button class="btn ghost" type="button" @click="ui.feedbackOpen = true">反馈</button>
        <template v-if="auth.isLoggedIn">
          <span class="user">{{ auth.user?.username }}</span>
          <button class="btn ghost" type="button" @click="onLogout">退出</button>
        </template>
        <button v-else class="btn primary" type="button" @click="ui.loginOpen = true">登录</button>
        <RouterLink class="btn ghost" to="/about">关于</RouterLink>
      </div>
    </header>
    <WindowControls />

    <div class="body">
      <aside class="sidebar">
        <nav class="tabs">
          <button
            v-for="t in TABS"
            :key="t.key"
            type="button"
            class="tab"
            :class="{ active: ui.tab === t.key }"
            @click="onTab(t.key)"
          >
            <span class="tab-label">{{ t.label }}</span>
            <span class="tab-count">{{ cards.tabCount(t.key) }}</span>
          </button>
        </nav>
        <nav class="nav">
          <RouterLink to="/patch" class="nav-link">补丁说明</RouterLink>
          <RouterLink to="/lists" class="nav-link">版本清单</RouterLink>
          <RouterLink to="/mechanics" class="nav-link">机制</RouterLink>
          <RouterLink
            v-if="auth.user && (auth.user.role === 'admin' || auth.user.role === 'super_admin')"
            to="/admin"
            class="nav-link"
          >
            管理后台
          </RouterLink>
        </nav>
        <div class="sidebar-foot muted">
          <div>{{ cards.patch }} 数据</div>
          <div>{{ cards.cards.length }} 张卡 · 金色 {{ cards.goldIds.size }}</div>
        </div>
      </aside>

      <main class="main">
        <RouterView />
      </main>
    </div>

    <CardDetail v-if="ui.selected" />
    <ProjectionBar v-if="proj.building" />
    <PickBar v-else-if="cmp.picking" />
    <CompareBar v-else />
    <BackToTop />
    <CompareModal v-if="cmp.open" />
    <ExportMenu v-if="ui.exportOpen" />
    <PanelModal v-if="ui.panelOpen" />
    <UpdateModal v-if="ui.updateOpen" />
  </div>
</template>

<style scoped>
.shell {
  height: 100vh;
  display: flex;
  flex-direction: column;
}
.topbar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 20px;
  background: var(--topbar-bg);
  backdrop-filter: blur(14px);
  border-bottom: 1px solid var(--line);
  -webkit-app-region: drag;
}
.topbar.electron {
  padding-right: 158px;
}
.topbar :is(button, input, select, a, .win-controls) {
  -webkit-app-region: no-drag;
}
.back {
  width: 30px;
  height: 30px;
  flex: 0 0 auto;
  border: 1px solid var(--line-2);
  border-radius: 8px;
  background: var(--panel);
  color: var(--text);
  font-size: 17px;
  line-height: 1;
}
.back:hover {
  border-color: var(--gold);
  color: var(--gold-2);
  background: var(--gold-dim);
}
.brand {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 150px;
}
.logo {
  font-family: var(--serif);
  font-size: 22px;
  font-weight: 700;
  color: var(--gold);
  letter-spacing: 0.5px;
}
.sub {
  font-size: 12px;
  color: var(--muted);
}
.version .select {
  background: var(--panel);
  color: var(--text);
  border: 1px solid var(--line-2);
  border-radius: 999px;
  padding: 7px 12px;
  font-size: 12px;
  outline: none;
}
.search {
  position: relative;
  flex: 1;
  max-width: 560px;
}
.search-input {
  width: 100%;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 999px;
  padding: 9px 36px 9px 16px;
  color: var(--text);
  font-size: 13px;
  outline: none;
  transition: border-color 0.15s;
}
.search-input:focus {
  border-color: var(--gold);
}
.clear {
  position: absolute;
  right: 6px;
  top: 50%;
  transform: translateY(-50%);
  background: none;
  border: 0;
  color: var(--muted);
  padding: 4px 8px;
}
.actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.actions .btn.active {
  border-color: var(--gold);
  color: var(--gold-2);
  background: var(--gold-dim);
}
.update-btn {
  position: relative;
}
.update-dot {
  position: absolute;
  top: 3px;
  right: 3px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--red);
  box-shadow: 0 0 0 2px var(--topbar-bg);
}
.btn.ghost {
  background: transparent;
}
.user {
  font-size: 13px;
  color: var(--gold-2);
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.body {
  flex: 1;
  display: flex;
  min-height: 0;
}
.sidebar {
  width: 190px;
  flex-shrink: 0;
  border-right: 1px solid var(--line);
  padding: 16px 10px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 16px;
  overflow-y: auto;
}
.tabs {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.tab {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 9px 12px;
  background: transparent;
  border: 1px solid transparent;
  border-left: 3px solid transparent;
  border-radius: 10px;
  color: var(--muted);
  font-size: 13.5px;
  text-align: left;
  transition: all 0.14s;
}
.tab:hover {
  color: var(--text);
  background: var(--panel);
  border-color: var(--line);
}
.tab.active {
  color: var(--gold-2);
  background: linear-gradient(90deg, var(--gold-dim), transparent);
  border-color: var(--line);
  border-left-color: var(--gold);
  box-shadow: inset 0 0 0 1px rgba(138, 90, 18, 0.08);
}
.tab-count {
  font-size: 11px;
  color: var(--muted-2);
}
.tab.active .tab-count {
  color: var(--gold);
}
.nav {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--line);
}
.nav-link {
  padding: 7px 12px;
  border-radius: 10px;
  color: var(--muted);
  font-size: 12px;
  transition: all 0.14s;
}
.nav-link:hover {
  color: var(--text);
  background: var(--panel);
}
.nav-link.router-link-active {
  color: var(--gold-2);
  background: var(--gold-dim);
}
.sidebar-foot {
  font-size: 11px;
  line-height: 1.7;
  padding: 0 12px;
}
.main {
  flex: 1;
  min-width: 0;
  overflow: auto;
}
@media (max-width: 1180px) {
  .topbar {
    flex-wrap: wrap;
    gap: 10px;
  }
  .topbar.electron {
    padding-right: 120px;
  }
  .search {
    order: 3;
    flex-basis: 100%;
    max-width: none;
  }
}
@media (max-width: 900px) {
  .topbar {
    flex-wrap: wrap;
    gap: 10px;
  }
  .search {
    order: 3;
    flex-basis: 100%;
    max-width: none;
  }
  .body {
    flex-direction: column;
  }
  .sidebar {
    width: 100%;
    border-right: 0;
    border-bottom: 1px solid var(--line);
    padding: 8px 12px;
    justify-content: flex-start;
  }
  .tabs {
    flex-direction: row;
    overflow-x: auto;
  }
  .tab {
    white-space: nowrap;
    width: auto;
  }
  .nav {
    flex-direction: row;
    overflow-x: auto;
    margin-top: 6px;
    padding-top: 6px;
  }
  .nav-link {
    white-space: nowrap;
  }
  .sidebar-foot {
    display: none;
  }
}
</style>





