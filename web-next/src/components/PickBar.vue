<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import { useCompareStore } from '../stores/compare';

const cmp = useCompareStore();

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') cmp.finish();
}
onMounted(() => window.addEventListener('keydown', onKey));
onUnmounted(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="pickbar">
    <span class="text">
      选卡模式：已加入 <b>{{ cmp.items.length }}</b> / {{ cmp.MAX }} 张（点卡面继续加，Esc 完成）
    </span>
    <div class="actions">
      <button class="btn primary" type="button" @click="cmp.finish()">完成</button>
      <button class="btn ghost" type="button" @click="cmp.clear()">取消</button>
    </div>
  </div>
</template>

<style scoped>
.pickbar {
  position: fixed;
  left: 50%;
  bottom: 18px;
  transform: translateX(-50%);
  z-index: 45;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 9px 14px;
  border-radius: 999px;
  background: var(--panel);
  border: 1px solid var(--gold);
  box-shadow: var(--shadow);
  backdrop-filter: blur(12px);
  max-width: calc(100vw - 24px);
}
.text {
  font-size: 12px;
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.text b {
  color: var(--gold-2);
}
.actions {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}
</style>

