<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useCardsStore } from '../stores/cards';
import { useCompareStore } from '../stores/compare';
import { imgUrl, poolImgUrl } from '../api/local';
import Lightbox from './Lightbox.vue';
import type { Card, PoolCard } from '../types';

const cards = useCardsStore();
const cmp = useCompareStore();

const selectedId = ref<number | null>(null);
const dragIndex = ref<number | null>(null);
const lightboxOpen = ref(false);

const selected = computed(() => {
  const item = cmp.items.find((x) => x.id === selectedId.value) || cmp.items[0];
  return item || null;
});

watch(
  () => cmp.items.map((x) => x.id),
  (ids) => {
    if (!ids.length) {
      selectedId.value = null;
      return;
    }
    if (!selectedId.value || !ids.includes(selectedId.value)) selectedId.value = ids[0];
  },
  { immediate: true }
);

const diff = computed(() => {
  const it = selected.value;
  if (!it || it.kind !== 'card') return null;
  return cards.diffOf(it.card as Card);
});

function isMinion(c: Card | PoolCard) {
  return (c as Card).type === '随从' || (c as PoolCard).type === 'MINION';
}
function typeLabel(c: Card | PoolCard) {
  if ((c as PoolCard).type === 'MINION') return '随从';
  if ((c as PoolCard).type === 'SPELL') return '酒馆法术';
  return (c as Card).type || '';
}
function img(c: Card | PoolCard) {
  return (c as PoolCard).dbfId ? poolImgUrl(c as PoolCard, false) : imgUrl(c as Card, false);
}
function goldImg(c: Card | PoolCard) {
  return (c as PoolCard).dbfId ? poolImgUrl(c as PoolCard, true) : imgUrl(c as Card, true);
}
function races(c: Card | PoolCard) {
  const map = new Map((cards.dicts?.minionTypes ?? []).map((r) => [r.id, r.name]));
  return (c.minionTypeIds || [])
    .filter((id) => id > 0)
    .map((id) => map.get(id) || '')
    .filter(Boolean)
    .join(' / ');
}
function keywords(c: Card | PoolCard) {
  const map = new Map((cards.dicts?.filter.keyword_list ?? []).map((k) => [k.id, k.name]));
  return ((c as Card).keywordIds || [])
    .map((id) => map.get(id) || '')
    .filter(Boolean)
    .join('、');
}
function tier(c: Card | PoolCard) {
  return c.tier || 0;
}
function plain(s?: string) {
  return String(s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}
function statRows() {
  const d = diff.value;
  if (!d || !d.oldStats || !d.newStats) return [];
  const rows: Array<{ label: string; before: string; after: string }> = [];
  const o = d.oldStats;
  const n = d.newStats;
  if ((o[1] ?? 0) !== (n[1] ?? 0) || (o[2] ?? 0) !== (n[2] ?? 0)) {
    rows.push({
      label: '攻击 / 生命',
      before: `${o[1] ?? '?'} / ${o[2] ?? '?'}`,
      after: `${n[1] ?? '?'} / ${n[2] ?? '?'}`,
    });
  }
  if ((o[0] ?? 0) !== (n[0] ?? 0)) {
    rows.push({ label: '星级', before: o[0] ? String(o[0]) : '—', after: n[0] ? String(n[0]) : '—' });
  }
  return rows;
}
const diffText = computed(() => {
  const d = diff.value;
  if (!d) return null;
  const b = plain(d.before);
  const a = plain(d.after);
  if (!b && !a) return null;
  if (b === a) return null;
  return { before: b || '—', after: a || '—' };
});
const diffImages = computed(() => {
  const d = diff.value;
  if (!d) return null;
  const aid = d.afterImageId ? String(d.afterImageId) : '';
  const bid = d.beforeImageId ? String(d.beforeImageId) : aid;
  if (!aid || !bid) return null;
  return { before: `/data/images/${bid}-old-n.webp`, after: `/data/images/${aid}-n.webp` };
});

function pick(id: number) {
  selectedId.value = id;
}
function onDragStart(i: number, e: DragEvent) {
  dragIndex.value = i;
  e.dataTransfer?.setData('text/plain', String(i));
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
}
function onDrop(i: number) {
  if (dragIndex.value !== null && dragIndex.value !== i) cmp.reorder(dragIndex.value, i);
  dragIndex.value = null;
}
function close() {
  cmp.clear();
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') close();
}
onMounted(() => window.addEventListener('keydown', onKey));
onUnmounted(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="overlay" @click.self="close">
    <div class="modal">
      <header class="head">
        <div>
          <h3>卡牌对比 <span class="muted">{{ cmp.items.length }} / {{ cmp.MAX }}</span></h3>
          <p class="muted small">拖动缩略图排序，点击查看详情；旧版数据 {{ cards.baseVersion === 2 ? '37.0.3' : '37.2' }}</p>
        </div>
        <div class="head-actions">
          <button class="btn ghost" type="button" @click="cmp.resumePicking()">＋ 继续添加</button>
          <button class="btn ghost" type="button" @click="cmp.clear()">清空</button>
          <button class="close" type="button" aria-label="关闭" @click="close">✕</button>
        </div>
      </header>

      <div class="strip">
        <div
          v-for="(it, i) in cmp.items"
          :key="it.id"
          class="chip"
          :class="{ active: selected && selected.id === it.id, dragging: dragIndex === i }"
          draggable="true"
          @click="pick(it.id)"
          @dragstart="onDragStart(i, $event)"
          @dragend="dragIndex = null"
          @dragover.prevent
          @drop="onDrop(i)"
        >
          <img :src="img(it.card)" :alt="it.card.name" />
          <span class="chip-name">{{ it.card.name }}</span>
          <button class="x" type="button" title="移除" @click.stop="cmp.remove(it.id)">✕</button>
        </div>
      </div>

      <div v-if="selected" class="panel">
        <div class="panel-art">
          <img
            :src="img(selected.card)"
            :alt="selected.card.name"
            title="点击查看大图"
            @click="lightboxOpen = true"
          />
        </div>
        <div class="panel-body">
          <h2>{{ selected.card.name }}</h2>
          <div class="badges">
            <span class="badge">{{ typeLabel(selected.card) }}</span>
            <span v-if="tier(selected.card)" class="badge">{{ tier(selected.card) }} 星</span>
            <span v-if="races(selected.card)" class="badge">{{ races(selected.card) }}</span>
            <span v-for="k in keywords(selected.card).split('、').filter(Boolean)" :key="k" class="badge kw">{{ k }}</span>
          </div>
          <div v-if="isMinion(selected.card)" class="stats">
            <b class="atk">{{ (selected.card as Card).attack ?? '?' }}</b>
            <span class="slash">/</span>
            <b class="hp">{{ (selected.card as Card).health }}</b>
          </div>
          <p class="text">{{ selected.card.text || '（无描述）' }}</p>

          <div v-if="diff" class="diff">
            <h4>改动详情（37.0.3 → 37.2）</h4>
            <div v-if="diffImages" class="diff-imgs">
              <figure>
                <img :src="diffImages.before" alt="改动前" />
                <figcaption>改动前 37.0.3</figcaption>
              </figure>
              <figure>
                <img :src="diffImages.after" alt="改动后" />
                <figcaption>改动后 37.2</figcaption>
              </figure>
            </div>
            <div v-for="r in statRows()" :key="r.label" class="diff-row">
              <span class="fl">{{ r.label }}</span>
              <span class="old">{{ r.before }}</span>
              <span class="arrow">→</span>
              <span>{{ r.after }}</span>
            </div>
            <div v-if="diffText" class="diff-text">
              <p class="old">{{ diffText.before }}</p>
              <p class="arrow">→</p>
              <p>{{ diffText.after }}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
    <Lightbox
      v-if="lightboxOpen && selected"
      :name="selected.card.name"
      :normal="img(selected.card)"
      :gold="goldImg(selected.card)"
      :gold-available="cards.hasGold(selected.id)"
      @close="lightboxOpen = false"
    />
  </div>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 90;
  background: rgba(20, 12, 4, 0.6);
  backdrop-filter: blur(4px);
  display: grid;
  place-items: center;
  padding: 24px;
}
.modal {
  width: min(980px, 100%);
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  background: var(--modal-bg);
  border: 1px solid var(--line-2);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  overflow: hidden;
}
.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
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
.head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.close {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 1px solid var(--line-2);
  background: var(--panel);
  color: var(--text);
}
.strip {
  display: flex;
  gap: 8px;
  padding: 12px 18px;
  overflow-x: auto;
  border-bottom: 1px solid var(--line);
  background: var(--panel-2);
}
.chip {
  position: relative;
  flex: 0 0 auto;
  width: 86px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--panel);
  padding: 4px;
  cursor: grab;
  transition: all 0.14s;
}
.chip:hover {
  border-color: var(--gold);
  transform: translateY(-1px);
}
.chip.active {
  border-color: var(--gold);
  box-shadow: 0 0 0 2px var(--gold-dim), 0 4px 12px rgba(74, 47, 27, 0.2);
}
.chip.dragging {
  opacity: 0.5;
}
.chip img {
  width: 100%;
  aspect-ratio: 404 / 558;
  object-fit: contain;
  display: block;
  border-radius: 6px;
}
.chip-name {
  display: block;
  font-size: 10px;
  color: var(--muted);
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.x {
  position: absolute;
  top: -6px;
  right: -6px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 1px solid var(--line-2);
  background: var(--panel);
  color: var(--muted);
  font-size: 9px;
}
.x:hover {
  color: var(--red);
  border-color: var(--red);
}
.panel {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 0;
  overflow: auto;
}
.panel-art {
  background: var(--art-bg);
  border-right: 1px solid var(--line);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 14px;
}
.panel-art img {
  width: 100%;
  aspect-ratio: 404 / 558;
  object-fit: contain;
  border-radius: 10px;
  cursor: zoom-in;
}
.panel-body {
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
h2 {
  margin: 0;
  font-family: var(--serif);
  font-size: 22px;
}
.badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.badge {
  font-size: 11px;
  border: 1px solid var(--line-2);
  background: var(--panel);
  color: var(--muted);
  border-radius: 999px;
  padding: 2px 8px;
}
.badge.kw {
  color: var(--gold-2);
  border-color: rgba(138, 90, 18, 0.35);
}
.stats {
  display: flex;
  align-items: baseline;
  gap: 4px;
  font-family: var(--serif);
  font-size: 28px;
}
.atk {
  color: var(--gold);
}
.hp {
  color: var(--red);
}
.slash {
  color: var(--muted-2);
  font-size: 20px;
}
.text {
  margin: 0;
  font-size: 14px;
  line-height: 1.75;
  white-space: pre-wrap;
}
.diff {
  margin-top: 4px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.diff h4 {
  margin: 0;
  font-family: var(--serif);
  font-size: 13px;
  color: var(--gold-2);
}
.diff-imgs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.diff-imgs figure {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.diff-imgs img {
  width: 100%;
  aspect-ratio: 404 / 558;
  object-fit: contain;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--art-bg);
}
.diff-imgs figcaption {
  font-size: 10px;
  color: var(--muted);
  text-align: center;
}
.diff-row {
  display: grid;
  grid-template-columns: 70px 1fr 18px 1fr;
  gap: 6px;
  font-size: 12px;
}
.fl {
  color: var(--muted);
  font-size: 11px;
}
.old {
  color: var(--muted-2);
  text-decoration: line-through;
}
.arrow {
  color: var(--muted-2);
  text-align: center;
}
.diff-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12px;
  line-height: 1.7;
}
.diff-text p {
  margin: 0;
}
.diff-text .old {
  text-decoration: line-through;
}
@media (max-width: 720px) {
  .panel {
    grid-template-columns: 1fr;
  }
  .panel-art {
    border-right: 0;
    border-bottom: 1px solid var(--line);
  }
  .panel-art img {
    max-height: 40vh;
    width: auto;
    max-width: 100%;
  }
}
</style>
