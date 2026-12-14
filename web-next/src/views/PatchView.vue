<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useUiStore } from '../stores/ui';
import type { HsbgPatch, PatchCard, PatchMeta } from '../types';

const router = useRouter();
const ui = useUiStore();

const hsbg = ref<HsbgPatch | null>(null);
const meta = ref<PatchMeta | null>(null);
const selected = ref<PatchCard | null>(null);
const error = ref('');

const CHANGE: Record<string, { label: string; cls: string }> = {
  added: { label: '新增', cls: 'new' },
  returning: { label: '回归', cls: 'new' },
  changed: { label: '改动', cls: 'text' },
  removed: { label: '移除', cls: 'down' },
  staying: { label: '保留', cls: '' },
  notes: { label: '说明', cls: '' },
};

const TYPE_ZH: Record<string, string> = {
  minion: '随从',
  spell: '法术',
  hero: '英雄',
  hero_power: '英雄技能',
  trinket: '饰品',
  reward: '奖励',
  anomaly: '畸变',
  quest: '任务',
};
const RACE_ZH: Record<string, string> = {
  BEAST: '野兽', MECH: '机械', MECHANICAL: '机械', QUILBOAR: '野猪人', MURLOC: '鱼人', DRAGON: '龙',
  ELEMENTAL: '元素', PIRATE: '海盗', DEMON: '恶魔', UNDEAD: '亡灵', NAGA: '纳迦',
  ABERRATION: '畸变怪', ALL: '全种族',
};
const KW_ZH: Record<string, string> = {
  'Divine Shield': '圣盾', Taunt: '嘲讽', Windfury: '风怒', Deathrattle: '亡语', Battlecry: '战吼',
  Reborn: '复生', Poisonous: '烈毒', Venomous: '烈毒', Stealth: '潜行', Avenge: '复仇',
  Spellcraft: '塑造法术', Magnetic: '磁力', Rally: '进击', Discover: '发现', Aura: '光环',
  Pass: '传递', Activate: '发动', 'Choose One': '抉择', Refresh: '刷新',
  'Start of Combat': '战斗开始时', 'Start of Turn': '回合开始时', 'End of Turn': '回合结束',
};

const byId = computed(() => new Map((hsbg.value?.cards || []).map((c) => [c.id, c])));
const highlights = computed(() =>
  (hsbg.value?.highlights || []).filter(
    (h) => (h.items || []).length || (h.cards || []).length || h.text
  )
);
const sections = computed(() =>
  (hsbg.value?.sections || []).filter((s) => (s.cards || []).length || (s.items || []).length)
);
const staying = computed(() =>
  (hsbg.value?.stayingIds || []).map((id) => byId.value.get(id)).filter(Boolean) as PatchCard[]
);

const navExpanded = ref(false);
const NAV_LIMIT = 8;
const navItems = computed(() => {
  const out: Array<{ jump: string; label: string; count: number }> = [];
  for (const h of highlights.value) {
    out.push({
      jump: 'hl-' + h.id,
      label: h.title || (h.id === 'keywords' ? '全新关键词' : '神明更新'),
      count: (h.items || []).length || (h.cards || []).length,
    });
  }
  for (const s of sections.value) {
    out.push({
      jump: 'sec-' + s.id,
      label: s.label,
      count: (s.cards || []).length || (s.items || []).length,
    });
  }
  if (staying.value.length) out.push({ jump: 'sec-staying', label: '保留', count: staying.value.length });
  return out;
});
const visibleNav = computed(() =>
  navExpanded.value ? navItems.value : navItems.value.slice(0, NAV_LIMIT)
);
const summaryChips = computed(() => {
  const s = hsbg.value?.summary || {};
  const items: Array<[string, string, number]> = [
    ['new', '回归', s.returning || 0],
    ['text', '改动', s.changed || 0],
  ];
  return items;
});

function cardsOf(ids: number[]): PatchCard[] {
  return (ids || []).map((id) => byId.value.get(id)).filter(Boolean) as PatchCard[];
}
function changeOf(c: PatchCard) {
  return CHANGE[c.changeType] || { label: c.changeType || '', cls: '' };
}
function typeLabel(t: string) {
  return TYPE_ZH[t] || t;
}
function stats(c: PatchCard): string {
  const out: string[] = [];
  if (c.tier) out.push(`${c.tier} 星`);
  if (c.attack != null || c.health != null) out.push(`${c.attack ?? '?'} / ${c.health ?? '?'}`);
  return out.join(' · ');
}
function plain(s?: string) {
  return String(s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}
function diffText(c: PatchCard) {
  const before = plain(c.oldText);
  const after = plain(c.text);
  return before && after && before !== after ? { before, after } : null;
}
function oldStats(c: PatchCard) {
  if (c.oldAttack == null && c.oldHealth == null) return '';
  return `旧 ${c.oldAttack ?? '?'} / ${c.oldHealth ?? '?'}`;
}
function openCard(c: PatchCard) {
  selected.value = c;
}
function close() {
  selected.value = null;
}
function jump(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function toLibrary(c: PatchCard) {
  const map: Record<string, string> = {
    minion: 'minion', spell: 'tavern', hero: 'hero', trinket: 'trinket',
    reward: 'reward', anomaly: 'anomaly',
  };
  ui.setTab((map[c.cardType] || 'minion') as never);
  ui.search = c.name;
  close();
  router.push('/');
}

onMounted(async () => {
  try {
    const [h, p] = await Promise.all([
      fetch('/api/hsbg').then((r) => r.json()),
      fetch('/api/patch').then((r) => r.json()),
    ]);
    hsbg.value = h as HsbgPatch;
    meta.value = p as PatchMeta;
  } catch (e) {
    error.value = e instanceof Error ? e.message : '补丁数据加载失败';
  }
});
</script>

<template>
  <section class="patch">
    <div v-if="error" class="empty">{{ error }}</div>
    <template v-else-if="hsbg">
      <header class="head">
        <div>
          <h1>{{ hsbg.patch }} 补丁说明</h1>
          <p class="muted">
            {{ meta?.status || '预更新' }}
            <template v-if="meta?.launch"> · 上线 {{ meta.launch }}</template>
            · 数据来源 hsbg.cards
          </p>
        </div>
        <div class="chips">
          <span v-for="[cls, label, n] in summaryChips" :key="label" class="stat" :class="cls">
            {{ label }} <b>{{ n }}</b>
          </span>
        </div>
      </header>

      <p v-if="hsbg.intro" class="intro">{{ hsbg.intro }}</p>

      <div v-if="meta?.overview?.length" class="overview">
        <div v-for="o in meta.overview" :key="o.title" class="card-surface ov">
          <h3>{{ o.title }}</h3>
          <p>{{ o.text }}</p>
        </div>
      </div>

      <nav class="jump" :class="{ expanded: navExpanded }">
        <button type="button" @click="jump('patch-top')">全部</button>
        <button v-for="it in visibleNav" :key="it.jump" type="button" @click="jump(it.jump)">
          {{ it.label }}<em v-if="it.count">{{ it.count }}</em>
        </button>
        <button
          v-if="navItems.length > NAV_LIMIT"
          type="button"
          class="more"
          @click="navExpanded = !navExpanded"
        >
          {{ navExpanded ? '收起' : `更多 ${navItems.length - NAV_LIMIT}…` }}
        </button>
      </nav>

      <section v-for="h in highlights" :id="'hl-' + h.id" :key="'hl-' + h.id" class="sec">
        <div class="sec-head">
          <h2>{{ h.title || (h.id === 'keywords' ? '全新关键词' : '神明更新') }}</h2>
          <span class="kind added">新增</span>
        </div>
        <template v-if="h.items && h.items.length">
          <div v-for="it in h.items" :key="it.name" class="kw-block">
            <div class="kw-copy">
              <h3>{{ it.name }}</h3>
              <p>{{ it.text }}</p>
            </div>
            <div class="grid">
              <button v-for="c in cardsOf(it.cards || [])" :key="c.id" class="tile" type="button" @click="openCard(c)">
                <img :src="`/data/images/${c.id}-n.webp`" :alt="c.name" loading="lazy" />
                <span class="cap">{{ c.name }}</span>
              </button>
            </div>
          </div>
        </template>
        <template v-else>
          <p v-if="h.text" class="sec-note">{{ h.text }}</p>
          <div class="grid">
            <button v-for="c in cardsOf(h.cards || [])" :key="c.id" class="tile" type="button" @click="openCard(c)">
              <img :src="`/data/images/${c.id}-n.webp`" :alt="c.name" loading="lazy" />
              <span class="cap">{{ c.name }}</span>
            </button>
          </div>
        </template>
      </section>

      <section v-for="s in sections" :id="'sec-' + s.id" :key="s.id" class="sec">
        <div class="sec-head">
          <h2>{{ s.label }}</h2>
          <span v-if="changeOf({ changeType: s.changeType } as PatchCard).label" class="kind" :class="changeOf({ changeType: s.changeType } as PatchCard).cls">
            {{ changeOf({ changeType: s.changeType } as PatchCard).label }}
          </span>
          <span class="n">{{ (s.cards || []).length || (s.items || []).length }} 项</span>
        </div>
        <ul v-if="s.items?.length" class="notes">
          <li v-for="(it, i) in s.items" :key="i">{{ it }}</li>
        </ul>
        <div v-if="cardsOf(s.cards || []).length" class="grid">
          <button v-for="c in cardsOf(s.cards || [])" :key="c.id" class="tile" type="button" @click="openCard(c)">
            <img :src="`/data/images/${c.id}-n.webp`" :alt="c.name" loading="lazy" />
            <span class="flag" :class="changeOf(c).cls">{{ changeOf(c).label }}</span>
            <span v-if="c.tier" class="badge">{{ c.tier }}★</span>
            <span v-if="c.disabled" class="flag down">禁</span>
            <span class="cap">{{ c.name }}</span>
          </button>
        </div>
      </section>

      <section v-if="staying.length" id="sec-staying" class="sec">
        <div class="sec-head">
          <h2>保留</h2>
          <span class="n">{{ staying.length }} 张</span>
        </div>
        <div class="grid">
          <button v-for="c in staying" :key="c.id" class="tile" type="button" @click="openCard(c)">
            <img :src="`/data/images/${c.id}-n.webp`" :alt="c.name" loading="lazy" />
            <span class="cap">{{ c.name }}</span>
          </button>
        </div>
      </section>
    </template>
    <div v-else class="empty">正在加载补丁数据…</div>
  </section>

  <div v-if="selected" class="overlay" @click.self="close">
    <div class="modal">
      <button class="x" type="button" @click="close">✕</button>
      <img class="big" :src="`/data/images/${selected.id}-n.webp`" :alt="selected.name" />
      <div class="body">
        <h2>{{ selected.name }}</h2>
        <div class="tags">
          <span class="flag" :class="changeOf(selected).cls">{{ changeOf(selected).label }}</span>
          <span>{{ typeLabel(selected.cardType) }}</span>
          <span v-if="stats(selected)">{{ stats(selected) }}</span>
          <span v-if="selected.disabled" class="flag down">禁 · {{ selected.disabledReason }}</span>
          <span v-if="selected.armorSolo != null" class="badge">护甲 {{ selected.armorSolo }} / {{ selected.armorDuos }}</span>
          <span v-if="selected.cost != null && selected.cost !== ''" class="badge">费用 {{ selected.cost }}</span>
          <span v-for="r in selected.minionTypes || []" :key="r">{{ RACE_ZH[String(r).toUpperCase()] || r }}</span>
          <span v-for="k in selected.keywords || []" :key="k" class="kw">{{ KW_ZH[k] || k }}</span>
        </div>
        <p class="text">{{ plain(selected.text) || '（无描述）' }}</p>
        <div v-if="diffText(selected)" class="diff">
          <h4>改动前（37.2）</h4>
          <p class="old">{{ diffText(selected)?.before }}</p>
          <p v-if="oldStats(selected)" class="old">{{ oldStats(selected) }}</p>
          <h4>改动后（37.2.2）</h4>
          <p>{{ diffText(selected)?.after }}</p>
        </div>
        <p v-if="selected.tip" class="muted tip">{{ selected.tip }}</p>
        <button class="btn ghost" type="button" @click="toLibrary(selected)">在资料库中查看</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.patch {
  padding: 20px 22px 60px;
  max-width: 1180px;
  margin: 0 auto;
}
.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 12px;
}
h1 {
  font-family: var(--serif);
  font-size: 26px;
  margin: 0 0 4px;
}
.head p {
  margin: 0;
  font-size: 12px;
}
.chips {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.stat {
  font-size: 12px;
  border: 1px solid var(--line);
  background: var(--panel);
  color: var(--muted);
  border-radius: 999px;
  padding: 3px 10px;
}
.stat b {
  color: var(--text);
}
.stat.new b {
  color: var(--green);
}
.stat.down b {
  color: var(--red);
}
.stat.text b {
  color: var(--gold);
}
.intro {
  color: var(--muted);
  font-size: 13px;
  line-height: 1.8;
  margin: 0 0 14px;
}
.overview {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 10px;
  margin-bottom: 16px;
}
.ov {
  padding: 12px 14px;
}
.ov h3 {
  margin: 0 0 6px;
  font-family: var(--serif);
  font-size: 15px;
  color: var(--gold-2);
}
.ov p {
  margin: 0;
  font-size: 12px;
  line-height: 1.7;
  color: var(--muted);
}
.jump {
  position: sticky;
  top: 58px;
  z-index: 5;
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding: 8px 0;
  margin-bottom: 10px;
  background: linear-gradient(180deg, var(--bg) 60%, transparent);
}
.jump button {
  white-space: nowrap;
  border: 1px solid var(--line);
  background: var(--panel);
  color: var(--muted);
  border-radius: 999px;
  padding: 4px 10px;
  font-size: 12px;
}
.jump button:hover {
  color: var(--gold-2);
  border-color: var(--gold);
}
.jump.expanded {
  flex-wrap: wrap;
  overflow: visible;
}
.jump .more {
  border-style: dashed;
}
.jump em {
  font-style: normal;
  margin-left: 4px;
  color: var(--muted-2);
  font-size: 11px;
}
.sec {
  margin-bottom: 22px;
  scroll-margin-top: 110px;
}
.kw-block {
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 12px 14px;
  margin-bottom: 10px;
}
.kw-copy h3 {
  margin: 0 0 4px;
  font-family: var(--serif);
  font-size: 15px;
  color: var(--gold-2);
}
.kw-copy p {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.75;
  color: var(--muted);
}
.kw-block .grid {
  margin-top: 10px;
}
.sec-note {
  margin: 0 0 10px;
  font-size: 13px;
  line-height: 1.8;
  color: var(--muted);
}
.sec-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 10px;
}
.sec-head h2 {
  font-family: var(--serif);
  font-size: 18px;
  margin: 0;
}
.kind {
  font-size: 11px;
  border: 1px solid var(--line-2);
  border-radius: 999px;
  padding: 1px 8px;
  color: var(--muted);
}
.kind.new {
  color: var(--green);
  border-color: rgba(123, 200, 108, 0.45);
}
.kind.text {
  color: var(--gold);
  border-color: rgba(232, 180, 90, 0.45);
}
.kind.down {
  color: var(--red);
  border-color: rgba(224, 108, 117, 0.45);
}
.n {
  font-size: 11px;
  color: var(--muted-2);
}
.notes {
  margin: 0 0 10px;
  padding-left: 18px;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.8;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
  gap: 8px;
}
.tile {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 3px;
  background: none;
  border: 0;
  padding: 0;
  text-align: left;
  color: inherit;
}
.tile img {
  width: 100%;
  aspect-ratio: 404 / 558;
  object-fit: contain;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: #0b0e14;
  transition: transform 0.15s, border-color 0.15s;
}
.tile:hover img {
  transform: translateY(-2px);
  border-color: var(--gold);
}
.flag {
  position: absolute;
  top: 4px;
  left: 4px;
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 999px;
  background: var(--panel-2);
  border: 1px solid var(--line-2);
  color: var(--muted);
}
.flag.new {
  color: var(--green);
  border-color: rgba(123, 200, 108, 0.5);
}
.flag.text {
  color: var(--gold);
  border-color: rgba(232, 180, 90, 0.5);
}
.flag.down {
  color: var(--red);
  border-color: rgba(224, 108, 117, 0.5);
}
.badge {
  position: absolute;
  top: 4px;
  right: 4px;
  font-size: 10px;
  background: rgba(8, 10, 14, 0.8);
  color: var(--gold-2);
  border-radius: 999px;
  padding: 1px 5px;
}
.cap {
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.empty {
  padding: 60px 0;
  text-align: center;
  color: var(--muted);
}
.overlay {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: grid;
  place-items: center;
  background: rgba(4, 6, 10, 0.7);
  backdrop-filter: blur(3px);
}
.modal {
  position: relative;
  width: min(760px, calc(100vw - 28px));
  max-height: 88vh;
  overflow: auto;
  display: grid;
  grid-template-columns: 240px 1fr;
  gap: 0;
  background: var(--drawer-bg);
  border: 1px solid var(--line-2);
  border-radius: var(--radius);
}
.big {
  width: 100%;
  align-self: start;
  border-radius: var(--radius) 0 0 var(--radius);
  background: #0a0d12;
}
.body {
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.body h2 {
  margin: 0;
  font-family: var(--serif);
}
.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 11px;
  color: var(--muted);
}
.tags span {
  border: 1px solid var(--line-2);
  border-radius: 999px;
  padding: 1px 7px;
}
.tags .kw {
  color: var(--gold-2);
  border-color: rgba(232, 180, 90, 0.4);
}
.text {
  margin: 0;
  font-size: 13px;
  line-height: 1.75;
  white-space: pre-wrap;
}
.diff {
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 10px 12px;
}
.diff h4 {
  margin: 0 0 4px;
  font-size: 11px;
  color: var(--muted);
  font-weight: 500;
}
.diff p {
  margin: 0 0 8px;
  font-size: 12px;
  line-height: 1.7;
}
.diff .old {
  color: var(--muted-2);
  text-decoration: line-through;
}
.tip {
  font-size: 12px;
}
.x {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 1px solid var(--line-2);
  background: rgba(8, 10, 14, 0.8);
  color: var(--text);
}
@media (max-width: 640px) {
  .modal {
    grid-template-columns: 1fr;
  }
  .big {
    border-radius: var(--radius) var(--radius) 0 0;
    max-height: 40vh;
    object-fit: contain;
  }
}
</style>



