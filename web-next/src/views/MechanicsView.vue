<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useUiStore } from '../stores/ui';
import type { Mechanic } from '../types';

const router = useRouter();
const ui = useUiStore();

const mechanics = ref<Mechanic[]>([]);
const error = ref('');
const q = ref('');
const KEY_CARD_LIMIT = 6;

/** 机制页只展示关键牌：不显示英雄，每个机制最多 6 张 */
function displayCards(m: Mechanic) {
  return (m.cards || []).filter((c) => c.type !== '英雄').slice(0, KEY_CARD_LIMIT);
}

const filtered = computed(() => {
  const key = q.value.trim().toLowerCase();
  if (!key) return mechanics.value;
  return mechanics.value.filter(
    (m) =>
      m.name.toLowerCase().includes(key) ||
      (m.desc || '').toLowerCase().includes(key) ||
      (m.aliases || []).some((a) => String(a).toLowerCase().includes(key))
  );
});

function openCard(name: string, type: string) {
  const map: Record<string, string> = {
    随从: 'minion',
    酒馆法术: 'tavern',
    法术: 'spell',
    饰品: 'trinket',
    畸变: 'anomaly',
    奖励: 'reward',
    英雄: 'hero',
  };
  ui.setTab((map[type] || 'minion') as never);
  ui.search = name;
  router.push('/');
}

onMounted(async () => {
  try {
    const data = await fetch('/api/mechanics').then((r) => r.json());
    mechanics.value = (data.mechanics || []) as Mechanic[];
  } catch (e) {
    error.value = e instanceof Error ? e.message : '机制数据加载失败';
  }
});
</script>

<template>
  <section class="mechanics">
    <header class="head">
      <div>
        <h1>机制</h1>
        <p class="muted">S15 新关键词、机制说明与相关卡牌</p>
      </div>
      <input v-model="q" class="input search" placeholder="搜索机制…" />
    </header>

    <div v-if="error" class="empty">{{ error }}</div>
    <div v-else-if="!mechanics.length" class="empty">正在加载机制…</div>

    <div v-else class="list">
      <section v-for="m in filtered" :key="m.id" class="block card-surface">
        <div class="block-head">
          <h2>{{ m.name }}</h2>
          <span class="status" :class="m.status">{{ m.status === 'new' ? '新机制' : '机制' }}</span>
          <span v-if="m.season" class="season">{{ m.season }}</span>
          <span class="count">{{ displayCards(m).length }} 张关键牌<template v-if="m.newCount"> · 新增 {{ m.newCount }}</template></span>
        </div>
        <p class="desc">{{ m.desc }}</p>
        <div class="cards">
          <button
            v-for="c in displayCards(m)"
            :key="c.id"
            type="button"
            class="mini"
            :title="c.name"
            @click="openCard(c.name, c.type)"
          >
            <img :src="`/data/images/${c.id}-n.webp`" :alt="c.name" loading="lazy" />
            <span class="mini-name">{{ c.name }}</span>
          </button>
        </div>
      </section>
      <div v-if="!filtered.length" class="empty">没有匹配的机制</div>
    </div>
  </section>
</template>

<style scoped>
.mechanics {
  padding: 20px 22px 60px;
  max-width: 1100px;
  margin: 0 auto;
}
.head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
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
.search {
  max-width: 240px;
}
.list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.block {
  padding: 16px 18px;
}
.block-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}
h2 {
  margin: 0;
  font-family: var(--serif);
  font-size: 18px;
  color: var(--gold-2);
}
.status {
  font-size: 10px;
  border: 1px solid var(--line-2);
  border-radius: 999px;
  padding: 1px 7px;
  color: var(--muted);
}
.status.new {
  color: var(--green);
  border-color: rgba(123, 200, 108, 0.5);
}
.season {
  font-size: 10px;
  color: var(--muted-2);
}
.count {
  margin-left: auto;
  font-size: 11px;
  color: var(--muted);
}
.desc {
  margin: 8px 0 12px;
  font-size: 13px;
  line-height: 1.75;
  color: var(--text);
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
  gap: 8px;
}
.mini {
  display: flex;
  flex-direction: column;
  gap: 3px;
  background: none;
  border: 0;
  padding: 0;
  color: inherit;
  text-align: left;
}
.mini img {
  width: 100%;
  aspect-ratio: 404 / 558;
  object-fit: contain;
  border-radius: 8px;
  border: 1px solid var(--line);
  transition: transform 0.15s, border-color 0.15s;
}
.mini:hover img {
  transform: translateY(-2px);
  border-color: var(--gold);
}
.mini-name {
  font-size: 10px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.empty {
  padding: 50px 0;
  text-align: center;
  color: var(--muted);
}
</style>


