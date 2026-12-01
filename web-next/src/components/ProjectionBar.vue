<script setup lang="ts">
import { computed } from 'vue';
import { useProjectionStore } from '../stores/projection';
import { useCardsStore } from '../stores/cards';
import { useUiStore } from '../stores/ui';

const proj = useProjectionStore();
const cards = useCardsStore();
const ui = useUiStore();

const names = computed(() => {
  const map = new Map<number, string>();
  for (const c of cards.cards) map.set(c.id, c.name);
  for (const c of [...cards.pool.timewarp, ...cards.pool.buddy]) map.set(c.dbfId, c.name);
  return map;
});
const label = computed(() => (proj.building === 'open' ? '完成并投屏' : '完成并仅推送'));

async function finish() {
  try {
    const del = await proj.finishBuild();
    if (!del) return;
    if (del === 'open') ui.panelOpen = true;
    ui.showToast(del === 'open' ? '投屏卡牌集已建立并打开' : '投屏卡牌集已建立并推送');
  } catch (e) {
    ui.showToast(e instanceof Error ? e.message : '建立失败', 'err');
  }
}
</script>

<template>
  <div v-if="proj.building" class="bar">
    <div class="head">
      <b>投屏卡牌集</b>
      <span class="muted">在资料库点卡牌加入 / 移除，可调整顺序</span>
      <span class="count">{{ proj.buildingIds.length }} 张</span>
    </div>
    <div class="chips">
      <div v-for="(id, i) in proj.buildingIds" :key="id" class="chip">
        <span class="name">{{ names.get(id) || `#${id}` }}</span>
        <button type="button" title="上移" :disabled="i === 0" @click="proj.moveBuild(i, -1)">↑</button>
        <button
          type="button"
          title="下移"
          :disabled="i === proj.buildingIds.length - 1"
          @click="proj.moveBuild(i, 1)"
        >
          ↓
        </button>
        <button type="button" title="移除" @click="proj.removeBuild(i)">✕</button>
      </div>
      <span v-if="!proj.buildingIds.length" class="muted empty">还没有选卡</span>
    </div>
    <div class="actions">
      <button class="btn ghost" type="button" @click="proj.cancelBuild()">取消</button>
      <button class="btn primary" type="button" :disabled="!proj.buildingIds.length" @click="finish">
        {{ label }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.bar {
  position: fixed;
  left: 50%;
  bottom: 16px;
  transform: translateX(-50%);
  z-index: 80;
  width: min(980px, calc(100vw - 32px));
  background: var(--modal-bg);
  border: 1px solid var(--line-2);
  border-radius: 14px;
  box-shadow: var(--shadow);
  padding: 10px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
}
.head .count {
  margin-left: auto;
  color: var(--gold-2);
  font-weight: 700;
}
.chips {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding-bottom: 2px;
  min-height: 32px;
  align-items: center;
}
.chip {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  border: 1px solid var(--line);
  background: var(--panel);
  border-radius: 8px;
  padding: 2px 5px;
  font-size: 11px;
}
.chip .name {
  max-width: 150px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 0 3px;
}
.chip button {
  border: 0;
  background: none;
  color: var(--muted);
  font-size: 11px;
  padding: 0 3px;
}
.chip button:hover:not(:disabled) {
  color: var(--gold-2);
}
.chip button:disabled {
  opacity: 0.3;
}
.empty {
  font-size: 12px;
}
.actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
