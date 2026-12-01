<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { useAuthStore } from '../stores/auth';
import { useUiStore } from '../stores/ui';

const auth = useAuthStore();
const ui = useUiStore();

const mode = ref<'login' | 'register'>('login');
const email = ref('');
const password = ref('');
const username = ref('');
const error = ref('');
const submitting = ref(false);

async function submit() {
  error.value = '';
  submitting.value = true;
  try {
    if (mode.value === 'login') {
      await auth.login(email.value.trim(), password.value);
    } else {
      await auth.register(email.value.trim(), password.value, username.value.trim());
    }
    ui.loginOpen = false;
    ui.showToast(mode.value === 'login' ? '登录成功' : '注册成功');
  } catch (e) {
    error.value = e instanceof Error ? e.message : '操作失败';
  } finally {
    submitting.value = false;
  }
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') ui.loginOpen = false;
}
onMounted(() => window.addEventListener('keydown', onKey));
onUnmounted(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="overlay" @click.self="ui.loginOpen = false">
    <div class="modal card-surface">
      <div class="tabs">
        <button type="button" :class="{ active: mode === 'login' }" @click="mode = 'login'">登录</button>
        <button type="button" :class="{ active: mode === 'register' }" @click="mode = 'register'">注册</button>
      </div>

      <p class="muted hint">游客也能浏览和查看评分/留言；登录后才能评分、留言和反馈。</p>

      <form @submit.prevent="submit">
        <label v-if="mode === 'register'" class="field">
          <span>用户名</span>
          <input v-model="username" class="input" maxlength="24" placeholder="展示用的名字" />
        </label>
        <label class="field">
          <span>邮箱</span>
          <input v-model="email" class="input" type="email" autocomplete="email" placeholder="you@example.com" />
        </label>
        <label class="field">
          <span>密码</span>
          <input
            v-model="password"
            class="input"
            type="password"
            :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
            placeholder="至少 8 位"
          />
        </label>

        <p v-if="error" class="error">{{ error }}</p>

        <button class="btn primary submit" type="submit" :disabled="submitting">
          {{ submitting ? '请稍候…' : mode === 'login' ? '登录' : '注册并登录' }}
        </button>
      </form>

      <button class="close" type="button" aria-label="关闭" @click="ui.loginOpen = false">✕</button>
    </div>
  </div>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: grid;
  place-items: center;
  background: rgba(4, 6, 10, 0.66);
  backdrop-filter: blur(3px);
}
.modal {
  position: relative;
  width: min(380px, calc(100vw - 32px));
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.tabs {
  display: flex;
  gap: 6px;
}
.tabs button {
  flex: 1;
  background: var(--panel);
  border: 1px solid var(--line);
  color: var(--muted);
  border-radius: 8px;
  padding: 8px;
  font-size: 13px;
}
.tabs button.active {
  color: var(--gold-2);
  border-color: rgba(232, 180, 90, 0.5);
  background: var(--gold-dim);
}
.hint {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
}
form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--muted);
}
.error {
  margin: 0;
  color: var(--red);
  font-size: 12px;
}
.submit {
  margin-top: 4px;
}
.close {
  position: absolute;
  top: 10px;
  right: 10px;
  background: none;
  border: 0;
  color: var(--muted);
  font-size: 14px;
}
</style>
