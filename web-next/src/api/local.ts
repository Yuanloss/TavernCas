import type { Card, ChangedEntry, Dicts, Override, PoolCard, Snapshot } from '../types';

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return (await res.json()) as T;
}

export const fetchSnapshots = () => getJson<Snapshot[]>('/api/snapshots');
export const fetchDicts = () => getJson<Dicts>('/api/dicts');
export const fetchCards = (dataVersion: number) => getJson<Card[]>(`/api/cards/${dataVersion}`);
export const fetchPool = () =>
  getJson<{ timewarp: PoolCard[]; buddy: PoolCard[] }>('/api/pool');
export const fetchGoldIds = () => getJson<number[]>('/data/meta/gold-ids.json');
export const fetchChangedCards = () => getJson<{ cards: ChangedEntry[] }>('/api/changed-cards');
export const fetchOverrides = () => getJson<Record<string, Override>>('/api/overrides');
export const fetchPatchData = () =>
  getJson<{ removed?: Array<Record<string, unknown>> }>('/api/patch');

export function imgUrl(card: Card, gold: boolean): string {
  const id = card.id;
  if (gold) {
    if (card.artOld) return `/data/images/${id}-old-g.webp`;
    return `/data/images/${id}-g.webp`;
  }
  if (card.artOld) return `/data/images/${id}-old-n.webp`;
  return `/data/images/${id}-n.webp`;
}

export function poolImgUrl(card: PoolCard, gold: boolean): string {
  return `/data/images/${card.dbfId}-${gold ? 'g' : 'n'}.webp`;
}

/** 找不到图时退回金色图（部分卡只有金色版） */
export function imgFallback(card: Card, gold: boolean): string {
  if (gold) return imgUrl(card, false);
  return imgUrl(card, true);
}
