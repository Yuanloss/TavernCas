<script setup lang="ts">
import { useUiStore } from '../stores/ui';
const ui = useUiStore();
</script>

<template>
  <Transition name="fade">
    <div v-if="ui.toast" class="toast" :class="ui.toast.type">{{ ui.toast.msg }}</div>
  </Transition>
</template>

<style scoped>
.toast {
  position: fixed;
  left: 50%;
  bottom: 86px;
  transform: translateX(-50%);
  z-index: 130;
  padding: 10px 18px;
  border-radius: 999px;
  font-size: 13px;
  background: var(--panel-2);
  border: 1px solid var(--line-2);
  color: var(--text);
  box-shadow: var(--shadow);
}
.toast.ok {
  border-color: rgba(123, 200, 108, 0.5);
  color: var(--green);
}
.toast.err {
  border-color: rgba(224, 108, 117, 0.5);
  color: var(--red);
}
</style>
