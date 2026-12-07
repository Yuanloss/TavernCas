/**
 * 用 37.2.3 游戏解析数据整理 TavernCas 数据：
 * - 生成 v3 快照（保留 v1/v2）
 * - 标记衍生随从
 * - 剔除/记录非 BG 卡（香蕉）
 * - 修正明确数据错误
 * - 补充双打/备选文本 textAlt
 *
 * 用法：
 *   node tools/apply-game-3723.mjs
 *   node tools/apply-game-3723.mjs --parser-db "G:\\...\\index.sqlite3" --dry-run
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA = path.join(ROOT, 'data');
const PARSER_DB =
  process.argv.find((x) => x.startsWith('--parser-db='))?.slice('--parser-db='.length) ||
  'G:\\砰砰解析台\\workspace\\cache\\69eb369ee9f04cc5df89\\index.sqlite3';
const DRY = process.argv.includes('--dry-run');

const TOKEN_IDS = new Set([132802, 126816, 126667, 130610, 132532, 132156, 132510]);
const NON_BG_IDS = new Set([1694]); // 香蕉：经典系列，不属于酒馆战棋
const NON_CURRENT_IDS = new Set([95271]); // 腐皮豺狼人：按当前版本从池中移除
const NO_GOLD_IDS = new Set([130610, 132532, 132156]);
const STAT_FIX = new Map([
  [127447, { tier: 3 }], // 时空扭曲电台明星：5 -> 3
  [105523, { attack: null }],
  [132802, { attack: null }],
  [77784, { attack: null }],
]);

function readJson(file, fallback) {
  return fs.readFile(file, 'utf8').then(JSON.parse).catch(() => fallback);
}

function textOf(data) {
  try {
    const arr = data?.m_textInHand?.m_locValues || [];
    return String(arr[12] || '');
  } catch {
    return '';
  }
}

function altsOf(text) {
  return String(text || '')
    .split('@')
    .slice(1)
    .map((x) => x.trim())
    .filter(Boolean);
}

async function main() {
  const cardsV1 = await readJson(path.join(DATA, 'snapshots', 'v1', 'cards.json'), []);
  const hsjson = await readJson(path.join(DATA, 'meta', 'hsjson-latest.json'), []);
  const trinketSize = new Map();
  for (const x of hsjson) {
    if (x && x.dbfId && (x.spellSchool === 'LESSER_TRINKET' || x.spellSchool === 'GREATER_TRINKET')) {
      trinketSize.set(Number(x.dbfId), x.spellSchool === 'LESSER_TRINKET' ? 'small' : 'large');
    }
  }
  const manifestV1 = await readJson(path.join(DATA, 'snapshots', 'v1', 'manifest.json'), {});
  const pool = await readJson(path.join(DATA, 'meta', 'pool-index.json'), { timewarp: [], buddy: [] });
  const removedIndex = await readJson(path.join(DATA, 'meta', 'removed-index.json'), []);
  if (!cardsV1.length) throw new Error('没有找到 v1 快照');

  const db = new DatabaseSync(PARSER_DB, { readOnly: true });
  const rows = db
    .prepare(
      `SELECT c.id AS cid, c.name, c.data AS cdata, f.card_type, f.cost, d.data AS detail
       FROM cards c
       JOIN card_filters f ON f.id = c.id
       LEFT JOIN card_details d ON d.id = c.id
       WHERE f.bg = 1`
    )
    .all();
  db.close();

  const parser = new Map();
  for (const r of rows) {
    try {
      const data = JSON.parse(r.cdata || '{}');
      const dbf = Number(data.dbfid);
      if (!Number.isInteger(dbf)) continue;
      parser.set(dbf, {
        id: r.cid,
        name: r.name,
        detail: JSON.parse(r.detail || '{}'),
        text: textOf(data),
        cost: r.cost ?? null,
      });
    } catch {
      /* ignore malformed row */
    }
  }

  const nonBg = [];
  const cards = [];
  const NAME_BLOCK = new Set([
    '铸币', '刷新', '任务', '奖品', '伙伴', '等级1', '等级2', '等级3', '等级4', '等级5', '等级6', '等级7',
    '大型饰品', '小型饰品', '融合怪', '没有随从', '酒馆法术', '随从', '法术', '英雄', '圣盾', '嘲讽',
    '亡语', '战吼', '风怒', '复生', '烈毒', '进击', '发现', '鲜血宝石', '香蕉', '磁力', '传递',
    '塑造法术', '酒馆币', '三连奖励', '暗月奖品',
  ]);
  const nameIndex = new Map();
  for (const c of cardsV1) if (c.name && !NON_BG_IDS.has(c.id)) nameIndex.set(c.name, c.id);
  for (const k of ['timewarp', 'buddy']) {
    for (const x of pool[k] || []) if (x.name && x.dbfId) nameIndex.set(x.name, Number(x.dbfId));
  }
  const sourceGnoll = cardsV1.find((c) => c.id === 95271);
  const nextRemovedIndex = Array.isArray(removedIndex) ? [...removedIndex] : [];
  if (sourceGnoll && !nextRemovedIndex.some((x) => Number(x.dbfId) === 95271)) {
    nextRemovedIndex.push({
      name: sourceGnoll.name,
      section: '被移除的随从',
      hsId: sourceGnoll.slug || 'BG25_013',
      dbfId: 95271,
      type: 'MINION',
      tier: sourceGnoll.tier,
      attack: sourceGnoll.attack,
      health: sourceGnoll.health,
      minionTypeId: sourceGnoll.minionTypeId,
      minionTypeIds: sourceGnoll.minionTypeIds,
      text: sourceGnoll.text,
      source: '37.2.3 当前池校正',
    });
  }
  let altCount = 0;
  for (const source of cardsV1) {
    if (NON_BG_IDS.has(source.id)) {
      nonBg.push({ ...source, nonBg: true });
      continue;
    }
    if (NON_CURRENT_IDS.has(source.id)) continue;
    const card = { ...source };
    if (TOKEN_IDS.has(card.id)) card.token = true;
    if (NO_GOLD_IDS.has(card.id)) card.noGold = true;
    if (card.type === '饰品') card.size = trinketSize.get(card.id) || undefined;
    const related = (card.childIds || [])
      .map((id) => {
        const r = parser.get(Number(id));
        return r ? { id: Number(id), name: r.name, cost: r.cost } : null;
      })
      .filter((x) => x !== null);
    if (related.length) card.related = related;
    const hay = String(card.text || '').replace(/<[^>]+>/g, '');
    for (const [refName, refId] of nameIndex) {
      if (refName === card.name || refName.length < 2 || NAME_BLOCK.has(refName) || refId === card.id) continue;
      if (!hay.includes(refName)) continue;
      if (related.some((x) => x.id === refId)) continue;
      related.push({ id: refId, name: refName });
      if (related.length >= 12) break;
    }
    const visibleRelated = related.filter((x) => x.name !== card.name);
    if (visibleRelated.length) card.related = visibleRelated;
    const p = parser.get(card.id);
    if (p) {
      const alts = altsOf(p.text);
      if (alts.length) {
        card.textAlt = alts;
        altCount += 1;
      }
    }
    const fix = STAT_FIX.get(card.id);
    if (fix) Object.assign(card, fix);
    cards.push(card);
  }

  const nextPool = {
    ...pool,
    gameVersion: '37.2.3.62133',
    timewarp: (pool.timewarp || []).map((x) => {
      const item = { ...x };
      const fix = STAT_FIX.get(item.dbfId);
      if (fix) Object.assign(item, fix);
      const p = parser.get(item.dbfId);
      if (p) {
        const alts = altsOf(p.text);
        if (alts.length) item.textAlt = alts;
      }
      return item;
    }),
    buddy: (pool.buddy || []).map((x) => {
      const item = { ...x };
      const fix = STAT_FIX.get(item.dbfId);
      if (fix) Object.assign(item, fix);
      const p = parser.get(item.dbfId);
      if (p) {
        const alts = altsOf(p.text);
        if (alts.length) item.textAlt = alts;
      }
      return item;
    }),
    generatedAt: new Date().toISOString(),
  };

  const manifest = {
    ...manifestV1,
    dataVersion: 3,
    patch: '37.2.3',
    gameVersion: '37.2.3.62133',
    seasonState: 'current',
    fetchedAt: new Date().toISOString(),
    source: '游戏客户端 37.2.3.62133 + 砰砰解析台 index.sqlite3',
    cardCount: cards.length,
    note: '37.2.3 数据整理：880 张 BG 卡；衍生随从单独标记；非 BG 香蕉移出。',
  };

  const report = {
    generatedAt: new Date().toISOString(),
    gameVersion: '37.2.3.62133',
    parserDb: PARSER_DB,
    before: {
      cards: cardsV1.length,
      timewarp: (pool.timewarp || []).length,
      buddy: (pool.buddy || []).length,
    },
    after: {
      cards: cards.length,
      timewarp: nextPool.timewarp.length,
      buddy: nextPool.buddy.length,
      tokens: [...TOKEN_IDS],
      nonBg: nonBg.map((c) => ({ id: c.id, name: c.name, type: c.type })),
      cardsWithTextAlt: altCount,
    },
    fixes: [...STAT_FIX.entries()].map(([id, fix]) => ({ id, ...fix })),
  };

  if (DRY) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const backup = path.join(DATA, '.backup-game-' + stamp);
  await fs.mkdir(path.join(backup, 'snapshots'), { recursive: true });
  await fs.mkdir(path.join(backup, 'meta'), { recursive: true });
  await fs.cp(path.join(DATA, 'snapshots', 'v1'), path.join(backup, 'snapshots', 'v1'), { recursive: true });
  await fs.copyFile(path.join(DATA, 'meta', 'pool-index.json'), path.join(backup, 'meta', 'pool-index.json'));
  await fs.copyFile(path.join(DATA, 'current.json'), path.join(backup, 'current.json'));

  const v3 = path.join(DATA, 'snapshots', 'v3');
  await fs.mkdir(v3, { recursive: true });
  await fs.writeFile(path.join(v3, 'cards.json'), JSON.stringify(cards, null, 1), 'utf8');
  await fs.writeFile(path.join(v3, 'manifest.json'), JSON.stringify(manifest, null, 1), 'utf8');
  await fs.writeFile(path.join(DATA, 'meta', 'pool-index.json'), JSON.stringify(nextPool, null, 1), 'utf8');
  await fs.writeFile(path.join(DATA, 'meta', 'non-bg.json'), JSON.stringify(nonBg, null, 1), 'utf8');
  await fs.writeFile(path.join(DATA, 'meta', 'removed-index.json'), JSON.stringify(nextRemovedIndex, null, 1), 'utf8');
  await fs.writeFile(path.join(DATA, 'meta', 'game-37.2.3-diff.json'), JSON.stringify(report, null, 1), 'utf8');
  await fs.writeFile(path.join(DATA, 'current.json'), JSON.stringify({ dataVersion: 3 }, null, 1), 'utf8');

  console.log('v3 数据生成完成');
  console.log(JSON.stringify(report.after, null, 2));
  console.log('备份：' + backup);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});







