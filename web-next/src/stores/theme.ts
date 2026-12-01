import { ref } from 'vue';

export type Theme = 'light' | 'dark';

const theme = ref<Theme>('light');

function apply(value: Theme) {
  theme.value = value;
  document.documentElement.dataset.theme = value;
  try {
    localStorage.setItem('tc-theme', value);
  } catch {
    /* ignore */
  }
}

export function initTheme() {
  const param = new URLSearchParams(location.search).get('theme');
  let saved: Theme = 'light';
  try {
    saved = (localStorage.getItem('tc-theme') as Theme) || 'light';
  } catch {
    /* ignore */
  }
  apply(param === 'dark' || param === 'light' ? param : saved);
}

export function toggleTheme() {
  apply(theme.value === 'light' ? 'dark' : 'light');
}

export function useTheme() {
  return { theme, toggleTheme };
}
