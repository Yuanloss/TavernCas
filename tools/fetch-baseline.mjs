import fs from 'node:fs/promises';
import path from 'node:path';

const DATA = process.env.TAVERNCAS_DATA || path.join(process.cwd(), 'data');
const UA = { 'User-Agent': 'Mozilla/5.0' };
const INDEX = 'https://api.hearthstonejson.com/v1/';

const TYPE_ZH = {
  MINION: '随从', SPELL: '法术', HERO: '英雄', WEAPON: '武器', LOCATION: '地标',
  ENCHANTMENT: '附魔', HERO_POWER: '英雄技能', BATTLEGROUND_SPELL: '酒馆法术',
  BATTLEGROUND_TRINKET: '饰品', BATTLEGROUND_ANOMALY: '畸变',
  BATTLEGROUND_QUEST_REWARD: '奖励', BATTLEGROUND_HERO_POWER: '英雄技能',
};

async function getJson(url) {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(url + ' -> HTTP ' + res.status);
  return res.json();
}

async function buildList() {
  const html = await fetch(INDEX, { headers: UA }).then((r) => r.text());
  const ids = [...new Set([...html.matchAll(/v1\/(\d{3,7})\//g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
  return ids;
}

function stripTags(s) {
  return (s || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
}

function normalize(c) {
  const type = TYPE_ZH[c.type] || '其他';
  const gold = (c.images && c.images.pngGold) || c.imageGold || '';
  const normal = (c.images && c.images.png) || c.image || '';
  return {
    id: c.dbfId,
    name: c.name,
    text: stripTags(c.text),
    textRaw: c.text || '',
    flavor: c.flavor || '',
    tier: typeof c.techLevel === 'number' && c.techLevel > 0 ? c.techLevel : (c.battlegrounds && c.battlegrounds.tier) || null,
    type,
    typeId: null,
    minionTypeId: 0,
    attack: c.attack ?? null,
    health: c.health ?? null,
    keywordIds: [],
    spellSchoolId: 0,
    hero: type === '英雄',
    quest: false,
    reward: false,
    duosOnly: false,
    solosOnly: false,
    childIds: [],
    upgradeId: null,
    parentId: 0,
    image: normal,
    imageGold: gold,
    artist: c.artist || '',
    slug: c.id || '',
  };
}

async function main() {
  const argv = process.argv.slice(2);
  const arg = (name) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : null;
  };
  const builds = await buildList();
  const build = Number(arg('--build') || builds.at(-2));
  console.log('可用 build 数 =', builds.length, '本次使用 =', build);

  const cards = await getJson(INDEX + build + '/zhCN/cards.json');
  const oracleIds = new Set(cards.map((c) => c.dbfId));

  const currentDir = path.join(DATA, 'snapshots');
  const existing = (await fs.readdir(currentDir).catch(() => [])).filter((n) => /^v\d+$/.test(n));
  let currentCards = [];
  if (existing.length) {
    const latest = existing.sort((a, b) => Number(a.slice(1)) - Number(b.slice(1))).at(-1);
    currentCards = JSON.parse(await fs.readFile(path.join(currentDir, latest, 'cards.json'), 'utf8'));
  }
  const currentIds = new Set(currentCards.map((c) => c.id));
  const currentById = new Map(currentCards.map((c) => [c.id, c]));

  const keepTypes = new Set(['随从', '酒馆法术', '法术', '英雄', '饰品', '畸变', '奖励']);
  const seen = new Set();
  const normalized = cards
    .filter((c) => c.set === 'BATTLEGROUNDS')
    .filter((c) => c.dbfId && keepTypes.has(TYPE_ZH[c.type]))
    .filter((c) => !/\[DNT\]/.test(c.name || ''))
    .filter((c) => (currentIds.size ? currentIds.has(c.dbfId) : true))
    .filter((c) => (seen.has(c.dbfId) ? false : seen.add(c.dbfId)))
    .map(normalize)
    .map((c) => {
      const live = currentById.get(c.id);
      return { ...c, image: live && live.image ? 'cached' : '', imageGold: live && live.imageGold ? 'cached' : '' };
    })
    .sort((a, b) => (a.tier ?? 99) - (b.tier ?? 99) || a.name.localeCompare(b.name, 'zh'));

  const versions = existing.sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  const dataVersion = versions.length ? Number(versions.at(-1).slice(1)) + 1 : 1;
  const dir = path.join(currentDir, 'v' + dataVersion);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'cards.json'), JSON.stringify(normalized, null, 0), 'utf8');

  const fetchedAt = arg('--fetched-at') || new Date().toISOString();
  const manifest = {
    dataVersion,
    fetchedAt,
    source: 'api.hearthstonejson.com build ' + build,
    patch: arg('--patch') || null,
    season: arg('--season') || null,
    seasonState: arg('--state') || 'archived',
    cardCount: normalized.length,
    imageCount: normalized.filter((c) => currentIds.has(c.id)).length,
    note: '历史基线快照：仅元数据，卡图复用同 id 的现有图片',
    poolRestricted: true,
  };
  await fs.writeFile(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  console.log('基线快照 v' + dataVersion + ' 写入', dir, '卡数 =', normalized.length);

  const gone = normalized.filter((c) => !currentIds.has(c.id));
  console.log('当前快照没有的卡（可能为本季移除）=', gone.length, gone.slice(0, 5).map((c) => c.name).join(' / '));
  const added = currentCards.filter((c) => !oracleIds.has(c.id));
  console.log('基线里没有的卡（可能为本季新增）=', added.length, added.slice(0, 5).map((c) => c.name).join(' / '));
}

main().catch((e) => { console.error(e); process.exit(1); });
