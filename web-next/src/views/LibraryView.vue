<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { TABS, useCardsStore } from '../stores/cards';
import { useUiStore } from '../stores/ui';
import { useReviewsStore } from '../stores/reviews';
import { useCompareStore } from '../stores/compare';
import { useProjectionStore } from '../stores/projection';
import { imgUrl, poolImgUrl } from '../api/local';
import { asset } from '../utils/asset';
import type { Card, PoolCard, TabKey } from '../types';
import CardTile from '../components/CardTile.vue';

const cards = useCardsStore();
const ui = useUiStore();
const reviews = useReviewsStore();
const cmp = useCompareStore();
const proj = useProjectionStore();

onMounted(() => reviews.load());

const TIER_TABS: TabKey[] = ['minion', 'tavern', 'spell', 'timewarp', 'buddy'];
const RACE_TABS: TabKey[] = ['minion', 'timewarp', 'buddy', 'trinket'];
const TOP_KEYWORDS = 12;

const tabDef = computed(() => TABS.find((t) => t.key === ui.tab)!);
const showTier = computed(() => TIER_TABS.includes(ui.tab));
const showRace = computed(() => RACE_TABS.includes(ui.tab));
const showKeyword = computed(() => ui.tab === 'minion');
const keywords = computed(() =>
  (cards.dicts?.filter.keyword_list ?? []).filter((k) => k.id !== 0)
);
const kwExpanded = ref(false);
const visibleKeywords = computed(() =>
  kwExpanded.value ? keywords.value : keywords.value.slice(0, TOP_KEYWORDS)
);
const races = computed(() => (cards.dicts?.minionTypes ?? []).filter((r) => r.id !== -1));
const isLatest = computed(() => (cards.patch || '').startsWith('37.2'));
const showRemovedOnly = computed(() => ui.changes.includes('removed'));
const showTokens = ref(false);
const tokenCount = computed(() => cards.cards.filter((c) => c.token).length);

type Item = { kind: 'card'; card: Card } | { kind: 'pool'; card: PoolCard };

/** 已不在当前英雄池、但本次有改动的英雄（如被轮换的香蕉明猩），改动筛选时补进来 */
const extraChangedHeroes = computed<Item[]>(() => {
  if (ui.tab !== 'hero') return [];
  const have = new Set(cards.cards.filter((c) => c.type === '英雄').map((c) => c.id));
  const out: Item[] = [];
  for (const [id, entry] of cards.changedMap) {
    if (have.has(id)) continue;
    const ov = cards.overrides[String(id)];
    const section = ov?.section || entry.section || '';
    if (!String(section).includes('英雄')) continue;
    out.push({
      kind: 'card',
      card: {
        id,
        name: entry.name,
        text: String(entry.after || entry.before || ''),
        tier: 0,
        type: '英雄',
        attack: null,
        health: 0,
        keywordIds: [],
        minionTypeIds: [],
      },
    });
  }
  return out;
});

const sourceItems = computed<Item[]>(() => {
  const tab = tabDef.value;
  const base: Item[] = tab.pool
    ? cards.pool[tab.pool]
        .filter((c) => (showRemovedOnly.value ? cards.tagOf(c) === 'removed' : cards.tagOf(c) !== 'removed'))
        .map((c) => ({ kind: 'pool' as const, card: c }))
    : cards.cards.filter((c) => c.type === tab.type && (!c.token || showTokens.value)).map((c) => ({ kind: 'card' as const, card: c }));
  if (ui.tab === 'hero' && ui.changes.includes('diff')) return [...base, ...extraChangedHeroes.value];
  return base;
});
const archivedHeroIds = computed(
  () => new Set(extraChangedHeroes.value.map((it) => it.card.id))
);

function raceIdsOf(c: Card | PoolCard): number[] {
  const ids = (c.minionTypeIds || []).filter((x) => x > 0);
  return ids.length ? ids : [0];
}

function passesBase(card: Card | PoolCard): boolean {
  const words = ui.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length) {
    const hay = `${card.name || ''} ${card.text || ''}`.toLowerCase();
    if (!words.every((w) => hay.includes(w))) return false;
  }
  if (ui.tiers.length && !ui.tiers.includes(card.tier || 0)) return false;
  if (ui.races.length) {
    const mine = raceIdsOf(card);
    if (!ui.races.some((r) => mine.includes(r))) return false;
  }
  if (ui.keywords.length) {
    const mine = card.keywordIds || [];
    if (!ui.keywords.some((k) => mine.includes(k))) return false;
  }
  const c = card as Card;
  if (ui.modes.length === 1) {
    if (ui.modes.includes('solos') && c.duosOnly) return false;
    if (ui.modes.includes('duos') && c.solosOnly) return false;
  }
  if (ui.size && 'size' in card && (card as PoolCard).size !== ui.size) return false;
  if (ui.tab === 'timewarp' && ui.kind) {
    const isMinion = 'dbfId' in card
      ? (card as PoolCard).type === 'MINION'
      : (card as Card).type === '随从';
    if (ui.kind === 'minion' ? !isMinion : isMinion) return false;
  }
  const cid = 'dbfId' in card ? card.dbfId : card.id;
  if (ui.notesOnly && !reviews.has(cid)) return false;
  return true;
}

const baseList = computed<Item[]>(() => sourceItems.value.filter((it) => passesBase(it.card)));
const removedItems = computed<Item[]>(() =>
  cards
    .removedOfTab(ui.tab)
    .map((c) => ({ kind: 'card' as const, card: c }))
    .filter((it) => passesBase(it.card))
);

const poolRemovedCount = computed(() =>
  tabDef.value.pool ? cards.pool[tabDef.value.pool].filter((c) => cards.tagOf(c) === 'removed').length : 0
);

const stats = computed(() => {
  const s = { new: 0, returning: 0, diff: 0, removed: removedItems.value.length };
  for (const it of baseList.value) {
    const tags = cards.tagsOf(it.card);
    if (tags.includes('new')) s.new += 1;
    if (tags.includes('returning')) s.returning += 1;
    if (tags.includes('diff')) s.diff += 1;
    // 时空扭曲/伙伴等池卡的移除标记在 changeType 上，不在 removedCards 里
    if (cards.tagOf(it.card) === 'removed') s.removed += 1;
  }
  if (tabDef.value.pool && !showRemovedOnly.value) s.removed += poolRemovedCount.value;
  if (ui.tab === 'hero' && !ui.changes.includes('diff')) s.diff += extraChangedHeroes.value.length;
  return s;
});
const totalCount = computed(() => baseList.value.length);

function sortItems(arr: Item[]): Item[] {
  const dir = ui.sort === 'tier-desc' ? -1 : 1;
  return arr.sort((a, b) => {
    const at = a.card.tier || 0;
    const bt = b.card.tier || 0;
    if (at !== bt) return dir * (at - bt);
    return (a.card.name || '').localeCompare(b.card.name || '', 'zh');
  });
}

const list = computed<Item[]>(() => {
  let arr: Item[];
  if (showRemovedOnly.value) {
    arr = tabDef.value.pool
      ? baseList.value.filter((it) => cards.tagOf(it.card) === 'removed')
      : removedItems.value;
  } else {
    arr = baseList.value;
    if (ui.changes.length) {
      arr = arr.filter((it) => {
        const tags = cards.tagsOf(it.card);
        return tags.some((t) => ui.changes.includes(t));
      });
    }
  }
  return sortItems([...arr]);
});

watch(
  list,
  (items) => {
    ui.setNavList(
      items.map((it) =>
        it.kind === 'card'
          ? { kind: 'card' as const, card: it.card as Card }
          : { kind: 'pool' as const, card: it.card as PoolCard }
      )
    );
  },
  { immediate: true }
);

function raceNames(ids?: number[]): string {
  if (!ids?.length) return '';
  const map = new Map((cards.dicts?.minionTypes ?? []).map((r) => [r.id, r.name]));
  return ids
    .filter((id) => id > 0)
    .map((id) => map.get(id) || '')
    .filter(Boolean)
    .join('/');
}

function tileOf(item: Item) {
  const c = item.card;
  if (item.kind === 'card') {
    const removed = !!c.removed;
    return {
      id: c.id,
      name: c.name,
      img: removed && c.id < 0 ? '' : imgUrl(c, false),
      gold: !removed && cards.hasGold(c.id),
      tier: c.tier || 0,
      attack: c.attack,
      health: c.health,
      type: c.type,
      races: raceNames(c.minionTypeIds),
      tags: cards.tagsOf(c),
      archivedHero: archivedHeroIds.value.has(c.id),
      note: reviews.get(c.id).tier || (reviews.has(c.id) ? '✎' : ''),
      compared: proj.building ? proj.hasBuild(c.id) : cmp.has(c.id),
      removed,
      picking: cmp.picking || !!proj.building,
    };
  }
  return {
    id: c.dbfId,
    name: c.name,
    img: poolImgUrl(c, false),
    gold: cards.hasGold(c.dbfId),
    tier: c.tier || 0,
    attack: c.attack,
    health: c.health || 0,
    type: c.type === 'MINION' ? '随从' : '法术',
    races: raceNames(c.minionTypeIds),
    owner: c.owner,
    tags: cards.tagsOf(c),
    note: reviews.get(c.dbfId).tier || (reviews.has(c.dbfId) ? '✎' : ''),
    compared: proj.building ? proj.hasBuild(c.dbfId) : cmp.has(c.dbfId),
    removed: c.changeType === 'removed',
    picking: cmp.picking || !!proj.building,
  };
}

function open(item: Item) {
  if (proj.building) {
    proj.toggleBuild(item.kind === 'card' ? item.card.id : item.card.dbfId);
    return;
  }
  if (cmp.picking) {
    const ok = cmp.toggle(item.kind, item.card);
    if (!ok) ui.showToast(`最多 ${cmp.MAX} 张对比卡`, 'err');
    return;
  }
  if (item.kind === 'card') ui.openCard(item.card);
  else ui.openPool(item.card);
}
</script>

<template>
  <section class="library" :class="{ picking: cmp.picking || !!proj.building }">
    <div class="sticky-head">
      <div class="head">
        <div class="title">
          <h1>{{ tabDef.label }}</h1>
          <p class="muted">
            {{ cards.patch }} · {{ cards.season }} · 共 {{ list.length }} 张
            <span v-if="cards.loading"> · 加载中…</span>
          </p>
        </div>
        <div class="toolbar-right">
          <div class="mode-icons" title="单打 / 双打（都选=全部）">
            <button
              type="button"
              :class="{ on: ui.modes.includes('solos') }"
              title="单打"
              @click="ui.toggleMode('solos')"
            >
              <img :src="asset('mode-solo.png')" alt="单打" />
            </button>
            <button
              type="button"
              :class="{ on: ui.modes.includes('duos') }"
              title="双打"
              @click="ui.toggleMode('duos')"
            >
              <img :src="asset('mode-duo.png')" alt="双打" />
            </button>
          </div>
          <select v-model="ui.sort" class="select">
            <option value="tier-asc">星级：从低到高</option>
            <option value="tier-desc">星级：从高到低</option>
          </select>
          <button class="btn ghost" type="button" @click="ui.resetFilters()">清空筛选</button>
        </div>
      </div>

      <div class="filters">
        <div v-if="isLatest" class="chip-row change-row">
          <button
            type="button"
            class="chip"
            :class="{ active: !ui.changes.length }"
            @click="ui.toggleChange('')"
          >
            全部 <em>{{ totalCount }}</em>
          </button>
          <button
            type="button"
            class="chip"
            :class="{ active: ui.changes.includes('new') }"
            @click="ui.toggleChange('new')"
          >
            新增 <em>{{ stats.new }}</em>
          </button>
          <button
            type="button"
            class="chip"
            :class="{ active: ui.changes.includes('returning') }"
            @click="ui.toggleChange('returning')"
          >
            回归 <em>{{ stats.returning }}</em>
          </button>
          <button
            type="button"
            class="chip"
            :class="{ active: ui.changes.includes('diff') }"
            @click="ui.toggleChange('diff')"
          >
            改动 <em>{{ stats.diff }}</em>
          </button>
          <button
            type="button"
            class="chip removed"
            :class="{ active: ui.changes.includes('removed') }"
            @click="ui.toggleChange('removed')"
          >
            移除 <em>{{ stats.removed }}</em>
          </button>
        </div>

        <div v-if="ui.tab === 'minion' && tokenCount" class="chip-row">
          <span class="fl">衍生</span>
          <button
            type="button"
            class="chip"
            :class="{ active: showTokens }"
            :title="showTokens ? '隐藏不可购买的衍生随从' : '显示不可购买的衍生随从'"
            @click="showTokens = !showTokens"
          >
            {{ showTokens ? '隐藏衍生' : '显示衍生' }} <em>{{ tokenCount }}</em>
          </button>
        </div>

        <div v-if="showTier" class="chip-row">
          <span class="fl">星级</span>
          <button
            v-for="t in [1, 2, 3, 4, 5, 6, 7]"
            :key="t"
            type="button"
            class="star-chip"
            :class="{ on: ui.tiers.includes(t) }"
            :title="`${t} 星（可多选，再点取消）`"
            @click="ui.toggleTier(t)"
          >
            <img :src="asset(`tiers/${t}.png`)" :alt="`${t}星`" />
          </button>
        </div>

        <div v-if="showRace" class="chip-row">
          <span class="fl">种族</span>
          <button
            v-for="r in races"
            :key="r.id"
            type="button"
            class="chip race-chip"
            :class="{ active: ui.races.includes(r.id) }"
            @click="ui.toggleRace(r.id)"
          >
            {{ r.name }}
          </button>
          <button
            type="button"
            class="chip"
            :class="{ active: ui.races.includes(0) }"
            @click="ui.toggleRace(0)"
          >
            无种族
          </button>
          <button v-if="ui.races.length" type="button" class="chip" @click="ui.races = []">全部</button>
        </div>

        <div v-if="showKeyword" class="chip-row">
          <span class="fl">关键词</span>
          <button
            v-for="k in visibleKeywords"
            :key="k.id"
            type="button"
            class="chip"
            :class="{ active: ui.keywords.includes(k.id) }"
            @click="ui.toggleKeyword(k.id)"
          >
            {{ k.name }}
          </button>
          <button
            v-if="keywords.length > TOP_KEYWORDS"
            type="button"
            class="chip more"
            @click="kwExpanded = !kwExpanded"
          >
            {{ kwExpanded ? '收起' : `更多 ${keywords.length - TOP_KEYWORDS}…` }}
          </button>
          <button v-if="ui.keywords.length" type="button" class="chip" @click="ui.keywords = []">全部</button>
        </div>

        <div class="chip-row">
          <span class="fl">其它</span>
          <button
            type="button"
            class="chip"
            :class="{ active: ui.notesOnly }"
            @click="ui.notesOnly = !ui.notesOnly"
          >
            仅看已评 ({{ reviews.count() }})
          </button>
          <template v-if="ui.tab === 'timewarp'">
            <button type="button" class="chip" :class="{ active: !ui.kind }" @click="ui.kind = ''">全部类型</button>
            <button type="button" class="chip" :class="{ active: ui.kind === 'minion' }" @click="ui.kind = 'minion'">
              随从
            </button>
            <button type="button" class="chip" :class="{ active: ui.kind === 'spell' }" @click="ui.kind = 'spell'">
              酒馆法术
            </button>
          </template>
          <template v-if="ui.tab === 'timewarp' || ui.tab === 'trinket'">
            <button type="button" class="chip" :class="{ active: !ui.size }" @click="ui.size = ''">全部大小</button>
            <button type="button" class="chip" :class="{ active: ui.size === 'small' }" @click="ui.size = 'small'">
              小型
            </button>
            <button type="button" class="chip" :class="{ active: ui.size === 'large' }" @click="ui.size = 'large'">
              大型
            </button>
          </template>
          <span v-if="proj.building" class="pick-hint">投屏选卡模式：点卡面加入/移除</span><span v-else-if="cmp.picking" class="pick-hint">选卡模式：点卡面加入/移除对比</span>
        </div>
      </div>
    </div>

    <div v-if="cards.error" class="empty">{{ cards.error }}</div>
    <div v-else-if="cards.loading && !list.length" class="empty">正在加载卡牌…</div>
    <div v-else-if="!list.length" class="empty">
      {{ showRemovedOnly ? '这个页签没有已移除的卡' : '没有符合条件的卡牌' }}
    </div>
    <div v-else class="grid">
      <CardTile
        v-for="item in list"
        :key="item.kind + ':' + item.card.id"
        v-bind="tileOf(item)"
        @open="open(item)"
      />
    </div>
  </section>
</template>

<style scoped>
.library {
  padding: 0 22px 80px;
}
.library.picking .grid {
  cursor: crosshair;
}
.sticky-head {
  position: sticky;
  top: 0;
  z-index: 18;
  margin: 0 -22px;
  padding: 12px 22px 10px;
  background: var(--bg);
  border-bottom: 1px solid var(--line);
  box-shadow: 0 8px 18px rgba(60, 40, 20, 0.08);
}
.head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}
h1 {
  font-family: var(--serif);
  font-size: 24px;
  margin: 0 0 2px;
  letter-spacing: 0.5px;
}
.title p {
  margin: 0;
  font-size: 12px;
}
.toolbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.mode-icons {
  display: flex;
  gap: 4px;
  padding: 3px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--panel);
}
.mode-icons button {
  width: 30px;
  height: 26px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: transparent;
  padding: 2px;
  opacity: 0.45;
  transition: all 0.14s;
}
.mode-icons button img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.mode-icons button:hover {
  opacity: 0.8;
}
.mode-icons button.on {
  opacity: 1;
  background: var(--gold-dim);
  border-color: var(--gold);
}
.filters {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.chip-row {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  align-items: center;
}
.fl {
  font-size: 11px;
  color: var(--muted);
  min-width: 34px;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 27px;
  border: 1px solid var(--line);
  background: linear-gradient(180deg, var(--panel), var(--panel-2));
  color: var(--muted);
  border-radius: 999px;
  padding: 3px 11px;
  font-size: 12px;
  transition: all 0.14s;
}
.chip em {
  font-style: normal;
  color: var(--muted-2);
  font-size: 11px;
}
.chip:hover {
  color: var(--text);
  border-color: var(--gold);
  transform: translateY(-1px);
}
.chip.active {
  color: #f9eeda;
  border-color: #3d2a15;
  background: linear-gradient(180deg, #7a5533, #5d3f24);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18);
}
.chip.active em {
  color: #f1dfc2;
}
.chip.removed.active {
  color: #fff;
  border-color: #7d2a20;
  background: linear-gradient(180deg, #b8493b, #8f3126);
}
.chip.removed.active em {
  color: #ffe9e4;
}
.chip.more {
  border-style: dashed;
}
.star-chip {
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  background: transparent;
  box-shadow: none;
  -webkit-appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  opacity: 0.38;
  transition: opacity 0.12s ease, transform 0.12s ease, filter 0.12s;
}
.star-chip img {
  width: 30px;
  height: 32px;
  object-fit: contain;
}
.star-chip:hover {
  opacity: 0.8;
  transform: translateY(-1px);
}
.star-chip:focus {
  outline: none;
}
.star-chip:focus-visible {
  outline: 2px solid var(--gold);
  outline-offset: 2px;
}
.star-chip.on {
  opacity: 1;
  transform: translateY(-1px) scale(1.06);
  filter: drop-shadow(0 0 5px rgba(184, 134, 11, 0.65)) brightness(1.08);
}
.pick-hint {
  font-size: 12px;
  color: var(--gold-2);
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 14px;
  padding-top: 14px;
}
.empty {
  padding: 60px 0;
  text-align: center;
  color: var(--muted);
  font-size: 14px;
}
@media (max-width: 900px) {
  .sticky-head {
    max-height: 46vh;
    overflow: auto;
  }
  .head {
    flex-direction: column;
    align-items: flex-start;
  }
  .toolbar-right {
    width: 100%;
    justify-content: flex-end;
    flex-wrap: wrap;
  }
}
@media (max-width: 700px) {
  .library {
    padding: 0 14px 60px;
  }
  .sticky-head {
    margin: 0 -14px;
    padding: 10px 14px;
  }
  .grid {
    grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
    gap: 10px;
  }
}
</style>











