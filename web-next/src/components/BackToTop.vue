<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { asset } from '../utils/asset';

const visible = ref(false);
let el: HTMLElement | null = null;

function onScroll() {
  visible.value = (el?.scrollTop || 0) > 600;
}
function toTop() {
  el?.scrollTo({ top: 0, behavior: 'smooth' });
}
onMounted(() => {
  el = document.querySelector('.main');
  el?.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
});
onUnmounted(() => {
  el?.removeEventListener('scroll', onScroll);
});
</script>

<template>
  <transition name="fade">
    <button v-if="visible" class="to-top" type="button" title="回到顶部" @click="toTop">
      <img :src="asset('up-arrow.png')" alt="回到顶部" />
    </button>
  </transition>
</template>

<style scoped>
.to-top {
  position: fixed;
  right: 22px;
  bottom: 92px;
  z-index: 40;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 1px solid var(--line-2);
  background: linear-gradient(180deg, var(--panel), var(--panel-2));
  box-shadow: var(--shadow);
  display: grid;
  place-items: center;
  padding: 6px;
}
.to-top:hover {
  border-color: var(--gold);
  transform: translateY(-2px);
}
.to-top img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
</style>

