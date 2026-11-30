import fs from 'node:fs/promises';
import path from 'node:path';

export const norm = (v) => (v === null || v === undefined ? 0 : v);

export function stripDigits(text) {
  return (text || '').replace(/[0-9]+/g, '');
}

export function classifyTextDiff(before, after) {
  const a = before || '';
  const b = after || '';
  if (a === b) return 'same';
  if (stripDigits(a) === stripDigits(b)) return 'numbers';
  if (stripDigits(a).replace(/\s+/g, '') === stripDigits(b).replace(/\s+/g, '')) return 'noise';
  return 'text';
}

export async function readJson(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return fallback; }
}

export async function listSnapshots(dataDir) {
  const dir = path.join(dataDir, 'snapshots');
  const names = await fs.readdir(dir).catch(() => []);
  const out = [];
  for (const name of names.filter((n) => /^v\d+$/.test(n))) {
    const manifest = await readJson(path.join(dir, name, 'manifest.json'), null);
    if (!manifest) continue;
    out.push({ ...manifest, version: Number(name.slice(1)) });
  }
  return out.sort((a, b) => new Date(b.fetchedAt) - new Date(a.fetchedAt));
}

export async function readCards(dataDir, version) {
  return readJson(path.join(dataDir, 'snapshots', 'v' + version, 'cards.json'), []);
}

export function diffSnapshots(currentCards, baseCards, olderCards) {
  const baseMap = new Map(baseCards.map((c) => [c.id, c]));
  const currentMap = new Map(currentCards.map((c) => [c.id, c]));
  const added = currentCards.filter((c) => !baseMap.has(c.id));
  const adjusted = [];
  for (const card of currentCards) {
    const before = baseMap.get(card.id);
    if (!before) continue;
    const stats = norm(before.attack) !== norm(card.attack) || norm(before.health) !== norm(card.health) || norm(before.tier) !== norm(card.tier);
    const textKind = classifyTextDiff(before.text, card.text);
    if (!stats && textKind === 'same') continue;
    if (!stats && textKind === 'noise') continue;
    adjusted.push({
      id: card.id,
      name: card.name,
      kind: stats ? 'stats' : textKind,
      before: { attack: norm(before.attack), health: norm(before.health), tier: norm(before.tier), text: before.text || '' },
      after: { attack: norm(card.attack), health: norm(card.health), tier: norm(card.tier), text: card.text || '' },
    });
  }
  const removed = baseCards.filter((c) => !currentMap.has(c.id));
  const olderMap = olderCards ? new Map(olderCards.map((c) => [c.id, c])) : null;
  const returning = olderMap
    ? currentCards.filter((c) => olderMap.has(c.id) && !baseMap.has(c.id))
    : [];
  return { added, adjusted, removed, returning, hasOlder: Boolean(olderMap) };
}

export function pickCards(cards, ids) {
  const map = new Map(cards.map((c) => [c.id, c]));
  return ids.map((id) => map.get(id)).filter(Boolean);
}
