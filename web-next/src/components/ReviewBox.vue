<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useAuthStore } from '../stores/auth';
import { useUiStore } from '../stores/ui';
import { SCORE_TIER, TIERS, TIER_SCORE, useReviewsStore, type Tier } from '../stores/reviews';
import { deleteRating, getRating, getRatings, likeRating, putRating } from '../api/cloud';
import { formatTime } from '../utils/time';
import type { RatingItem, RatingSummary } from '../types';

const props = defineProps<{ cardId: number; version: string }>();
const auth = useAuthStore();
const ui = useUiStore();
const reviews = useReviewsStore();

const tier = ref<Tier>('');
const text = ref('');
const upload = ref(false);
const status = ref('');
const agg = ref<RatingSummary | null>(null);
const items = ref<RatingItem[]>([]);
const sort = ref<'hot' | 'new'>('hot');
const saving = ref(false);
const loading = ref(false);
let ready = false;
let timer: ReturnType<typeof setTimeout> | null = null;

const avgLabel = computed(() => {
  const a = agg.value?.avg || 0;
  if (a >= 4.5) return '夯';
  if (a >= 3.5) return '顶级';
  if (a >= 2.5) return '人上人';
  if (a >= 1.5) return 'NPC';
  if (a > 0) return '拉完了';
  return '—';
});

const dist = computed(() => {
  const d = agg.value?.distribution || {};
  return TIERS.map((t) => ({ t, n: Number(d[String(TIER_SCORE[t])] || 0) }));
});
const total = computed(() => agg.value?.count || 0);
const myId = computed(() => auth.user?.id || 0);

function loadLocal() {
  const r = reviews.get(props.cardId);
  ready = false;
  tier.value = r.tier || '';
  text.value = r.text || '';
  upload.value = !!r.uploaded?.enabled;
  status.value = r.tier || r.text ? '已保存到本地' : '';
  nextTick(() => {
    ready = true;
  });
}

async function loadList() {
  loading.value = true;
  try {
    const token = auth.isLoggedIn ? await auth.ensureAccess() : null;
    const res = await getRatings(props.cardId, props.version, sort.value, token);
    agg.value = res.rating;
    items.value = res.items;
  } catch {
    // 服务端尚未更新时，退回旧的平均分接口，至少保留平均分展示
    try {
      const old = await getRating(props.cardId, props.version);
      agg.value = old.rating;
    } catch {
      agg.value = null;
    }
    items.value = [];
  } finally {
    loading.value = false;
  }
}

async function sync() {
  if (!auth.isLoggedIn) return;
  saving.value = true;
  status.value = '上传中…';
  try {
    const token = await auth.ensureAccess();
    const score = TIER_SCORE[tier.value] || 0;
    if (score) await putRating(props.cardId, score, props.version, token, text.value.trim());
    else await deleteRating(props.cardId, props.version, token).catch(() => undefined);
    reviews.markUploaded(props.cardId, true);
    status.value = '已上传到云端 ' + new Date().toLocaleTimeString('zh-CN');
    await loadList();
  } catch (e) {
    status.value = '上传失败';
    ui.showToast(e instanceof Error ? e.message : '上传失败', 'err');
  } finally {
    saving.value = false;
  }
}

function scheduleSync() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    if (upload.value && auth.isLoggedIn) sync();
  }, 800);
}

watch([tier, text], () => {
  if (!ready) return;
  reviews.save(props.cardId, { tier: tier.value, text: text.value });
  status.value = '已保存到本地';
  scheduleSync();
});

watch(upload, (on) => {
  if (!ready) return;
  reviews.markUploaded(props.cardId, on);
  if (!on) return;
  if (!auth.isLoggedIn) {
    ui.loginOpen = true;
    return;
  }
  sync();
});

watch(
  () => auth.isLoggedIn,
  (on) => {
    if (!on && upload.value) upload.value = false;
    if (on && upload.value) sync();
    loadList();
  }
);

watch(
  () => [props.cardId, props.version],
  () => {
    loadLocal();
    loadList();
  }
);
watch(sort, () => loadList());

async function like(item: RatingItem) {
  if (!auth.isLoggedIn) {
    ui.loginOpen = true;
    return;
  }
  if (item.userId === myId.value) return;
  try {
    const token = await auth.ensureAccess();
    const res = await likeRating(props.cardId, item.userId, props.version, token);
    item.liked = res.liked;
    item.likes = res.likes;
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '点赞失败', 'err');
  }
}


onMounted(() => {
  reviews.load();
  loadLocal();
  loadList();
});
</script>

<template>
  <section class="review">
    <div class="head">
      <h3>评分与评价</h3>
      <span class="count">{{ total }} 人评分</span>
    </div>

    <div class="summary">
      <div class="avg">
        <b>{{ avgLabel }}</b>
        <span v-if="total" class="num">{{ agg?.avg.toFixed(2) }} 分</span>
        <span v-else class="num">暂无平均分</span>
      </div>
      <div class="legend">5 夯 · 4 顶级 · 3 人上人 · 2 NPC · 1 拉完了</div>
      <div v-if="total" class="dist">
        <span v-for="d in dist" :key="d.t">{{ d.t }} <b>{{ d.n }}</b></span>
      </div>
    </div>

    <div v-if="!loading && !total" class="empty">还没有人评分，快来点评吧！</div>

    <div class="editor">
      <div class="row">
        <select v-model="tier" class="select" :disabled="saving">
          <option value="">未评分</option>
          <option v-for="t in TIERS" :key="t" :value="t">{{ t }}</option>
        </select>
        <span class="hint">你的评分</span>
      </div>
      <textarea
        v-model="text"
        class="input area"
        rows="3"
        maxlength="1000"
        placeholder="写点评：留牌、打法、配合…（会随评分一起展示）"
      />
      <div class="foot">
        <label class="upload">
          <input v-model="upload" type="checkbox" :disabled="saving" />
          上传到云端（评分 + 评价）
        </label>
        <span v-if="!auth.isLoggedIn" class="hint2">登录后自动上传</span>
        <span class="status">{{ status }}</span>
      </div>
    </div>

    <div class="list-head">
      <b>全部评价</b>
      <div class="sort">
        <button type="button" :class="{ on: sort === 'hot' }" @click="sort = 'hot'">按热度</button>
        <button type="button" :class="{ on: sort === 'new' }" @click="sort = 'new'">按时间</button>
      </div>
    </div>

    <div v-if="loading && !items.length" class="hint2">加载评价…</div>
    <ul v-else-if="items.length" class="ratings">
      <li v-for="r in items" :key="r.userId" class="rating-item">
        <div class="rhead">
          <span class="score">{{ SCORE_TIER[r.score] }}</span>
          <span class="user">{{ r.username }}</span>
          <span v-if="r.role !== 'user'" class="role">{{ r.role === 'super_admin' ? '超管' : '管理' }}</span>
          <span class="time">{{ formatTime(r.updatedAt) }}</span>
          <button
            class="like"
            type="button"
            :class="{ on: r.liked }"
            :disabled="r.userId === myId"
            :title="r.userId === myId ? '不能给自己的评分点赞' : '点赞'"
            @click="like(r)"
          >
            ♥ {{ r.likes }}
          </button>
        </div>
        <p v-if="r.body" class="body">{{ r.body }}</p>
        <p v-else class="body muted">只打了分，没写评价</p>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.review {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
h3 {
  margin: 0;
  font-family: var(--serif);
  font-size: 15px;
}
.count {
  font-size: 11px;
  color: var(--muted);
}
.summary {
  background: linear-gradient(180deg, var(--panel), var(--panel-2));
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.avg {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.avg b {
  font-family: var(--serif);
  font-size: 24px;
  color: var(--gold-2);
}
.num {
  font-size: 12px;
  color: var(--muted);
}
.legend {
  font-size: 10px;
  color: var(--muted-2);
}
.dist {
  display: flex;
  gap: 10px;
  font-size: 11px;
  color: var(--muted);
}
.dist b {
  color: var(--gold-2);
}
.empty {
  font-size: 12px;
  color: var(--gold-2);
  background: var(--gold-dim);
  border: 1px dashed var(--line-2);
  border-radius: 8px;
  padding: 8px 10px;
}
.editor {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.select {
  background: var(--input-bg);
  color: var(--text);
  border: 1px solid var(--line-2);
  border-radius: 8px;
  padding: 7px 10px;
  font-size: 12px;
}
.hint {
  font-size: 11px;
  color: var(--muted);
}
.area {
  resize: vertical;
  min-height: 64px;
}
.foot {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 12px;
}
.upload {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--muted);
  cursor: pointer;
}
.hint2 {
  font-size: 11px;
  color: var(--muted);
}
.status {
  margin-left: auto;
  color: var(--muted-2);
  font-size: 11px;
}
.list-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-top: 1px solid var(--line);
  padding-top: 8px;
}
.list-head b {
  font-size: 12px;
}
.sort {
  display: flex;
  gap: 4px;
}
.sort button {
  border: 1px solid var(--line);
  background: var(--panel);
  color: var(--muted);
  border-radius: 999px;
  font-size: 10px;
  padding: 2px 8px;
}
.sort button.on {
  border-color: var(--gold);
  color: var(--gold-2);
  background: var(--gold-dim);
}
.ratings {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.rating-item {
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 7px 9px;
  background: var(--panel);
}
.rhead {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
}
.score {
  font-size: 10px;
  font-weight: 700;
  color: #2a1c07;
  background: linear-gradient(180deg, #e8b45a, #c8933a);
  border-radius: 999px;
  padding: 1px 7px;
}
.user {
  color: var(--gold-2);
  font-weight: 600;
}
.role {
  font-size: 9px;
  border: 1px solid rgba(232, 180, 90, 0.4);
  color: var(--gold);
  border-radius: 999px;
  padding: 0 4px;
}
.time {
  color: var(--muted-2);
}
.like {
  margin-left: auto;
  border: 1px solid var(--line);
  background: var(--panel-2);
  color: var(--muted);
  border-radius: 999px;
  padding: 1px 8px;
  font-size: 11px;
}
.like.on {
  color: var(--red);
  border-color: rgba(163, 59, 46, 0.5);
  background: rgba(163, 59, 46, 0.1);
}
.like:disabled {
  opacity: 0.45;
}
.body {
  margin: 5px 0 0;
  font-size: 12.5px;
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;
}
</style>

