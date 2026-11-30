import fs from 'node:fs/promises';
import path from 'node:path';

const API = 'https://webapi.blizzard.cn/hs-cards-api-server/api';
const HSJSON = 'https://api.hearthstonejson.com/v1/latest/zhCN/cards.json';
const UA = { 'User-Agent': 'Mozilla/5.0', Referer: 'https://hs.blizzard.cn/battlegrounds/' };
const DATA = process.env.TAVERNCAS_DATA || path.join(process.cwd(), 'data');

const TYPE_ZH = {
  MINION: '随从', SPELL: '法术', HERO: '英雄', WEAPON: '武器', LOCATION: '地标',
  ENCHANTMENT: '附魔', HERO_POWER: '英雄技能',
  BATTLEGROUND_SPELL: '酒馆法术', BATTLEGROUND_TRINKET: '饰品',
  BATTLEGROUND_ANOMALY: '畸变', BATTLEGROUND_QUEST_REWARD: '奖励',
  BATTLEGROUND_HERO_POWER: '英雄技能', BATTLEGROUND_DUOS: '双打',
};

async function getJson(url, init) {
  const res = await fetch(url, { headers: UA, ...init });
  if (!res.ok) throw new Error(url + ' -> HTTP ' + res.status);
  return res.json();
}

async function fetchDictionary(pathname) {
  const j = await getJson(API + pathname);
  return j?.data?.list ?? j?.data ?? null;
}

async function fetchAllCards() {
  const out = [];
  for (let page = 1; page <= 20; page++) {
    const body = {
      page, page_size: 200, bg_card_type: '', bg_game_mode: '', minion_type: '',
      tier: [], text_filter: '', attack: -1, health: -1, sort: 'tier:asc',
    };
    const j = await getJson(API + '/web/cards/tavern', {
      method: 'POST', headers: { ...UA, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const list = j?.data?.list ?? [];
    const total = j?.data?.total ?? 0;
    out.push(...list);
    if (!list.length || out.length >= total) break;
  }
  return out;
}

const stripTags = (s) => (s || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/[ \t]+/g, ' ').trim();

function normalizeCard(c, oracle) {
  const bg = c.battlegrounds || {};
  const oracleType = oracle.get(c.id)?.type;
  const typeZh = TYPE_ZH[oracleType] || inferType(c) || '其他';
  const image = bg.image || c.image || c.crop_image || '';
  const imageGold = bg.imageGold || c.image_gold || '';
  return {
    id: c.id,
    name: c.name,
    text: stripTags(c.text),
    textRaw: c.text || '',
    flavor: c.flavor_text || '',
    tier: bg.tier ?? null,
    type: typeZh,
    typeId: c.card_type_id,
    minionTypeId: c.minion_type_id,
    attack: c.attack ?? null,
    health: c.health ?? null,
    keywordIds: c.keyword_ids || [],
    spellSchoolId: c.spell_school_id || 0,
    hero: !!bg.hero,
    quest: !!bg.quest,
    reward: !!bg.reward,
    duosOnly: !!bg.duosOnly,
    solosOnly: !!bg.solosOnly,
    childIds: c.child_ids || [],
    upgradeId: bg.upgradeId ?? null,
    parentId: c.parent_id || 0,
    image,
    imageGold,
    artist: c.artist_name || '',
    slug: c.slug || '',
  };
}

const TYPEID_ZH = { 3: '英雄', 4: '随从', 5: '法术', 40: '奖励', 42: '酒馆法术', 43: '畸变', 44: '饰品' };

function inferType(c) {
  const bg = c.battlegrounds || {};
  if (bg.hero) return '英雄';
  if (bg.quest) return '任务';
  if (bg.reward) return '奖励';
  return TYPEID_ZH[c.card_type_id] || null;
}

function pickImageUrl(card, golden) {
  return golden ? card.imageGold : card.image;
}

async function downloadImage(url, file) {
  try {
    await fs.access(file);
    return 'skip';
  } catch {}
  const res = await fetch(url, { headers: { 'User-Agent': UA['User-Agent'] } });
  if (!res.ok) return 'fail:' + res.status;
  const buf = Buffer.from(await res.arrayBuffer());
  await fs.writeFile(file, buf);
  return 'ok';
}

async function pool(items, limit, worker) {
  let i = 0;
  const results = [];
  const runners = Array.from({ length: limit }, async () => {
    while (i < items.length) {
      const idx = i++;
      results[idx] = await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
  return results;
}

async function resolveSeason() {
  const fallback = { season: '未标注赛季', patch: null, state: 'unknown' };
  try {
    const raw = await fs.readFile(path.join(DATA, 'meta', 'seasons.json'), 'utf8');
    const windows = JSON.parse(raw);
    const today = new Date().toISOString().slice(0, 10);
    const hit = windows.find((w) => today >= w.start && today < w.end);
    return hit ? { season: hit.season, patch: hit.patch, state: hit.state } : fallback;
  } catch {
    return fallback;
  }
}

async function main() {
  const withImages = !process.argv.includes('--no-images') && !process.env.TAVERNCAS_SKIP_IMAGES;
  const snapshotDir = path.join(DATA, 'snapshots');
  await fs.mkdir(snapshotDir, { recursive: true });

  console.log('[1/5] 抓取卡牌列表…');
  const raw = await fetchAllCards();
  console.log('    原始条数 =', raw.length);

  console.log('[2/5] 抓取字典…');
  const [modes, cardTypes, minionTypes, filter] = await Promise.all([
    fetchDictionary('/web/cards/tavern/mode'),
    fetchDictionary('/web/cards/tavern/card_type'),
    fetchDictionary('/web/cards/tavern/minion_type'),
    fetchDictionary('/web/cards/tavern/filter'),
  ]);

  console.log('[3/5] 拉取类型参照表（hearthstonejson）…');
  let oracle = new Map();
  try {
    const hs = await getJson(HSJSON);
    oracle = new Map(hs.filter((c) => c.dbfId).map((c) => [c.dbfId, { type: c.type, name: c.name, techLevel: c.techLevel }]));
    console.log('    参照条目 =', oracle.size);
  } catch (e) {
    console.log('    参照表获取失败，降级为规则推断：', e.message);
  }

  console.log('[4/5] 规范化…');
  const cards = raw.map((c) => normalizeCard(c, oracle)).sort((a, b) => (a.tier ?? 99) - (b.tier ?? 99) || a.name.localeCompare(b.name, 'zh'));

  const imgDir = path.join(DATA, 'images');
  await fs.mkdir(imgDir, { recursive: true });

  if (withImages) {
    const jobs = [];
    const exists = async (f) => { try { await fs.access(f); return true; } catch { return false; } };
    for (const c of cards) {
      if (c.image && !(await exists(path.join(imgDir, c.id + '-n.webp')))) jobs.push({ url: c.image, file: path.join(imgDir, c.id + '-n.png') });
      if (c.imageGold && !(await exists(path.join(imgDir, c.id + '-g.webp')))) jobs.push({ url: c.imageGold, file: path.join(imgDir, c.id + '-g.png') });
    }
    console.log('[5/5] 下载卡图', jobs.length, '张…');
    let done = 0, ok = 0, fail = 0, skip = 0;
    await pool(jobs, 8, async (job) => {
      const r = await downloadImage(job.url, job.file);
      if (r === 'ok') ok++; else if (r === 'skip') skip++; else fail++;
      if (++done % 100 === 0) console.log('    进度', done + '/' + jobs.length);
    });
    console.log('    图片 ok=' + ok + ' skip=' + skip + ' fail=' + fail);
  }

  const metaDir = path.join(DATA, 'meta');
  await fs.mkdir(metaDir, { recursive: true });
  const extras = await fs.readFile(path.join(metaDir, 'type-extras.json'), 'utf8').then(JSON.parse).catch(() => ({ minionTypes: [] }));
  const mergedTypes = [...(minionTypes || [])];
  for (const extra of extras.minionTypes || []) {
    if (!mergedTypes.some((m) => Number(m.id) === Number(extra.id))) mergedTypes.push(extra);
  }
  await fs.writeFile(path.join(metaDir, 'dictionaries.json'), JSON.stringify({ modes, cardTypes, minionTypes: mergedTypes, filter }, null, 1), 'utf8');

  const versions = (await fs.readdir(snapshotDir).catch(() => [])).filter((d) => /^v\d+$/.test(d)).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  const last = versions.at(-1);
  const dataVersion = last ? Number(last.slice(1)) + 1 : 1;
  const dir = path.join(snapshotDir, 'v' + dataVersion);
  await fs.mkdir(dir, { recursive: true });

  const label = await resolveSeason();
  const manifest = {
    dataVersion,
    fetchedAt: new Date().toISOString(),
    source: 'webapi.blizzard.cn',
    patch: process.env.TAVERNCAS_PATCH || label.patch,
    season: process.env.TAVERNCAS_SEASON || label.season,
    seasonState: process.env.TAVERNCAS_SEASON_STATE || label.state,
    cardCount: cards.length,
    imageCount: cards.filter((c) => c.image).length,
  };
  await fs.writeFile(path.join(dir, 'cards.json'), JSON.stringify(cards, null, 0), 'utf8');
  await fs.writeFile(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  await fs.writeFile(path.join(DATA, 'current.json'), JSON.stringify({ dataVersion }, null, 2), 'utf8');

  const byType = {};
  for (const c of cards) byType[c.type] = (byType[c.type] || 0) + 1;
  const byTier = {};
  for (const c of cards) if (c.type === '随从') byTier[c.tier] = (byTier[c.tier] || 0) + 1;
  console.log('快照 v' + dataVersion + ' 已写入', dir);
  console.log('类型分布', JSON.stringify(byType));
  console.log('随从星级分布', JSON.stringify(byTier));
}

main().catch((e) => { console.error(e); process.exit(1); });
