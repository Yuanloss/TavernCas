<script setup lang="ts">
import { onMounted, ref } from 'vue';

const w = (window as unknown as { tcWin?: any }).tcWin;
const maximized = ref(false);

onMounted(() => {
  if (!w) return;
  w.onState((s: { maximized: boolean }) => {
    maximized.value = !!s.maximized;
  });
});
</script>

<template>
  <div v-if="w" class="win-controls">
    <button type="button" title="最小化" @click="w.minimize()">—</button>
    <button type="button" :title="maximized ? '还原' : '最大化'" @click="w.toggleMax()">
      {{ maximized ? '❐' : '□' }}
    </button>
    <button type="button" class="close" title="关闭" @click="w.close()">✕</button>
  </div>
</template>

<style scoped>
.win-controls {
  position: fixed;
  top: 0;
  right: 0;
  z-index: 70;
  height: 34px;
  display: flex;
  align-items: center;
  gap: 2px;
  padding-right: 6px;
  -webkit-app-region: no-drag;
}
.win-controls button {
  width: 34px;
  height: 30px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--muted);
  font-size: 13px;
  line-height: 1;
  transition: background 0.12s, color 0.12s;
}
.win-controls button:hover {
  background: rgba(138, 90, 18, 0.16);
  color: var(--text);
}
.win-controls .close:hover {
  background: #b23a2e;
  color: #fff;
}
</style>
