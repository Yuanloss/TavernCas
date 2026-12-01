import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { Card, PoolCard, TabKey } from '../types';

export type Selected = { kind: 'card'; card: Card } | { kind: 'pool'; card: PoolCard };
export type SortKey = 'tier-asc' | 'tier-desc';
export type Mode = 'solos' | 'duos';

export function selectedId(s: Selected): number {
  return s.kind === 'card' ? s.card.id : s.card.dbfId;
}

export const useUiStore = defineStore('ui', () => {
  const tab = ref<TabKey>('minion');
  const search = ref('');
  const tiers = ref<number[]>([]);
  const races = ref<number[]>([]);
  const keywords = ref<number[]>([]);
  const modes = ref<Mode[]>(['solos']);
  const size = ref<'' | 'small' | 'large'>('');
  const kind = ref<'' | 'minion' | 'spell'>('');
  const sort = ref<SortKey>('tier-asc');
  const notesOnly = ref(false);
  const changes = ref<string[]>([]);
  const selected = ref<Selected | null>(null);
  const detailHistory = ref<Selected[]>([]);
  const navList = ref<Selected[]>([]);
  const gold = ref(false);
  const loginOpen = ref(false);
  const feedbackOpen = ref(false);
  const exportOpen = ref(false);
  const panelOpen = ref(false);
  const updateOpen = ref(false);
  const toast = ref<{ msg: string; type: 'ok' | 'err' } | null>(null);
  let toastTimer: ReturnType<typeof setTimeout> | null = null;

  type FilterSnapshot = {
    search: string;
    tiers: number[];
    races: number[];
    keywords: number[];
    modes: Mode[];
    size: '' | 'small' | 'large';
    kind: '' | 'minion' | 'spell';
    sort: SortKey;
    notesOnly: boolean;
    changes: string[];
  };
  const tabFilters = new Map<TabKey, FilterSnapshot>();

  function snapshotFilters(): FilterSnapshot {
    return {
      search: search.value,
      tiers: [...tiers.value],
      races: [...races.value],
      keywords: [...keywords.value],
      modes: [...modes.value],
      size: size.value,
      kind: kind.value,
      sort: sort.value,
      notesOnly: notesOnly.value,
      changes: [...changes.value],
    };
  }
  function defaultFilters(): FilterSnapshot {
    return {
      search: '',
      tiers: [],
      races: [],
      keywords: [],
      modes: ['solos'],
      size: '',
      kind: '',
      sort: 'tier-asc',
      notesOnly: false,
      changes: [],
    };
  }
  function applyFilters(f: FilterSnapshot) {
    search.value = f.search;
    tiers.value = [...f.tiers];
    races.value = [...f.races];
    keywords.value = [...f.keywords];
    modes.value = [...f.modes];
    size.value = f.size;
    kind.value = f.kind;
    sort.value = f.sort;
    notesOnly.value = f.notesOnly;
    changes.value = [...f.changes];
  }

  function showToast(msg: string, type: 'ok' | 'err' = 'ok') {
    toast.value = { msg, type };
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast.value = null), 2600);
  }

  function openCard(card: Card) {
    detailHistory.value = [];
    selected.value = { kind: 'card', card };
    gold.value = false;
  }
  function openPool(card: PoolCard) {
    detailHistory.value = [];
    selected.value = { kind: 'pool', card };
    gold.value = false;
  }
  function pushDetail(next: Selected) {
    if (selected.value) detailHistory.value.push(selected.value);
    selected.value = next;
    gold.value = false;
  }
  function backDetail() {
    const prev = detailHistory.value.pop();
    if (prev) {
      selected.value = prev;
      gold.value = false;
    }
  }
  function closeDetail() {
    selected.value = null;
    detailHistory.value = [];
  }

  function setNavList(list: Selected[]) {
    navList.value = list;
  }
  /** ←/→ 在当前筛选结果里切卡；到头停住 */
  function step(delta: -1 | 1) {
    const cur = selected.value;
    if (!cur || !navList.value.length) return;
    const id = selectedId(cur);
    const idx = navList.value.findIndex((x) => x.kind === cur.kind && selectedId(x) === id);
    if (idx < 0) return;
    const next = navList.value[idx + delta];
    if (!next) return;
    selected.value = next;
    gold.value = false;
  }

  function setTab(k: TabKey) {
    if (tab.value === k) return;
    // 每个一级菜单保存自己的筛选，互不影响
    tabFilters.set(tab.value, snapshotFilters());
    tab.value = k;
    applyFilters(tabFilters.get(k) || defaultFilters());
  }
  function resetFilters() {
    search.value = '';
    tiers.value = [];
    races.value = [];
    keywords.value = [];
    modes.value = ['solos'];
    size.value = '';
    kind.value = '';
    notesOnly.value = false;
    changes.value = [];
    sort.value = 'tier-asc';
  }

  function toggleTier(t: number) {
    const set = new Set(tiers.value);
    if (set.has(t)) set.delete(t);
    else set.add(t);
    tiers.value = [...set].sort((a, b) => a - b);
  }
  function toggleRace(r: number) {
    const set = new Set(races.value);
    if (set.has(r)) set.delete(r);
    else set.add(r);
    races.value = [...set];
  }
  function toggleKeyword(k: number) {
    const set = new Set(keywords.value);
    if (set.has(k)) set.delete(k);
    else set.add(k);
    keywords.value = [...set];
  }
  function toggleMode(m: Mode) {
    const set = new Set(modes.value);
    if (set.has(m)) set.delete(m);
    else set.add(m);
    modes.value = [...set] as Mode[];
  }
  /** 改动筛选：移除与其它互斥，其余可多选 */
  function toggleChange(key: string) {
    if (!key) {
      changes.value = [];
      return;
    }
    if (key === 'removed') {
      changes.value = changes.value.includes('removed') ? [] : ['removed'];
      return;
    }
    const next = new Set(changes.value.filter((k) => k !== 'removed'));
    if (next.has(key)) next.delete(key);
    else next.add(key);
    changes.value = [...next];
  }

  const isAllModes = computed(() => modes.value.length !== 1);

  return {
    tab,
    search,
    tiers,
    races,
    keywords,
    modes,
    size,
    kind,
    sort,
    notesOnly,
    changes,
    selected,
    detailHistory,
    navList,
    gold,
    loginOpen,
    feedbackOpen,
    exportOpen,
    panelOpen,
    updateOpen,
    toast,
    showToast,
    openCard,
    openPool,
    pushDetail,
    backDetail,
    closeDetail,
    setNavList,
    step,
    setTab,
    resetFilters,
    toggleTier,
    toggleRace,
    toggleKeyword,
    toggleMode,
    toggleChange,
    isAllModes,
  };
});


