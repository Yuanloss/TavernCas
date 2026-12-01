<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useAuthStore } from '../stores/auth';
import { useUiStore } from '../stores/ui';
import { deleteRating, getRating, putRating } from '../api/cloud';
import type { RatingSummary } from '../types';

const props = defineProps<{ cardId: number; version: string }>();
const auth = useAuthStore();
const ui = useUiStore();

const rating = ref<RatingSummary | null>(null);
const loading = ref(false);
const saving = ref(false);
const hover = ref(0);

const myScore = computed(() => rating.value?.mine?.score || 0);
const shown = computed(() => hover.value || myScore.value || 0);

async function load() {
  loading.value = true;
  try {
    const token = auth.isLoggedIn ? await auth.ensureAccess().catch(() => null) : null;
    rating.value = (await getRating(props.cardId, props.version, token)).rating;
  } catch {
    rating.value = null;
  } finally {
    loading.value = false;
  }
}

async function rate(score: number) {
  if (!auth.isLoggedIn) {
    ui.loginOpen = true;
    return;
  }
  saving.value = true;
  try {
    const token = await auth.ensureAccess();
    await putRating(props.cardId, score, props.version, token);
    await load();
    ui.showToast(`已评分 ${score} 星`);
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '评分失败', 'err');
  } finally {
    saving.value = false;
  }
}

async function clearMine() {
  if (!auth.isLoggedIn) return;
  saving.value = true;
  try {
    const token = await auth.ensureAccess();
    await deleteRating(props.cardId, props.version, token);
    await load();
    ui.showToast('已撤销评分');
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '操作失败', 'err');
  } finally {
    saving.value = false;
  }
}

onMounted(load);
watch(() => [props.cardId, props.version], load);
watch(() => auth.isLoggedIn, load);
</script>

<template>
  <div class="rating">
    <div class="line">
      <div class="stars" @mouseleave="hover = 0">
        <button
          v-for="n in 5"
          :key="n"
          type="button"
          class="star"
          :class="{ on: n <= shown, mine: n <= myScore }"
          :disabled="saving"
          @mouseenter="hover = n"
          @click="rate(n)"
        >
          ★
        </button>
      </div>
      <div class="summary">
        <template v-if="rating && rating.count">
          <b>{{ rating.avg.toFixed(1) }}</b>
          <span class="muted">/ 5 · {{ rating.count }} 人</span>
        </template>
        <template v-else-if="!loading">
          <span class="muted">还没有人评分</span>
        </template>
      </div>
    </div>

    <div v-if="auth.isLoggedIn && myScore" class="mine-line">
      我的评分：{{ myScore }} 星
      <button class="link" type="button" :disabled="saving" @click="clearMine">撤销</button>
    </div>
    <div v-else-if="!auth.isLoggedIn" class="mine-line muted">
      登录后可以评分
      <button class="link" type="button" @click="ui.loginOpen = true">去登录</button>
    </div>
  </div>
</template>

<style scoped>
.rating {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.stars {
  display: flex;
  gap: 2px;
}
.star {
  background: none;
  border: 0;
  padding: 0 2px;
  font-size: 22px;
  line-height: 1;
  color: #3a4256;
  transition: color 0.12s, transform 0.12s;
}
.star.on {
  color: var(--gold);
  transform: scale(1.06);
}
.star.mine {
  text-shadow: 0 0 10px rgba(232, 180, 90, 0.5);
}
.summary {
  font-size: 13px;
}
.summary b {
  color: var(--gold-2);
  font-size: 16px;
}
.mine-line {
  font-size: 12px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.link {
  background: none;
  border: 0;
  color: var(--gold);
  font-size: 12px;
  padding: 0;
  text-decoration: underline;
}
</style>
