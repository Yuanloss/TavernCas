<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useCardsStore } from '../stores/cards';
import { useUiStore } from '../stores/ui';
import { useCompareStore } from '../stores/compare';
import { useProjectionStore } from '../stores/projection';
import { imgUrl, poolImgUrl } from '../api/local';
import { asset } from '../utils/asset';
import type { Card, ChangedEntry, PoolCard } from '../types';
import CommentSection from './CommentSection.vue';
import ReviewBox from './ReviewBox.vue';
import Lightbox from './Lightbox.vue';

const cards = useCardsStore();
const ui = useUiStore();
const cmp = useCompareStore();
const proj = useProjectionStore();

const imgFailed = ref(false);
watch(
  () => ui.selected,
  () => (imgFailed.value = false)
);

const sel = computed(() => ui.selected!);
const isPool = computed(() => sel.value.kind === 'pool');
const raw = computed(() => sel.value.card);
const id = computed(() => (isPool.value ? (raw.value as PoolCard).dbfId : (raw.value as Card).id));
const name = computed(() => raw.value.name || '');
const text = computed(() => raw.value.text || '');
const tier = computed(() => raw.value.tier || 0);
const attack = computed(() => (raw.value as Card).attack ?? null);
const health = computed(() => (raw.value as Card).health ?? 0);
const typeLabel = computed(() => {
  if (isPool.value) return (raw.value as PoolCard).type === 'MINION' ? '随从' : '酒馆法术';
  return (raw.value as Card).type;
});
const owner = computed(() => (raw.value as PoolCard).owner || '');
const archivedHero = computed(
  () =>
    !isPool.value &&
    typeLabel.value === '英雄' &&
    !cards.cards.some((c) => c.id === id.value) &&
    cards.changedMap.has(id.value)
);
const ownerHero = computed<Card | null>(() => {
  const name = owner.value;
  if (!name) return null;
  const all = [
    ...cards.cards,
    ...cards.removedCards,
    ...Array.from(cards.baseMap.values()),
  ];
  const seen = new Set<number>();
  const heroes = all.filter((c) => {
    if (c.type !== '英雄' || seen.has(c.id)) return false;
    seen.add(c.id);
    return true;
  });
  return (
    heroes.find((c) => c.name === name) ||
    heroes.find((c) => c.name.includes(name) || name.includes(c.name)) ||
    null
  );
});
const minionTypeIds = computed(() => raw.value.minionTypeIds || []);
const keywordIds = computed(() => (raw.value as Card).keywordIds || []);
const flavor = computed(() => (raw.value as Card).flavor || '');
const artist = computed(() => (raw.value as Card).artist || '');
const hasGold = computed(() => cards.hasGold(id.value));
const removed = computed(() => !isPool.value && !!(raw.value as Card).removed);
const tag = computed(() => cards.tagOf(raw.value));
const diff = computed(() => {
  if (isPool.value) {
    const p = raw.value as PoolCard;
    if (!p.before && !p.changesDetail?.length) return null;
    return {
      id: p.dbfId,
      name: p.name,
      before: p.before || p.text,
      after: p.text,
      oldStats: [p.oldTier ?? 0, p.oldAttack ?? null, p.oldHealth ?? null],
      newStats: [p.tier || 0, p.attack, p.health],
      changesDetail: p.changesDetail || [],
      beforeImageId: p.dbfId,
      afterImageId: p.dbfId,
      note: p.note || '37.2 → 37.2.2',
    } as ChangedEntry;
  }
  return !removed.value ? cards.diffOf(raw.value as Card) : null;
});
const displayCost = computed(() => {
  const rawCost = (raw.value as Card).cost ?? (raw.value as PoolCard).cost;
  if (rawCost === null || rawCost === undefined || rawCost === '') return null;
  const n = Number(rawCost);
  return Number.isFinite(n) ? n : null;
});

const lightboxOpen = ref(false);
const showRelated = ref(false);

const diffStats = computed(() => {
  const d = diff.value;
  if (!d || !d.oldStats || !d.newStats) return [] as Array<{ label: string; before: string; after: string }>;
  const out: Array<{ label: string; before: string; after: string }> = [];
  const old = d.oldStats;
  const cur = d.newStats;
  if (num(old[1]) !== num(cur[1]) || num(old[2]) !== num(cur[2])) {
    out.push({
      label: '攻击 / 生命',
      before: `${fmt(old[1])} / ${fmt(old[2])}`,
      after: `${fmt(cur[1])} / ${fmt(cur[2])}`,
    });
  }
  if (num(old[0]) !== num(cur[0])) {
    out.push({ label: '星级', before: old[0] ? String(old[0]) : '—', after: cur[0] ? String(cur[0]) : '—' });
  }
  return out;
});
const diffText = computed(() => {
  const d = diff.value;
  if (!d) return null;
  const before = plain(d.before);
  const after = plain(d.after);
  if (!before && !after) return null;
  if (norm(before) === norm(after)) return null;
  return { before: before || '—', after: after || '—' };
});
const diffImages = computed(() => {
  const d = diff.value;
  if (!d) return null;
  const aid = d.afterImageId ? String(d.afterImageId) : '';
  const bid = d.beforeImageId ? String(d.beforeImageId) : aid;
  if (!aid || !bid) return null;
  return {
    before: `/data/images/${bid}-old-n.webp`,
    after: `/data/images/${aid}-n.webp`,
  };
});

function num(v: number | null | undefined) {
  return v === null || v === undefined ? 0 : Number(v);
}
function fmt(v: number | null | undefined) {
  return v === null || v === undefined ? '?' : String(v);
}
function plain(s?: string) {
  return String(s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}
function norm(s: string) {
  return s.replace(/\s+/g, '');
}

const gold = computed(() => ui.gold && hasGold.value);
const img = computed(() => {
  const c = raw.value as Card;
  if (isPool.value) return poolImgUrl(raw.value as PoolCard, gold.value);
  if (imgFailed.value) return imgUrl(c, false);
  return imgUrl(c, gold.value);
});

const raceNames = computed(() => {
  const map = new Map((cards.dicts?.minionTypes ?? []).map((r) => [r.id, r.name]));
  return minionTypeIds.value
    .filter((id) => id > 0)
    .map((id) => map.get(id) || '')
    .filter(Boolean);
});
const keywordNames = computed(() => {
  const list = cards.dicts?.filter.keyword_list ?? [];
  const byId = new Map(list.map((k) => [k.id, k.name]));
  const out = new Set<string>();
  for (const id of keywordIds.value) {
    const n = byId.get(id);
    if (n) out.add(n);
  }
  // 伙伴/时空扭曲等池卡没有 keywordIds，从描述里的关键词补全
  const r = raw.value as Card;
  const hay = `${r.textHtml || ''} ${r.text || ''}`;
  const names = [...byId.values()]
    .filter((n) => n && n !== '不限关键词')
    .sort((a, b) => b.length - a.length);
  for (const n of names) if (hay.includes(n)) out.add(n);
  return [...out];
});

const heroBuddies = computed(() =>
  typeLabel.value === '英雄' ? cards.pool.buddy.filter((b) => b.owner === name.value) : []
);
const heroSkill = computed(() => {
  if (typeLabel.value !== '英雄') return null;
  const first = ((raw.value as Card).childIds || [])[0];
  if (!first) return null;
  return (raw.value as Card).related?.find((x) => x.id === first) || null;
});
const heroSkillImage = computed(() => {
  if (typeLabel.value !== '英雄') return '';
  const first = ((raw.value as Card).childIds || [])[0];
  return first ? `/data/images/${first}-n.webp` : '';
});

function openBuddy(b: { dbfId: number }) {
  const buddy = cards.pool.buddy.find((x) => x.dbfId === b.dbfId);
  if (buddy) ui.pushDetail({ kind: 'pool', card: buddy });
}

const inCompare = computed(() => cmp.has(id.value));
const singleOpenActive = computed(() => proj.isSingleActive(id.value, 'open'));
const singlePushActive = computed(() => proj.isSingleActive(id.value, 'push'));

async function projectSingle(del: 'open' | 'push') {
  try {
    const result = await proj.projectSingle(id.value, del);
    ui.showToast(
      result === 'off'
        ? '已关闭投屏'
        : del === 'open'
          ? '已投屏这张卡'
          : '已仅推送这张卡'
    );
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '投屏失败', 'err');
  }
}

function openOwnerHero() {
  if (ownerHero.value) ui.pushDetail({ kind: 'card', card: ownerHero.value });
}

const related = computed(() => {
  const ids = ((raw.value as Card).childIds || []).map((x) => Number(x)).filter(Boolean);
  const out: Array<{ kind: 'card' | 'pool'; id: number; name: string; img: string }> = [];
  for (const cid of ids) {
    const c = cards.cards.find((x) => x.id === cid);
    if (c) {
      if (c.name === name.value) continue;
      out.push({ kind: 'card', id: cid, name: c.name, img: `/data/images/${cid}-n.webp` });
      continue;
    }
    const b =
      cards.pool.buddy.find((x) => x.dbfId === cid) ||
      cards.pool.timewarp.find((x) => x.dbfId === cid);
    if (b) {
      if (b.name === name.value) continue;
      out.push({ kind: 'pool', id: cid, name: b.name, img: `/data/images/${cid}-n.webp` });
      continue;
    }
    const meta = (raw.value as Card).related?.find((x) => x.id === cid);
    if (meta && meta.name !== name.value) {
      out.push({ kind: 'card', id: cid, name: meta.name, img: `/data/images/${cid}-n.webp` });
    }
  }
  return out.slice(0, 12);
});

function openRelated(r: { kind: 'card' | 'pool'; id: number }) {
  if (r.kind === 'card') {
    const c = cards.cards.find((x) => x.id === r.id);
    if (c) ui.pushDetail({ kind: 'card', card: c });
  } else {
    const b =
      cards.pool.buddy.find((x) => x.dbfId === r.id) ||
      cards.pool.timewarp.find((x) => x.dbfId === r.id);
    if (b) ui.pushDetail({ kind: 'pool', card: b });
  }
}

function addCompare() {
  if (inCompare.value) {
    cmp.show();
    return;
  }
  const ok = cmp.start(sel.value.kind, raw.value);
  if (!ok) ui.showToast(`最多 ${cmp.MAX} 张对比卡`, 'err');
  else {
    ui.showToast('已加入对比，点其他卡面继续添加');
    ui.closeDetail();
  }
}

function onImgError() {
  if (gold.value) {
    ui.gold = false;
    imgFailed.value = false;
  } else {
    imgFailed.value = true;
  }
}

function fieldLabel(f: string) {
  return f === 'text' ? '描述' : f === 'attack' ? '攻击' : f === 'health' ? '生命' : f === 'tier' ? '星级' : f === 'cost' ? '费用' : f === 'armorSolo' ? '护甲（单打）' : f === 'armorDuos' ? '护甲（双打）' : f;
}
function hideImg(e: Event) {
  (e.target as HTMLImageElement).style.display = 'none';
}

function onKey(e: KeyboardEvent) {
  if (lightboxOpen.value) return;
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (e.key === 'Escape') ui.closeDetail();
  if ((e.key === 'b' || e.key === 'B') && !isPool.value) lightboxOpen.value = true;
  if ((e.key === 'c' || e.key === 'C') && !removed.value) addCompare();
  if ((e.key === 'g' || e.key === 'G') && hasGold.value) ui.gold = !ui.gold;
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
    e.preventDefault();
    ui.step(e.key === 'ArrowRight' ? 1 : -1);
  }
}
onMounted(() => window.addEventListener('keydown', onKey));
onUnmounted(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="overlay" @click.self="ui.closeDetail()">
    <aside class="drawer">
      <button class="close" type="button" aria-label="关闭" @click="ui.closeDetail()">✕</button>

      <div class="art" :class="{ 'portrait-mode': archivedHero }">
        <div class="art-wrap">
          <img
            v-if="!(removed && id < 0)"
            :src="img"
            :alt="name"
            :class="{ 'portrait-only': archivedHero }"
            @error="onImgError"
            @click="lightboxOpen = true"
          />
          <div v-else class="imgph">{{ typeLabel }}</div>
          <button v-if="hasGold" class="gold-toggle" type="button" @click="ui.gold = !ui.gold">
            {{ gold ? '查看普通 N' : '查看金色 G' }}
          </button>
        </div>
      </div>

      <div class="content">
        <div class="title-row">
          <button v-if="ui.detailHistory.length" class="back" type="button" @click="ui.backDetail()">
            ← 返回
          </button>
          <h2>{{ name }}</h2>
          <span v-if="tag === 'diff'" class="badge changed">有改动</span>
          <span v-else-if="tag === 'new'" class="badge new">新增</span>
          <span v-else-if="tag === 'returning'" class="badge new">回归</span>
          <span v-else-if="removed" class="badge removed">已移除</span>
        </div>

        <div class="badges">
          <span class="badge">{{ typeLabel }}</span>
          <span v-if="(raw as Card).disabled || (raw as PoolCard).disabled" class="badge disabled-badge" :title="(raw as Card).disabledReason || (raw as PoolCard).disabledReason || '禁用'">禁</span>
          <span v-if="(raw as Card).armorSolo != null || (raw as PoolCard as any).armorSolo != null" class="badge armor-badge">护甲 {{ (raw as Card).armorSolo ?? (raw as any).armorSolo }} / {{ (raw as Card).armorDuos ?? (raw as any).armorDuos }}</span>
          <span v-if="owner" class="badge hero-badge">英雄：{{ owner }}</span>
          <span v-if="tier" class="badge tier-badge">
            <img :src="asset(`tiers/${tier}.png`)" :alt="`${tier}星`" />{{ tier }} 星
          </span>
          <span v-for="r in raceNames" :key="r" class="badge">{{ r }}</span>
          <span v-for="k in keywordNames" :key="k" class="badge kw">{{ k }}</span>
          <span v-if="!isPool && (raw as Card).noGold" class="badge">无官方金色图</span>
          <span v-if="(raw as Card).duosOnly" class="badge mode-badge">
            <img :src="asset('mode-duo.png')" alt="双打" />仅双打
          </span>
          <span v-if="(raw as Card).solosOnly" class="badge mode-badge">
            <img :src="asset('mode-solo.png')" alt="单打" />仅单排
          </span>
        </div>

        <div v-if="owner" class="owner-row">
          <button v-if="ownerHero" class="owner-hero" type="button" title="查看英雄详情" @click="openOwnerHero">
            <img :src="imgUrl(ownerHero, false)" :alt="owner" />
          </button>
          <div class="owner-info">
            <span class="muted">对应英雄</span>
            <b>{{ owner }}</b>
            <button v-if="ownerHero" class="owner-link" type="button" @click="openOwnerHero">
              查看英雄详情 →
            </button>
          </div>
        </div>

        <div v-if="displayCost !== null" class="cost-line">费用 {{ displayCost }} 枚铸币</div>

        <div v-if="typeLabel === '随从'" class="stats">
          <span class="atk">{{ attack ?? '?' }}</span>
          <span class="slash">/</span>
          <span class="hp">{{ health }}</span>
        </div>

        <div class="actions-row">
          <button
            v-if="!removed"
            class="btn"
            :class="inCompare ? 'ghost' : 'primary'"
            type="button"
            @click="addCompare"
          >
            {{ inCompare ? '已在对比 · 查看' : '＋ 添加对比' }}
          </button>
          <button
            class="btn"
            :class="{ active: singleOpenActive }"
            type="button"
            @click="projectSingle('open')"
          >
            {{ singleOpenActive ? '投屏中' : '投屏' }}
          </button>
          <button
            class="btn ghost"
            :class="{ active: singlePushActive }"
            type="button"
            @click="projectSingle('push')"
          >
            {{ singlePushActive ? '仅推送中' : '仅推送' }}
          </button>
          <button v-if="!isPool" class="btn ghost" type="button" @click="lightboxOpen = true">
            查看大图
          </button>
          <button v-if="!removed" class="btn ghost" type="button" @click="ui.exportOpen = true">
            导出图片
          </button>
        </div>

        <div class="nav-row">
          <button class="nav-btn" type="button" title="上一张（←）" @click="ui.step(-1)">‹</button>
          <span class="nav-hint">← → 切换卡牌</span>
          <button class="nav-btn" type="button" title="下一张（→）" @click="ui.step(1)">›</button>
        </div>

        <div v-if="typeLabel === '英雄'" class="hero-skill">
          <div class="hero-skill-head">
            <h3>英雄技能</h3>
            <span v-if="heroSkill && heroSkill.cost !== undefined && heroSkill.cost !== null" class="skill-cost">
              {{ heroSkill.cost }} 枚铸币
            </span>
          </div>
          <div v-if="heroSkillImage" class="hero-skill-art">
            <img :src="heroSkillImage" alt="英雄技能" @error="hideImg" />
          </div>
          <p class="text">{{ text || '—' }}</p>
          <div v-if="heroBuddies.length" class="buddies">
            <h3>伙伴</h3>
            <div class="rel-grid">
              <button v-for="b in heroBuddies" :key="b.dbfId" type="button" @click="openBuddy(b)">
                <img :src="`/data/images/${b.dbfId}-n.webp`" :alt="b.name" loading="lazy" @error="hideImg" />
                <span>{{ b.name }}</span>
              </button>
            </div>
          </div>
        </div>
        <p v-else class="text">{{ text }}</p>

        <p v-if="flavor" class="flavor">{{ flavor }}</p>

        <div class="meta muted">
          <span>卡牌 ID {{ id }}</span>
          <span v-if="artist">画师 {{ artist }}</span>
        </div>

        <div v-if="diff" class="diffbox">
          <h3>改动详情（37.2 → 37.2.2）</h3>
          <div v-if="diffImages" class="diff-imgs">
            <figure>
              <img :src="diffImages.before" alt="改动前" @error="hideImg" />
              <figcaption>改动前 37.2</figcaption>
            </figure>
            <figure>
              <img :src="diffImages.after" alt="改动后" @error="hideImg" />
              <figcaption>改动后 37.2.2</figcaption>
            </figure>
          </div>
          <div v-for="s in diffStats" :key="s.label" class="diff-row">
            <span class="fl">{{ s.label }}</span>
            <b class="old">{{ s.before }}</b>
            <span class="arrow">→</span>
            <b class="new">{{ s.after }}</b>
          </div>
          <div v-if="diff.changesDetail && diff.changesDetail.length" class="diff-detail">
            <div v-for="(d, i) in diff.changesDetail" :key="i" class="diff-detail-row">
              <span class="fl">{{ fieldLabel(d.field) }}</span>
              <span class="old">{{ plain(d.oldValue) || '—' }}</span>
              <span class="arrow">→</span>
              <span class="new">{{ plain(d.newValue) || '—' }}</span>
            </div>
          </div>
          <div v-if="diffText" class="diff-text">
            <p class="old">{{ diffText.before }}</p>
            <p class="arrow">→</p>
            <p class="new">{{ diffText.after }}</p>
          </div>
          <p v-if="diff.note" class="diff-note">{{ diff.note }}</p>
        </div>

        <div v-if="related.length" class="related">
          <button class="related-toggle" type="button" @click="showRelated = !showRelated">
            {{ showRelated ? '收起衍生牌' : '衍生牌' }} <em>{{ related.length }}</em>
          </button>
          <div v-if="showRelated" class="rel-grid">
            <button v-for="r in related" :key="r.kind + r.id" type="button" @click="openRelated(r)">
              <img :src="r.img" :alt="r.name" loading="lazy" @error="hideImg" />
              <span>{{ r.name }}</span>
            </button>
          </div>
        </div>

        <template v-if="!removed">
          <div class="divider" />
          <ReviewBox :card-id="id" :version="cards.versionTag" />

          <div class="divider" />
          <CommentSection :card-id="id" :version="cards.versionTag" />
        </template>
      </div>
    </aside>

    <Lightbox
      v-if="lightboxOpen && !isPool"
      :name="name"
      :normal="imgUrl(raw as Card, false)"
      :gold="imgUrl(raw as Card, true)"
      :gold-available="hasGold"
      @close="lightboxOpen = false"
    />
  </div>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 50;
  background: rgba(4, 6, 10, 0.62);
  backdrop-filter: blur(3px);
  display: grid;
  place-items: center;
  padding: 24px;
}
.drawer {
  position: relative;
  width: min(720px, 94vw);
  max-height: 92vh;
  overflow: auto;
  display: grid;
  grid-template-columns: 1fr;
  align-items: start;
  background: var(--drawer-bg);
  border: 1px solid var(--line-2);
  border-radius: 14px;
  box-shadow: var(--shadow);
  animation: pop 0.18s ease;
}
@keyframes pop {
  from {
    transform: scale(0.97);
    opacity: 0;
  }
}
.close {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 2;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 1px solid var(--line-2);
  background: rgba(8, 10, 14, 0.7);
  color: var(--text);
  font-size: 13px;
}
.art {
  position: relative;
  background: var(--art-bg);
  border-radius: 14px 14px 0 0;
  border-bottom: 1px solid var(--line);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px 0;
}
.art-wrap {
  position: relative;
  width: auto;
  max-width: 100%;
  display: flex;
  justify-content: center;
}
.art img {
  width: auto;
  max-width: 100%;
  max-height: 50vh;
  display: block;
  object-fit: contain;
  cursor: zoom-in;
}
.art.portrait-mode {
  padding: 0;
  align-items: flex-start;
}
.art.portrait-mode .art-wrap {
  width: 100%;
  max-width: 100%;
  height: 34vh;
  overflow: hidden;
  display: block;
}
.art img.portrait-only {
  width: min(100%, 360px);
  height: auto;
  max-height: none;
  margin: 0 auto;
  object-fit: contain;
}
.imgph {
  width: 240px;
  max-width: 100%;
  aspect-ratio: 404 / 558;
  max-height: 50vh;
  display: grid;
  place-items: center;
  color: var(--muted);
  font-size: 13px;
  background: var(--art-bg);
}
.gold-toggle {
  position: absolute;
  right: 10px;
  bottom: 10px;
  border: 1px solid #e8b45a;
  color: #ffe9bf;
  background: rgba(20, 14, 6, 0.88);
  border-radius: 999px;
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 600;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
}
.gold-toggle:hover {
  background: rgba(40, 28, 12, 0.95);
  color: #fff3d6;
}
.content {
  padding: 16px 18px 40px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.back {
  border: 1px solid var(--line-2);
  background: var(--panel);
  color: var(--muted);
  border-radius: 999px;
  padding: 3px 10px;
  font-size: 11px;
}
.back:hover {
  color: var(--gold-2);
  border-color: var(--gold);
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
.badge.disabled-badge {
  color: #ffd7d7;
  border-color: rgba(255,145,145,.7);
  background: rgba(120,28,32,.45);
}
.badge.armor-badge {
  color: var(--gold-2);
}
.cost-line {
  margin: 8px 0 4px;
  color: var(--gold-2);
  font-size: 13px;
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
  border-color: rgba(232, 180, 90, 0.35);
  color: var(--gold-2);
}
.badge.tier-badge,
.badge.mode-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.badge.hero-badge {
  color: var(--gold-2);
  border-color: rgba(138, 90, 18, 0.5);
  background: var(--gold-dim);
}
.owner-row {
  display: flex;
  align-items: center;
  gap: 10px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 8px 10px;
}
.owner-hero {
  flex: 0 0 auto;
  width: 56px;
  height: 78px;
  padding: 0;
  border: 1px solid var(--line-2);
  border-radius: 7px;
  overflow: hidden;
  background: var(--art-bg);
}
.owner-hero img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.owner-hero:hover {
  border-color: var(--gold);
}
.owner-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.owner-info .muted {
  font-size: 11px;
}
.owner-info b {
  font-size: 14px;
  color: var(--gold-2);
}
.owner-link {
  align-self: flex-start;
  border: 0;
  background: none;
  padding: 0;
  color: var(--muted);
  font-size: 11px;
}
.owner-link:hover {
  color: var(--gold-2);
}
.badge.tier-badge img {
  width: 16px;
  height: 16px;
  object-fit: contain;
}
.badge.mode-badge img {
  width: 15px;
  height: 15px;
  object-fit: contain;
  border-radius: 3px;
}
.badge.changed {
  border-color: rgba(224, 108, 117, 0.6);
  color: var(--red);
}
.badge.new {
  border-color: rgba(123, 200, 108, 0.55);
  color: var(--green);
}
.badge.removed {
  border-color: rgba(224, 108, 117, 0.5);
  color: var(--muted);
  text-decoration: line-through;
}
.diffbox {
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.diffbox h3 {
  margin: 0;
  font-family: var(--serif);
  font-size: 14px;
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
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--art-bg);
}
.diff-imgs figcaption {
  font-size: 10px;
  color: var(--muted);
  text-align: center;
}
.diff-row,
.diff-detail-row {
  display: grid;
  grid-template-columns: 70px 1fr 18px 1fr;
  gap: 6px;
  align-items: baseline;
  font-size: 12px;
  line-height: 1.65;
}
.diff-detail-row {
  grid-template-columns: 60px 1fr 18px 1fr;
}
.fl {
  color: var(--muted);
  font-size: 11px;
}
.old {
  color: var(--muted-2);
  text-decoration: line-through;
  font-weight: 400;
}
.new {
  color: var(--text);
  font-weight: 400;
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
.diff-note {
  margin: 0;
  font-size: 11px;
  color: var(--muted);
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
.flavor {
  margin: 0;
  font-size: 12px;
  font-style: italic;
  color: var(--muted);
}
.meta {
  display: flex;
  gap: 14px;
  font-size: 11px;
}
.actions-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.actions-row .btn.active {
  border-color: var(--gold);
  color: #2a1c07;
  background: linear-gradient(180deg, #e8b45a, #c8933a);
}
.actions-row .btn.ghost.active {
  color: var(--gold-2);
  background: var(--gold-dim);
}
.nav-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.nav-btn {
  width: 30px;
  height: 28px;
  border: 1px solid var(--line-2);
  border-radius: 8px;
  background: var(--panel);
  color: var(--text);
  font-size: 18px;
  line-height: 1;
}
.nav-btn:hover {
  border-color: var(--gold);
  color: var(--gold-2);
}
.nav-hint {
  font-size: 11px;
  color: var(--muted);
}
.notes {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.notes-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}
.notes-head h3 {
  margin: 0;
  font-family: var(--serif);
  font-size: 14px;
}
.note-row {
  display: flex;
  gap: 8px;
  align-items: flex-start;
}
.note-rating {
  width: 84px;
  flex-shrink: 0;
  text-align: center;
}
.note-text {
  resize: vertical;
  min-height: 64px;
}
.hero-skill {
  margin-top: 14px;
  padding: 10px 0;
  border-top: 1px solid var(--line);
}
.buddies {
  margin-top: 10px;
}
.hero-skill-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.skill-cost {
  font-size: 11px;
  color: var(--gold-2);
  border: 1px solid var(--line-2);
  border-radius: 999px;
  padding: 1px 7px;
}
.hero-skill-art {
  margin: 6px 0 8px;
  max-width: 180px;
}
.hero-skill-art img {
  width: 100%;
  display: block;
  border-radius: 8px;
  border: 1px solid var(--line);
}
.related {
  margin-top: 14px;
}
.hero-skill h3,
.buddies h3,
.related h3 {
  margin: 0 0 6px;
  font-family: var(--serif);
  font-size: 13px;
  color: var(--muted);
  font-weight: 500;
}
.related-toggle {
  border: 1px solid var(--line-2);
  background: var(--panel);
  color: var(--gold-2);
  border-radius: 8px;
  padding: 5px 10px;
  font-size: 12px;
  cursor: pointer;
}
.related-toggle em {
  font-style: normal;
  color: var(--muted);
}.rel-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(72px, 1fr));
  gap: 8px;
}
.rel-grid button {
  display: flex;
  flex-direction: column;
  gap: 3px;
  background: none;
  border: 0;
  padding: 0;
  color: inherit;
  text-align: left;
}
.rel-grid img {
  width: 100%;
  aspect-ratio: 404 / 558;
  object-fit: cover;
  border-radius: 8px;
  border: 1px solid var(--line);
}
.rel-grid span {
  font-size: 10px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.divider {
  height: 1px;
  background: var(--line);
  margin: 2px 0;
}
@media (max-width: 760px) {
  .overlay {
    padding: 10px;
  }
  .drawer {
    width: 100%;
    max-height: 94vh;
    grid-template-columns: 1fr;
  }
  .art {
    border-radius: 14px 14px 0 0;
    border-right: 0;
    border-bottom: 1px solid var(--line);
  }
  .art img {
    max-height: 38vh;
    object-fit: contain;
  }
}
</style>






















