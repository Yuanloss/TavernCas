import { defineStore } from 'pinia';
import { ref } from 'vue';

export interface Note {
  rating: string;
  text: string;
  updatedAt?: string;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

export const useNotesStore = defineStore('notes', () => {
  const notes = ref<Record<string, Note>>({});
  const loaded = ref(false);

  async function load() {
    if (loaded.value) return;
    try {
      notes.value = (await fetch('/api/notes').then((r) => r.json())) as Record<string, Note>;
    } catch {
      notes.value = {};
    }
    loaded.value = true;
  }

  function get(id: number | string): Note {
    return notes.value[String(id)] || { rating: '', text: '' };
  }

  function has(id: number | string): boolean {
    const n = notes.value[String(id)];
    return !!(n && (n.rating || n.text));
  }

  function count(): number {
    return Object.values(notes.value).filter((n) => n && (n.rating || n.text)).length;
  }

  async function save(id: number | string, rating: string, text: string) {
    const res = await fetch('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: Number(id), rating, text }),
    }).then((r) => r.json());
    if (res && res.note) notes.value[String(id)] = res.note;
    else delete notes.value[String(id)];
  }

  /** 输入时防抖保存 */
  function queueSave(id: number | string, rating: string, text: string) {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      save(id, rating, text).catch(() => undefined);
    }, 600);
  }

  return { notes, loaded, load, get, has, count, save, queueSave };
});
