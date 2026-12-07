import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import {
  fetchCards,
  fetchChangedCards,
  fetchDicts,
  fetchGoldIds,
  fetchOverrides,
  fetchPatchData,
  fetchPool,
  fetchSnapshots,
} from '../api/local';
import type { Card, ChangedEntry, Dicts, Override, PoolCard, Snapshot, TabKey } from '../types';

export const TABS: Array<{
  key: TabKey;
  label: string;
  type?: string;
  pool?: 'timewarp' | 'buddy';
}> = [
  { key: 'minion', label: '随从', type: '随从' },
  { key: 'tavern', label: '酒馆法术', type: '酒馆法术' },
  { key: 'spell', label: '法术', type: '法术' },
  { key: 'trinket', label: '饰品', type: '饰品' },
  { key: 'anomaly', label: '畸变', type: '畸变' },
  { key: 'reward', label: '奖励', type: '奖励' },
  { key: 'hero', label: '英雄', type: '英雄' },
  { key: 'timewarp', label: '时空扭曲', pool: 'timewarp' },
  { key: 'buddy', label: '伙伴', pool: 'buddy' },
];

export type ChangeTag = 'new' | 'returning' | 'removed' | 'diff';
export interface ChangeStats {
  new: number;
  returning: number;
  removed: number;
  diff: number;
}

const normText = (t?: string) => String(t || '').replace(/<[^>]+>/g, '').replace(/\s+/g, '');
const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));

export const useCardsStore = defineStore('cards', () => {
  const snapshots = ref<Snapshot[]>([]);
  const dataVersion = ref(1);
  const cards = ref<Card[]>([]);
  const dicts = ref<Dicts | null>(null);
  const goldIds = ref<Set<number>>(new Set());
  const pool = ref<{ timewarp: PoolCard[]; buddy: PoolCard[] }>({ timewarp: [], buddy: [] });
  const changedIds = ref<Set<number>>(new Set());
  const changedMap = ref<Map<number, ChangedEntry>>(new Map());
  const overrides = ref<Record<string, Override>>({});
  const baseMap = ref<Map<number, Card>>(new Map());
  const removedCards = ref<Card[]>([]);
  const loading = ref(false);
  const error = ref('');
  const versionCache = new Map<number, Card[]>();

  const current = computed(() =>
    snapshots.value.find((s) => s.dataVersion === dataVersion.value)
  );
  const versionTag = computed(() =>
    current.value?.patch?.startsWith('37.2') ? 's15' : 's14'
  );
  const patch = computed(() => current.value?.patch || '');
  const season = computed(() => current.value?.season || '');
  const baseVersion = computed(() => (dataVersion.value === 1 ? 2 : 1));

  async function loadVersion(dv: number) {
    loading.value = true;
    error.value = '';
    try {
      cards.value = versionCache.get(dv) || (await fetchCards(dv));
      versionCache.set(dv, cards.value);
      dataVersion.value = dv;
      await loadBase();
    } catch (e) {
      error.value = e instanceof Error ? e.message : '数据加载失败';
    } finally {
      loading.value = false;
    }
  }

  async function getCardsOf(dv: number): Promise<Card[]> {
    if (versionCache.has(dv)) return versionCache.get(dv)!;
    const data = await fetchCards(dv);
    versionCache.set(dv, data);
    return data;
  }

  async function loadBase() {
    try {
      const list = await getCardsOf(baseVersion.value);
      baseMap.value = new Map(list.map((c) => [c.id, c]));
    } catch {
      baseMap.value = new Map();
    }
  }

  function isDiffBase(card: Card) {
    const b = baseMap.value.get(card.id);
    if (!b) return false;
    return (
      num(b.attack) !== num(card.attack) ||
      num(b.health) !== num(card.health) ||
      num(b.tier) !== num(card.tier) ||
      normText(b.text) !== normText(card.text)
    );
  }

  function tagOf(card: Card | PoolCard): ChangeTag | null {
    if ('dbfId' in card) {
      const ct = (card as PoolCard).changeType;
      if (ct === 'added') return 'new';
      if (ct === 'returning') return 'returning';
      if (ct === 'removed') return 'removed';
      if (ct === 'changed') return 'diff';
      return null;
    }
    const c = card as Card;
    if (c.removed) return 'removed';
    const o = overrides.value[String(c.id)];
    if (o?.isNew) return 'new';
    if (o?.isReturning) return 'returning';
    if (o?.status === '移除') return 'removed';
    if (changedMap.value.has(c.id)) return 'diff';
    if (c.type === '饰品' && isDiffBase(c)) return 'diff';
    return null;
  }

  /** 一张卡可能同时“回归 + 改动”，需要两边都显示 */
  function tagsOf(card: Card | PoolCard): ChangeTag[] {
    if ('dbfId' in card) {
      const t = tagOf(card);
      return t && t !== 'removed' ? [t] : [];
    }
    const c = card as Card;
    if (c.removed) return [];
    const o = overrides.value[String(c.id)];
    const out: ChangeTag[] = [];
    if (o?.isNew) out.push('new');
    if (o?.isReturning) out.push('returning');
    if (changedMap.value.has(c.id) || (c.type === '饰品' && isDiffBase(c))) out.push('diff');
    return [...new Set(out)];
  }

  function diffOf(card: Card) {
    const entry = changedMap.value.get(card.id);
    if (entry) return entry;
    if (isDiffBase(card)) {
      const b = baseMap.value.get(card.id)!;
      return {
        id: card.id,
        name: card.name,
        before: b.text,
        after: card.text,
        oldStats: [b.tier, b.attack, b.health],
        newStats: [card.tier, card.attack, card.health],
        changesDetail: [],
        note: '按 37.0.3 基线对比',
      } as ChangedEntry;
    }
    return null;
  }

  function scopeOf(key: TabKey): Array<Card | PoolCard> {
    const tab = TABS.find((t) => t.key === key);
    if (!tab) return [];
    if (tab.pool) return pool.value[tab.pool];
    return cards.value.filter((c) => c.type === tab.type && !c.token);
  }

  function changeStats(key: TabKey): ChangeStats {
    const scope = scopeOf(key);
    const stats: ChangeStats = { new: 0, returning: 0, removed: 0, diff: 0 };
    for (const c of scope) {
      const t = tagOf(c);
      if (t) stats[t] += 1;
    }
    const tab = TABS.find((x) => x.key === key);
    if (tab && !tab.pool) {
      stats.removed = removedCards.value.filter(
        (c) => c.type === tab.type && !/时空扭曲/.test(c.removedSection || '')
      ).length;
    }
    return stats;
  }

  function removedOfTab(key: TabKey): Card[] {
    const tab = TABS.find((t) => t.key === key);
    if (!tab || tab.pool) return [];
    return removedCards.value.filter(
      (c) => c.type === tab.type && !/时空扭曲/.test(c.removedSection || '')
    );
  }

  function removedToCard(r: Record<string, unknown>, index: number): Card {
    const kind = String(r.kind || '');
    const type =
      kind === 'MINION' ? '随从'
      : kind === 'BATTLEGROUND_SPELL' ? '酒馆法术'
      : kind === 'BATTLEGROUND_TRINKET' ? '饰品'
      : kind === 'BATTLEGROUND_HERO' ? '英雄'
      : kind === 'BATTLEGROUND_ANOMALY' ? '畸变'
      : '已移除';
    return {
      id: Number(r.dbfId) || -(1000 + index),
      name: String(r.name || ''),
      text: String(r.text || ''),
      tier: Number(r.tier) || 0,
      type,
      attack: r.attack == null ? null : Number(r.attack),
      health: r.health == null ? 0 : Number(r.health),
      keywordIds: [],
      minionTypeIds: [],
      removed: true,
      removedSection: String(r.section || ''),
    };
  }

  async function init() {
    const [snaps, d, gold, p, ch, ov, pt] = await Promise.all([
      fetchSnapshots(),
      fetchDicts(),
      fetchGoldIds(),
      fetchPool(),
      fetchChangedCards().catch(() => ({ cards: [] as ChangedEntry[] })),
      fetchOverrides().catch(() => ({}) as Record<string, Override>),
      fetchPatchData().catch(() => ({ removed: [] as Array<Record<string, unknown>> })),
    ]);
    snapshots.value = snaps;
    dicts.value = d;
    goldIds.value = new Set(gold.map(Number));
    pool.value = p;
    changedMap.value = new Map((ch.cards || []).map((x) => [Number(x.id), x]));
    changedIds.value = new Set((ch.cards || []).map((x) => Number(x.id)));
    overrides.value = ov;
    removedCards.value = (pt.removed || []).map((r, i) => removedToCard(r, i));
    const preferred =
      snaps.find((s) => (s.patch || '').startsWith('37.2')) ||
      [...snaps].sort((a, b) => b.dataVersion - a.dataVersion)[0];
    if (preferred) await loadVersion(preferred.dataVersion);
  }

  function hasGold(id: number) {
    return goldIds.value.has(Number(id));
  }

  function tabCount(key: TabKey): number {
    const tab = TABS.find((t) => t.key === key);
    if (!tab) return 0;
    if (tab.pool) return pool.value[tab.pool].filter((c) => tagOf(c) !== 'removed').length;
    return cards.value.filter((c) => c.type === tab.type && !c.token).length;
  }

  return {
    snapshots,
    dataVersion,
    cards,
    dicts,
    goldIds,
    pool,
    changedIds,
    changedMap,
    overrides,
    baseMap,
    removedCards,
    loading,
    error,
    current,
    versionTag,
    baseVersion,
    patch,
    season,
    init,
    loadVersion,
    getCardsOf,
    hasGold,
    tabCount,
    tagOf,
    tagsOf,
    diffOf,
    changeStats,
    removedOfTab,
  };
});

