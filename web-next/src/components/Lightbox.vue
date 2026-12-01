<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';

const props = defineProps<{
  name: string;
  normal: string;
  gold: string;
  goldAvailable: boolean;
}>();
const emit = defineEmits<{ (e: 'close'): void }>();

const isGold = ref(false);
const src = computed(() => (isGold.value && props.goldAvailable ? props.gold : props.normal));

watch(
  () => props.normal,
  () => (isGold.value = false)
);

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.stopPropagation();
    emit('close');
  }
  if ((e.key === 'g' || e.key === 'G') && props.goldAvailable) {
    e.stopPropagation();
    isGold.value = !isGold.value;
  }
}
onMounted(() => window.addEventListener('keydown', onKey, true));
onUnmounted(() => window.removeEventListener('keydown', onKey, true));
</script>

<template>
  <div class="lightbox" @click.self="emit('close')">
    <img :src="src" :alt="name" />
    <div class="bar">
      <span class="name">{{ name }}<span v-if="isGold" class="gold"> · 金色</span></span>
      <span class="hint">G 切金色 · Esc 关闭</span>
      <button v-if="goldAvailable" class="btn ghost" type="button" @click.stop="isGold = !isGold">
        {{ isGold ? '普通' : '金色' }}
      </button>
      <button class="btn ghost" type="button" @click.stop="emit('close')">✕</button>
    </div>
  </div>
</template>

<style scoped>
.lightbox {
  position: fixed;
  inset: 0;
  z-index: 110;
  background: rgba(2, 3, 6, 0.92);
  display: grid;
  place-items: center;
  padding: 48px 24px 72px;
}
img {
  max-width: 94vw;
  max-height: 86vh;
  object-fit: contain;
  border-radius: 10px;
  box-shadow: 0 20px 70px rgba(0, 0, 0, 0.7);
}
.bar {
  position: fixed;
  left: 50%;
  bottom: 16px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 12px;
  background: rgba(14, 18, 26, 0.92);
  border: 1px solid var(--line-2);
  border-radius: 999px;
  padding: 8px 14px;
  color: var(--text);
  font-size: 12px;
}
.name {
  color: #f7dda4;
  font-weight: 600;
}
.gold {
  color: #e8b45a;
}
.hint {
  color: #d8cbb2;
}
.bar .btn {
  color: #f3e7cf;
  border-color: rgba(232, 180, 90, 0.55);
  background: rgba(255, 255, 255, 0.06);
}
.bar .btn:hover {
  color: #fff6df;
  background: rgba(232, 180, 90, 0.18);
  border-color: #e8b45a;
}
</style>
