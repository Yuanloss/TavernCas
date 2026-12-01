import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import * as cloud from '../api/cloud';
import type { User } from '../types';

const KEY = { access: 'tc_access', refresh: 'tc_refresh', user: 'tc_user' };

function loadUser(): User | null {
  try {
    return JSON.parse(localStorage.getItem(KEY.user) || 'null');
  } catch {
    return null;
  }
}

function decodeExp(token: string): number {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(part));
    return Number(payload.exp || 0);
  } catch {
    return 0;
  }
}

export const useAuthStore = defineStore('auth', () => {
  const user = ref<User | null>(loadUser());
  const accessToken = ref<string | null>(localStorage.getItem(KEY.access));
  const refreshToken = ref<string | null>(localStorage.getItem(KEY.refresh));
  const loading = ref(false);
  const isLoggedIn = computed(() => !!user.value && !!accessToken.value);

  function persist(result: cloud.AuthResult) {
    user.value = result.user;
    accessToken.value = result.accessToken;
    refreshToken.value = result.refreshToken;
    localStorage.setItem(KEY.user, JSON.stringify(result.user));
    localStorage.setItem(KEY.access, result.accessToken);
    localStorage.setItem(KEY.refresh, result.refreshToken);
  }

  function clear() {
    user.value = null;
    accessToken.value = null;
    refreshToken.value = null;
    localStorage.removeItem(KEY.user);
    localStorage.removeItem(KEY.access);
    localStorage.removeItem(KEY.refresh);
  }

  async function login(email: string, password: string) {
    loading.value = true;
    try {
      persist(await cloud.login(email, password));
    } finally {
      loading.value = false;
    }
  }

  async function register(email: string, password: string, username: string) {
    loading.value = true;
    try {
      persist(await cloud.register(email, password, username));
    } finally {
      loading.value = false;
    }
  }

  async function logout() {
    const rt = refreshToken.value;
    clear();
    if (rt) {
      try {
        await fetch(
          (import.meta.env.VITE_CLOUD_BASE || 'https://58.87.104.12:8443').replace(/\/$/, '') +
            '/api/auth/logout',
          { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: rt }) }
        );
      } catch {
        /* 离线也不影响本地登出 */
      }
    }
  }

  /** 返回一个可用 access token；必要时自动刷新。 */
  async function ensureAccess(): Promise<string> {
    if (accessToken.value && decodeExp(accessToken.value) - Date.now() / 1000 > 60) {
      return accessToken.value;
    }
    if (!refreshToken.value) throw new Error('请先登录');
    const result = await cloud.refresh(refreshToken.value);
    persist(result);
    return result.accessToken;
  }

  return {
    user,
    accessToken,
    refreshToken,
    loading,
    isLoggedIn,
    login,
    register,
    logout,
    ensureAccess,
    clear,
  };
});
