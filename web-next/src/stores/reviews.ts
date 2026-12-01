import { ref } from 'vue';
import { defineStore } from 'pinia';

export type Tier = '' | '夯' | '强' | '中' | '弱' | '拉';
export const TIERS: Array<Exclude<Tier, ''>> = ['夯', '顶级', '人上人', 'NPC', '拉完了'];
export const TIER_SCORE: Record<string, number> = { 夯: 5, 顶级: 4, 人上人: 3, NPC: 2, 拉完了: 1 };
export const SCORE_TIER: Record<number, Exclude<Tier, ''>> = { 5: '夯', 4: '顶级', 3: '人上人', 2: 'NPC', 1: '拉完了' };

export interface Review {
  tier: Tier;
  text: string;
  updatedAt?: string;
  uploaded?: { enabled: boolean; commentId?: number | null };
}

const KEY = 'tc-reviews-v1';
const MIGRATED = 'tc-reviews-migrated';

function read(): Record<string, Review> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    return {};
  }
}

const LETTER: Record<string, Exclude<Tier, ''>> = {
  S: '夯',
  A: '顶级',
  B: '人上人',
  C: 'NPC',
  D: '拉完了',
};

const RENAME: Record<string, Exclude<Tier, ''>> = {
  强: '顶级',
  中: '人上人',
  弱: 'NPC',
  拉: '拉完了',
};

export const useReviewsStore = defineStore('reviews', () => {
  const reviews = ref<Record<string, Review>>(read());
  const loaded = ref(false);

  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(reviews.value));
    } catch {
      /* ignore */
    }
  }

  async function load() {
    if (loaded.value) return;
    loaded.value = true;
    // 旧档位改名迁移：强→顶级、中→人上人、弱→NPC、拉→拉完了
    let renamed = false;
    for (const r of Object.values(reviews.value)) {
      const old = String(r.tier || '');
      if (old && !TIERS.includes(old as Exclude<Tier, ''>)) {
        r.tier = (RENAME[old] || '') as Tier;
        renamed = true;
      }
    }
    if (renamed) persist();
    // 迁移旧版笔记接口（S/A/B/C/D → 夯/强/中/弱/拉）
    try {
      if (!localStorage.getItem(MIGRATED)) {
        const notes = (await fetch('/api/notes').then((r) => r.json())) as Record<
          string,
          { rating?: string; text?: string; updatedAt?: string }
        >;
        for (const [id, n] of Object.entries(notes || {})) {
          if (reviews.value[id]) continue;
          const letter = String(n.rating || '').trim().toUpperCase();
          const tier = LETTER[letter] || (Number(n.rating) ? SCORE_TIER[Number(n.rating)] : '') || '';
          if (tier || n.text) {
            reviews.value[id] = {
              tier: tier as Tier,
              text: n.text || '',
              updatedAt: n.updatedAt,
              uploaded: { enabled: false },
            };
          }
        }
        persist();
        localStorage.setItem(MIGRATED, '1');
      }
    } catch {
      /* 旧数据迁移失败不影响使用 */
    }
  }

  function get(id: number | string): Review {
    return reviews.value[String(id)] || { tier: '', text: '' };
  }

  function has(id: number | string): boolean {
    const r = reviews.value[String(id)];
    return !!(r && (r.tier || r.text));
  }

  function count(): number {
    return Object.values(reviews.value).filter((r) => r && (r.tier || r.text)).length;
  }

  function save(id: number | string, patch: Partial<Review>) {
    const key = String(id);
    const cur = reviews.value[key] || { tier: '', text: '' };
    reviews.value[key] = {
      ...cur,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    persist();
  }

  function markUploaded(id: number | string, enabled: boolean, commentId?: number | null) {
    const key = String(id);
    const cur = reviews.value[key];
    if (!cur) return;
    cur.uploaded = { enabled, commentId: commentId === undefined ? cur.uploaded?.commentId : commentId };
    persist();
  }

  return { reviews, loaded, load, get, has, count, save, markUploaded };
});

