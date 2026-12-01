<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { useUiStore, selectedId, type Selected } from '../stores/ui';
import { useCardsStore } from '../stores/cards';
import { useCompareStore } from '../stores/compare';
import { useReviewsStore } from '../stores/reviews';
import { exportOne, exportZipVariants, type ExportItem, type ImageVariant } from '../utils/exportImage';
import { exportWordDoc, buildWordText, downloadWordText, type WordCard, type WordVariant } from '../utils/exportDocx';
import type { Card, PoolCard } from '../types';

const ui = useUiStore();
const cards = useCardsStore();
const cmp = useCompareStore();
const reviews = useReviewsStore();

const busy = ref(false);
const progress = ref({ done: 0, total: 0, label: '' });
const variants = reactive({ normal: true, gold: false });

function picked(v: { normal: boolean; gold: boolean }): WordVariant[] {
  const out: WordVariant[] = [];
  if (v.normal) out.push('normal');
  if (v.gold) out.push('gold');
  return out;
}

const current = computed(() => {
  const s = ui.selected;
  if (!s) return null;
  const id = selectedId(s);
  return {
    item: { id, name: s.card.name, artOld: (s.card as Card).artOld, gold: cards.hasGold(id) } as ExportItem,
    gold: cards.hasGold(id),
  };
});

function typeOf(c: Card | PoolCard) {
  if ((c as PoolCard).type === 'MINION') return '随从';
  if ((c as PoolCard).type === 'SPELL') return '酒馆法术';
  return (c as Card).type || '';
}
function racesOf(c: Card | PoolCard) {
  const map = new Map((cards.dicts?.minionTypes ?? []).map((r) => [r.id, r.name]));
  return (c.minionTypeIds || [])
    .filter((id) => id > 0)
    .map((id) => map.get(id) || '')
    .filter(Boolean)
    .join(' / ');
}
function keywordsOf(c: Card | PoolCard) {
  const map = new Map((cards.dicts?.filter.keyword_list ?? []).map((k) => [k.id, k.name]));
  return ((c as Card).keywordIds || [])
    .map((id) => map.get(id) || '')
    .filter(Boolean)
    .join('、');
}
function diffOfCard(c: Card | PoolCard): WordCard['diff'] {
  if (!('dbfId' in c)) {
    const d = cards.diffOf(c as Card);
    if (!d) return undefined;
    const fmt = (v: unknown) => (Array.isArray(v) ? v.join('/') : v == null ? '' : String(v));
    return {
      before: d.before,
      after: d.after,
      oldStats: fmt(d.oldStats),
      newStats: fmt(d.newStats),
    };
  }
  return undefined;
}

function toWordCard(s: Selected): WordCard {
  const c = s.card;
  const id = selectedId(s);
  const r = reviews.get(id);
  const w: WordCard = {
    id,
    name: c.name,
    type: typeOf(c),
    tier: c.tier || 0,
    attack: c.attack ?? null,
    health: c.health ?? null,
    races: racesOf(c),
    keywords: keywordsOf(c),
    text: c.text || '',
    artOld: (c as Card).artOld,
    rating: r.tier || '',
    note: r.text || '',
  };
  const d = diffOfCard(c);
  if (d) w.diff = d;
  return w;
}

const filterCards = computed(() => ui.navList.map(toWordCard));
const currentWord = computed<WordCard[]>(() => (ui.selected ? [toWordCard(ui.selected)] : []));
const compareCards = computed(() => cmp.items.map((x) => ({
  id: x.id,
  name: x.card.name,
  type: typeOf(x.card),
  tier: x.card.tier || 0,
  attack: x.card.attack ?? null,
  health: x.card.health ?? null,
  races: racesOf(x.card),
  keywords: keywordsOf(x.card),
  text: x.card.text || '',
  artOld: (x.card as Card).artOld,
  rating: reviews.get(x.id).tier || '',
  note: reviews.get(x.id).text || '',
  diff: diffOfCard(x.card),
})));

const noteCards = computed<WordCard[]>(() => {
  const map = new Map<number, Card | PoolCard>();
  for (const c of cards.cards) map.set(c.id, c);
  for (const c of [...cards.pool.timewarp, ...cards.pool.buddy]) map.set(c.dbfId, c);
  const out: WordCard[] = [];
  for (const [id, r] of Object.entries(reviews.reviews)) {
    if (!r || (!r.tier && !r.text)) continue;
    const c = map.get(Number(id));
    out.push({
      id: Number(id),
      name: c?.name || `#${id}`,
      type: c ? typeOf(c) : '',
      tier: c?.tier || 0,
      attack: c?.attack ?? null,
      health: c?.health ?? null,
      races: c ? racesOf(c) : '',
      keywords: c ? keywordsOf(c) : '',
      text: c?.text || '',
      artOld: (c as Card)?.artOld,
      rating: r.tier || '',
      note: r.text || '',
      diff: c ? diffOfCard(c) : undefined,
    });
  }
  const score: Record<string, number> = { 夯: 5, 顶级: 4, 人上人: 3, NPC: 2, 拉完了: 1 };
  return out.sort((a, b) => (score[b.rating || ''] || 0) - (score[a.rating || ''] || 0) || a.name.localeCompare(b.name, 'zh'));
});

function metaText() {
  return `${cards.patch || ''}${cards.season ? ' · ' + cards.season : ''}`.trim();
}
function safe(s: string) {
  return String(s || '').replace(/[\\/:*?"<>|]/g, '_');
}


function confirmLarge(n: number, what: string) {
  if (n <= 80) return true;
  return confirm(`${what}共 ${n} 张，Word 会比较大，继续导出？`);
}

async function word(
  kind: 'current' | 'filter' | 'compare' | 'notes',
  items: WordCard[],
  title: string
) {
  const v = picked(variants);
  if (!v.length) {
    ui.showToast('至少勾选「普通」或「金色」', 'err');
    return;
  }
  if (!items.length) {
    ui.showToast('没有可导出的内容', 'err');
    return;
  }
  if (!confirmLarge(items.length, title)) return;
  busy.value = true;
  progress.value = { done: 0, total: items.length * v.length, label: title };
  try {
    await exportWordDoc({
      title,
      meta: metaText(),
      items,
      variants: v,
      includeNotes: true,
      filename: `TavernCas-${safe(title)}-${safe(cards.patch || '')}.docx`,
      onProgress: (done, total) => {
        progress.value = { done, total, label: title };
      },
    });
    ui.showToast(`已导出 ${items.length} 张 Word`);
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : 'Word 导出失败', 'err');
  } finally {
    busy.value = false;
  }
}

function txt(kind: 'current' | 'filter' | 'compare' | 'notes', items: WordCard[], title: string) {
  if (!items.length) {
    ui.showToast('没有可导出的内容', 'err');
    return;
  }
  const text = buildWordText({ title, meta: metaText(), items, includeNotes: true });
  downloadWordText(text, `TavernCas-${safe(title)}-${safe(cards.patch || '')}.txt`);
  ui.showToast(`已导出 ${items.length} 张 TXT`);
}

async function png() {
  if (!current.value) return;
  const selected = picked(variants);
  if (!selected.length) {
    ui.showToast('至少勾选「普通」或「金色」', 'err');
    return;
  }
  busy.value = true;
  try {
    for (const v of selected) await exportOne(current.value.item, v === 'gold');
    ui.showToast(`已导出 ${selected.length} 张图片`);
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '导出失败', 'err');
  } finally {
    busy.value = false;
  }
}

async function batch(kind: 'filter' | 'compare') {
  const selected: ImageVariant[] = picked(variants);
  if (!selected.length) {
    ui.showToast('至少勾选「普通」或「金色」', 'err');
    return;
  }
  const items: ExportItem[] = kind === 'filter' ? ui.navList.map((s) => ({
    id: selectedId(s),
    name: s.card.name,
    artOld: (s.card as Card).artOld,
  })) : cmp.items.map((x) => ({ id: x.id, name: x.card.name, artOld: (x.card as Card).artOld }));
  if (!items.length) {
    ui.showToast('没有可导出的卡牌', 'err');
    return;
  }
  const total = items.length * selected.length;
  if (total > 200 && !confirm(`共 ${total} 张图片，PNG 打包可能较慢，继续？`)) return;
  busy.value = true;
  progress.value = { done: 0, total, label: kind === 'filter' ? '当前筛选' : '对比组' };
  try {
    const n = await exportZipVariants(items, selected, (done, total) => {
      progress.value = { done, total, label: kind === 'filter' ? '当前筛选' : '对比组' };
    });
    ui.showToast(`已导出 ${n} 张图片`);
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '导出失败', 'err');
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="overlay" @click.self="ui.exportOpen = false">
    <div class="modal">
      <header class="head">
        <h3>导出</h3>
        <button class="close" type="button" aria-label="关闭" @click="ui.exportOpen = false">✕</button>
      </header>

      <section class="block">
        <div class="block-title">
          <b>图片版本</b>
          <span class="hint">影响下方所有导出选项</span>
        </div>
        <div class="variants">
          <label><input v-model="variants.normal" type="checkbox" />普通</label>
          <label><input v-model="variants.gold" type="checkbox" />金色</label>
          <span class="hint">两者可同时勾选；同时影响下方所有 Word 和图片导出</span>
        </div>
      </section>

      <section v-if="current" class="block">
        <div class="block-title">
          <b>当前卡</b>
          <span class="muted">{{ current.item.name }}</span>
        </div>
        <div class="row">
          <button class="btn" type="button" :disabled="busy" @click="word('current', currentWord, '当前卡')">
            导出 Word（带图）
          </button>
          <button class="btn" type="button" :disabled="busy" @click="txt('current', currentWord, '当前卡')">
            导出 TXT
          </button>
          <button class="btn ghost" type="button" :disabled="busy" @click="png">导出 PNG</button>
        </div>
      </section>

      <section class="block">
        <div class="block-title">
          <b>当前筛选结果</b>
          <span class="muted">{{ filterCards.length }} 张</span>
        </div>
        <div class="row">
          <button class="btn" type="button" :disabled="busy || !filterCards.length" @click="word('filter', filterCards, '当前筛选结果')">
            导出 Word（带图）
          </button>
          <button class="btn" type="button" :disabled="busy || !filterCards.length" @click="txt('filter', filterCards, '当前筛选结果')">
            导出 TXT
          </button>
        </div>
        <div class="row">
          <button class="btn ghost" type="button" :disabled="busy || !filterCards.length" @click="batch('filter')">导出图片 ZIP</button>
        </div>
      </section>

      <section class="block">
        <div class="block-title">
          <b>对比组</b>
          <span class="muted">{{ compareCards.length }} 张</span>
        </div>
        <div class="row">
          <button class="btn" type="button" :disabled="busy || !compareCards.length" @click="word('compare', compareCards, '对比组')">
            导出 Word（带图）
          </button>
          <button class="btn" type="button" :disabled="busy || !compareCards.length" @click="txt('compare', compareCards, '对比组')">
            导出 TXT
          </button>
        </div>
        <div class="row">
          <button class="btn ghost" type="button" :disabled="busy || !compareCards.length" @click="batch('compare')">导出图片 ZIP</button>
        </div>
      </section>

      <section class="block">
        <div class="block-title">
          <b>评分与批注</b>
          <span class="muted">{{ noteCards.length }} 张（本地）</span>
        </div>
        <div class="row">
          <button class="btn" type="button" :disabled="busy || !noteCards.length" @click="word('notes', noteCards, '评分与批注')">
            导出 Word（带图）
          </button>
          <button class="btn" type="button" :disabled="busy || !noteCards.length" @click="txt('notes', noteCards, '评分与批注')">
            导出 TXT
          </button>
        </div>
      </section>

      <div v-if="busy" class="progress">
        <div class="bar">
          <span :style="{ width: (progress.total ? (progress.done / progress.total) * 100 : 0) + '%' }" />
        </div>
        <p class="muted small">
          {{ progress.label }}：{{ progress.done }} / {{ progress.total }}
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgba(20, 12, 4, 0.62);
  backdrop-filter: blur(4px);
}
.modal {
  width: min(620px, 100%);
  max-height: 90vh;
  overflow: auto;
  background: var(--modal-bg);
  border: 1px solid var(--line-2);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  border-bottom: 1px solid var(--line);
}
h3 {
  margin: 0;
  font-family: var(--serif);
  font-size: 18px;
}
.close {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 1px solid var(--line-2);
  background: var(--panel);
  color: var(--text);
}
.block {
  padding: 12px 18px;
  border-bottom: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.block-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 13px;
}
.row {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.variants {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: var(--muted);
}
.variants label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
}
.hint,
.small {
  font-size: 11px;
  margin: 0;
}
.progress {
  padding: 12px 18px;
}
.bar {
  height: 6px;
  border-radius: 999px;
  background: var(--panel-2);
  overflow: hidden;
}
.bar span {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, var(--gold), #e8b45a);
  transition: width 0.2s;
}
.progress p {
  margin: 6px 0 0;
}
</style>







