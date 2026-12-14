<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import type { ListsData, ListItem } from '../types';
import { exportWordDoc, type WordCard, type WordVariant } from '../utils/exportDocx';
import { exportZipVariants, type ExportItem } from '../utils/exportImage';
import { useUiStore } from '../stores/ui';

const router = useRouter();
const ui = useUiStore();
const data = ref<ListsData | null>(null);
const kind = ref<'adjusted' | 'returning'>('adjusted');
const excluded = ref<Set<number>>(new Set());
const error = ref('');
const busy = ref(false);
const progress = ref({ done: 0, total: 0 });
const variants = reactive({ normal: true, gold: false });
const wordVariants = computed<WordVariant[]>(() => {
  const out: WordVariant[] = [];
  if (variants.normal) out.push('normal');
  if (variants.gold) out.push('gold');
  return out;
});

const KINDS: Array<{ key: typeof kind.value; label: string }> = [
  { key: 'adjusted', label: '改动' },
  { key: 'returning', label: '回归' },
];

const items = computed<ListItem[]>(() => (data.value ? data.value[kind.value] || [] : []));
const picked = computed(() => items.value.filter((x) => !excluded.value.has(x.id)));
const allPicked = computed(() => items.value.length > 0 && picked.value.length === items.value.length);

const notice = computed(() => {
  if (!data.value) return '';
  if (!data.value.hasBase) return '还没有基准版本，清单为空。';
  if (kind.value === 'returning' && !data.value.version) return '';
  return '';
});

function toggle(id: number) {
  const next = new Set(excluded.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  excluded.value = next;
}
function pickAll(on: boolean) {
  excluded.value = on ? new Set() : new Set(items.value.map((x) => x.id));
}
function diffText(x: ListItem) {
  const b = x.before;
  const a = x.after;
  if (!b || !a) return '';
  const parts: string[] = [];
  if (b.attack !== a.attack || b.health !== a.health) parts.push(`${b.attack ?? '?'}/${b.health} → ${a.attack ?? '?'}/${a.health}`);
  if (b.tier !== a.tier) parts.push(`${b.tier || '—'} → ${a.tier || '—'} 星`);
  return parts.join(' · ') || '文本改动';
}

const kindLabel = computed(() => KINDS.find((k) => k.key === kind.value)?.label || '');

function toWord(x: ListItem): WordCard {
  const b = x.before;
  const a = x.after;
  const oldStats = b ? `${b.tier || '—'}星 ${b.attack ?? '?'}/${b.health ?? '?'}` : '';
  const newStats = a ? `${a.tier || '—'}星 ${a.attack ?? '?'}/${a.health ?? '?'}` : '';
  return {
    id: x.id,
    name: x.name,
    type: x.type || '',
    tier: x.tier || 0,
    attack: x.attack ?? null,
    health: x.health ?? null,
    text: a?.text || x.text || '',
    diff: kind.value === 'adjusted' && b && a
      ? { before: b.text, after: a.text, oldStats, newStats }
      : undefined,
  };
}
const wordItems = computed<WordCard[]>(() => picked.value.map(toWord));
const imageItems = computed<ExportItem[]>(() => picked.value.map((x) => ({ id: x.id, name: x.name })));

function confirmLarge(n: number) {
  return n <= 80 || confirm(`${kindLabel.value}清单共 ${n} 张，Word 会比较大，继续导出？`);
}

async function exportWord() {
  if (!wordItems.value.length) return;
  if (!wordVariants.value.length) {
    ui.showToast('至少勾选「普通」或「金色」', 'err');
    return;
  }
  if (!confirmLarge(wordItems.value.length)) return;
  busy.value = true;
  progress.value = { done: 0, total: wordItems.value.length * wordVariants.value.length };
  try {
    await exportWordDoc({
      title: `TavernCas 版本清单 · ${kindLabel.value}`,
      meta: data.value ? `基准 v${data.value.baseVersion} · 当前 v${data.value.version}` : '',
      items: wordItems.value,
      variants: wordVariants.value,
      filename: `TavernCas-版本清单-${kindLabel.value}-${data.value?.version || ''}.docx`,
      onProgress: (done, total) => (progress.value = { done, total }),
    });
    ui.showToast(`已导出 ${wordItems.value.length} 张 Word`);
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : 'Word 导出失败', 'err');
  } finally {
    busy.value = false;
  }
}

async function exportImages() {
  if (!imageItems.value.length) return;
  if (!wordVariants.value.length) {
    ui.showToast('至少勾选「普通」或「金色」', 'err');
    return;
  }
  const total = imageItems.value.length * wordVariants.value.length;
  if (total > 200 && !confirm(`共 ${total} 张图片，PNG 打包可能较慢，继续？`)) return;
  busy.value = true;
  progress.value = { done: 0, total };
  try {
    const n = await exportZipVariants(imageItems.value, wordVariants.value, (done, total) => (progress.value = { done, total }));
    ui.showToast(`已导出 ${n} 张图片`);
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '图片 ZIP 导出失败', 'err');
  } finally {
    busy.value = false;
  }
}

function openInLibrary(x: ListItem) {
  router.push('/');
}

onMounted(async () => {
  try {
    data.value = (await fetch('/api/lists').then((r) => r.json())) as ListsData;
  } catch (e) {
    error.value = e instanceof Error ? e.message : '清单加载失败';
  }
});
</script>

<template>
  <section class="lists">
    <header class="head">
      <div>
        <h1>版本清单</h1>
        <p class="muted">
          <template v-if="data">基准 v{{ data.baseVersion }} · 当前 v{{ data.version }}</template>
          · 勾选后可导出 Word（带图）/ 图片 ZIP，图片版本由勾选框决定
        </p>
      </div>
      <div class="actions">
        <button class="btn ghost" type="button" :disabled="!items.length" @click="pickAll(!allPicked)">
          {{ allPicked ? '全不选' : '全选' }}
        </button>
        <div class="word-group">
          <button class="btn" type="button" :disabled="!picked.length || busy" @click="exportWord">
            导出 Word（带图）
          </button>
          <label><input v-model="variants.normal" type="checkbox" />普通</label>
          <label><input v-model="variants.gold" type="checkbox" />金色</label>
        </div>
        <button class="btn ghost" type="button" :disabled="!picked.length || busy" @click="exportImages">
          导出图片 ZIP
        </button>
      </div>
    </header>

    <p v-if="busy" class="muted info">
      正在生成：{{ progress.done }} / {{ progress.total }}
    </p>

    <div v-if="error" class="empty">{{ error }}</div>
    <template v-else-if="data">
      <div class="tabs">
        <button
          v-for="k in KINDS"
          :key="k.key"
          type="button"
          class="tab"
          :class="{ active: kind === k.key }"
          @click="kind = k.key; excluded = new Set()"
        >
          {{ k.label }} <b>{{ data.counts[k.key] || 0 }}</b>
        </button>
      </div>

      <p class="muted info">
        已选 {{ picked.length }} / {{ items.length }}
        <span v-if="notice"> · {{ notice }}</span>
      </p>

      <div v-if="!items.length" class="empty">这个分类没有卡牌</div>
      <div v-else class="grid">
        <button
          v-for="x in items"
          :key="x.id"
          type="button"
          class="tile"
          :class="{ off: excluded.has(x.id) }"
          @click="toggle(x.id)"
        >
          <img :src="`/data/images/${x.id}-n.webp`" :alt="x.name" loading="lazy" />
          <span class="mark">{{ excluded.has(x.id) ? '' : '✓' }}</span>
          <span v-if="x.tier" class="badge">{{ x.tier }}★</span>
          <span class="cap">
            {{ x.name }}
            <small v-if="kind === 'adjusted'" class="diff">{{ diffText(x) }}</small>
          </span>
        </button>
      </div>
    </template>
    <div v-else class="empty">正在加载清单…</div>
  </section>
</template>

<style scoped>
.lists {
  padding: 20px 22px 60px;
  max-width: 1180px;
  margin: 0 auto;
}
.head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}
h1 {
  font-family: var(--serif);
  font-size: 24px;
  margin: 0 0 4px;
}
.head p {
  margin: 0;
  font-size: 12px;
}
.actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
}
.word-group {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--panel);
}
.word-group label {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 11px;
  color: var(--muted);
  cursor: pointer;
}
.tabs {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}
.tab {
  border: 1px solid var(--line);
  background: var(--panel);
  color: var(--muted);
  border-radius: 999px;
  padding: 6px 14px;
  font-size: 12px;
}
.tab b {
  color: var(--gold);
  margin-left: 4px;
}
.tab.active {
  color: var(--gold-2);
  border-color: var(--gold);
  background: var(--gold-dim);
}
.info {
  font-size: 12px;
  margin: 0 0 12px;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  gap: 10px;
}
.tile {
  position: relative;
  background: none;
  border: 0;
  padding: 0;
  text-align: left;
  color: inherit;
  opacity: 1;
  transition: opacity 0.15s;
}
.tile.off {
  opacity: 0.35;
}
.tile img {
  width: 100%;
  aspect-ratio: 404 / 558;
  object-fit: contain;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: #0b0e14;
}
.tile.off img {
  filter: grayscale(0.6);
}
.mark {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--gold);
  color: #2a1c07;
  font-size: 11px;
  display: grid;
  place-items: center;
  border: 1px solid #c9953f;
}
.badge {
  position: absolute;
  top: 4px;
  left: 4px;
  font-size: 10px;
  background: rgba(8, 10, 14, 0.8);
  color: var(--gold-2);
  border-radius: 999px;
  padding: 1px 5px;
}
.cap {
  display: block;
  margin-top: 3px;
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.diff {
  display: block;
  color: var(--gold-2);
  font-size: 10px;
}
.empty {
  padding: 60px 0;
  text-align: center;
  color: var(--muted);
}
</style>




