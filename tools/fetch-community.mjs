import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA = path.join(ROOT, 'data');
const patch = process.argv[2] || '37.2';
const url = 'https://bg-db.pages.dev/preview-' + patch + '.json?v=' + Date.now();

async function main() {
  console.log('[1/4] 下载社区数据集 ' + url);
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const raw = await res.json();

  const sectionOf = new Map();
  const sections = (raw.sections || []).map((s) => ({
    id: s.id,
    title: s.title,
    count: (s.items || []).length,
    names: (s.items || []).map((i) => (typeof i === 'string' ? i : i.name)).filter(Boolean),
  }));
  for (const s of raw.sections || []) {
    for (const item of s.items || []) {
      const name = typeof item === 'string' ? item : item.name;
      if (!name) continue;
      const list = sectionOf.get(name) || [];
      list.push(s.title);
      sectionOf.set(name, list);
    }
  }

  console.log('[2/4] 整理 ' + (raw.cards || []).length + ' 条卡牌');
  const cards = {};
  for (const c of raw.cards || []) {
    cards[c.id] = {
      name: c.name,
      kind: c.kind,
      tier: c.tier ?? null,
      attack: c.attack ?? null,
      health: c.health ?? null,
      cost: c.cost ?? null,
      text: c.text || '',
      status: c.status || '',
      sections: sectionOf.get(c.name) || [],
      duosOnly: Boolean(c.duosOnly),
      imageSource: c.imageSource || '',
      goldenImageSource: c.goldenImageSource || '',
    };
  }

  const out = {
    patch: raw.patch || patch,
    launch: raw.launch || '',
    status: raw.status || '',
    reviewed: raw.reviewed || '',
    source: raw.source || '',
    scope: raw.scope || '',
    overview: raw.overview || [],
    sections,
    images: raw.imageBounds || {},
    cards,
  };

  console.log('[3/4] 写入 data/meta/community-' + patch + '.json');
  await fs.mkdir(path.join(DATA, 'meta'), { recursive: true });
  await fs.writeFile(path.join(DATA, 'meta', 'community-' + patch + '.json'), JSON.stringify(out, null, 1), 'utf8');

  console.log('[4/4] 生成 overrides（供界面合并）');
  const overrides = {};
  for (const [id, c] of Object.entries(cards)) {
    if (!c.status || c.status === '保留') continue;
    const status = c.status || '';
    overrides[id] = {
      status,
      isNew: status.includes('新增'),
      isReturning: status.includes('回归'),
      isChanged: status.includes('改动'),
      sections: c.sections,
      heroText: c.kind === '英雄' ? c.text : undefined,
      source: 'bg-db ' + patch,
    };
  }
  await fs.writeFile(path.join(DATA, 'meta', 'overrides.json'), JSON.stringify(overrides, null, 1), 'utf8');

  const stat = {};
  for (const c of Object.values(cards)) stat[c.status || '未标注'] = (stat[c.status || '未标注'] || 0) + 1;
  console.log('完成：卡牌 ' + Object.keys(cards).length + ' · 分区 ' + sections.length + ' · overrides ' + Object.keys(overrides).length);
  console.log('状态分布 ' + JSON.stringify(stat));
  const heroes = Object.values(cards).filter((c) => c.kind === '英雄' && c.text.trim());
  console.log('带技能文本英雄 ' + heroes.length);
}

main().catch((e) => { console.error(e); process.exit(1); });
