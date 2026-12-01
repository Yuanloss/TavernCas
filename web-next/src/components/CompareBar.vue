<script setup lang="ts">
import { useCompareStore } from '../stores/compare';
const cmp = useCompareStore();
</script>

<template>
  <transition name="fade">
    <div v-if="cmp.items.length" class="bar">
      <div class="chips">
        <span v-for="it in cmp.items" :key="it.id" class="chip" :title="it.card.name">
          {{ it.card.name }}
          <button type="button" class="x" @click="cmp.remove(it.id)">✕</button>
        </span>
      </div>
      <div class="actions">
        <button class="btn primary" type="button" @click="cmp.show()">对比 {{ cmp.items.length }}</button>
        <button class="btn ghost" type="button" @click="cmp.clear()">清空</button>
      </div>
    </div>
  </transition>
</template>

<style scoped>
.bar {
  position: fixed;
  left: 50%;
  bottom: 18px;
  transform: translateX(-50%);
  z-index: 40;
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: min(900px, calc(100vw - 24px));
  padding: 8px 12px;
  background: var(--panel);
  border: 1px solid var(--line-2);
  border-radius: 999px;
  box-shadow: var(--shadow);
  backdrop-filter: blur(12px);
}
.chips {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  max-width: 520px;
  scrollbar-width: none;
}
.chips::-webkit-scrollbar {
  display: none;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
  font-size: 11px;
  color: var(--muted);
  border: 1px solid var(--line);
  border-radius: 999px;
  padding: 3px 8px;
}
.x {
  background: none;
  border: 0;
  color: var(--muted-2);
  font-size: 10px;
  padding: 0;
}
.x:hover {
  color: var(--red);
}
.actions {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}
</style>

