<script setup lang="ts">
import { onMounted } from 'vue';
import AppShell from './components/AppShell.vue';
import LoginModal from './components/LoginModal.vue';
import FeedbackModal from './components/FeedbackModal.vue';
import Toast from './components/Toast.vue';
import { useCardsStore } from './stores/cards';
import { useUiStore } from './stores/ui';

const cards = useCardsStore();
const ui = useUiStore();

onMounted(() => {
  cards.init().catch(() => {
    ui.showToast('数据加载失败，请确认本地服务已启动', 'err');
  });
});
</script>

<template>
  <AppShell />
  <LoginModal v-if="ui.loginOpen" />
  <FeedbackModal v-if="ui.feedbackOpen" />
  <Toast />
</template>
