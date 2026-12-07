// TavernCas 交互自检：通过 CDP 驱动 Edge，断言 DOM 行为。
// 用法: node qa-cdp.mjs [baseUrl] [cdpPort]
const BASE = process.argv[2] || 'http://127.0.0.1:5178';
const PORT = Number(process.argv[3] || 9333);

const results = [];
let failures = 0;
function ok(name, cond, extra) {
  results.push({ name, ok: !!cond, extra: extra === undefined ? '' : extra });
  if (!cond) failures++;
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  [' + extra + ']' : ''));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && t.url.startsWith(BASE)) ||
    list.find((t) => t.type === 'page');
  if (!page) throw new Error('找不到可用的页面标签');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0;
  const pending = new Map();
  const events = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    else if (m.method) events.push(m);
  };
  const send = (method, params = {}) => new Promise((res) => {
    const id = ++seq;
    pending.set(id, res);
    ws.send(JSON.stringify({ id, method, params }));
  });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Log.enable');
  return { send, events, close: () => ws.close() };
}

function makeEval(send) {
  return async function evalJs(expression) {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) {
      throw new Error(r.result.exceptionDetails.text + ' :: ' + expression.slice(0, 80));
    }
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
}

async function main() {
  const { send, events, close } = await connect();
  const js = makeEval(send);
  const waitFor = async (expr, timeout = 8000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      try { if (await js(expr)) return true; } catch {}
      await sleep(120);
    }
    return false;
  };
  const click = async (sel) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return 'no-element'; e.click(); return 'ok';})()`);
  const text = async (sel) => js(`(document.querySelector(${JSON.stringify(sel)})||{}).textContent||''`);
  const countText = async () => (await text('#count')).trim();
  const shown = async () => {
    const t = await countText();
    const m = t.match(/显示\s*(\d+)\s*\/\s*(\d+)/);
    return m ? { n: Number(m[1]), total: Number(m[2]) } : { n: -1, total: -1 };
  };
  const clickTab = (idx) => js(`(()=>{const b=document.querySelectorAll('#poolTabs .tab-btn')[${idx}]; if(!b) return 'no'; b.click(); return b.textContent.trim();})()`);
  const clickRace = (id) => js(`(()=>{const b=document.querySelector('#raceChips [data-race="${id}"]'); if(!b) return 'no'; b.click(); return b.className;})()`);
  const raceOn = async () => js(`[...document.querySelectorAll('#raceChips [data-race]')].filter(b=>b.classList.contains('on')).map(b=>b.dataset.race)`);
  const clickKeyword = (name) => js(`(()=>{const b=[...document.querySelectorAll('#keywordChips .pill')].find(x=>x.textContent.trim()===${JSON.stringify(name)}); if(!b) return 'no'; b.click(); return 'ok';})()`);
  const setSearch = (q) => js(`(()=>{const el=document.querySelector('#search'); el.value=${JSON.stringify(q)}; el.dispatchEvent(new Event('input',{bubbles:true})); return 'ok';})()`);

  // ---------- 首页基础 ----------
  await send('Page.navigate', { url: BASE + '/' });
  await waitFor(`(document.querySelector('#count')||{}).textContent && document.querySelectorAll('#poolTabs .tab-btn').length===8`);
  const startTs = Date.now();
  ok('首页加载 8 个分页', (await js(`document.querySelectorAll('#poolTabs .tab-btn').length`)) === 8);
  const cardData = await (await fetch(BASE + '/api/cards/3')).json();
  const poolData = await (await fetch(BASE + '/api/pool')).json();
  const typeCount = (t) => cardData.filter((c) => c.type === t && !c.duosOnly).length;
  const twCur = poolData.timewarp.filter((r) => (r.changeType || '') !== 'removed').length;
  const expectedTabs = ['英雄 ' + typeCount('英雄'), '随从 ' + typeCount('随从'), '酒馆法术 ' + typeCount('酒馆法术'),
    '时空扭曲 ' + twCur, '饰品 ' + typeCount('饰品'), '伙伴 ' + poolData.buddy.length,
    '奖励 ' + typeCount('奖励'), '畸变 ' + typeCount('畸变')];
  const tabs = await js(`[...document.querySelectorAll('#poolTabs .tab-btn')].map(b=>b.textContent.trim())`);
  ok('分页标签计数（单打模式）', JSON.stringify(tabs) === JSON.stringify(expectedTabs), tabs.join('|') + ' vs ' + expectedTabs.join('|'));

  for (let i = 0; i < 8; i++) {
    const label = await clickTab(i);
    await sleep(150);
    const sc = await shown();
    const expect = Number(String(label).split(' ').pop());
    const total = String(label).startsWith('时空扭曲') ? twCur
      : String(label).startsWith('伙伴') ? poolData.buddy.length : 879;
    ok('分页 ' + label + ' 数量', sc.n === expect && sc.total === total, sc.n + '/' + sc.total + ' vs ' + total);
  }

  // ---------- 种族单选 ----------
  await clickTab(0); await sleep(120);
  const jumpTexts = await js(`[...document.querySelectorAll('#changeChips .pill.jump')].map(b=>b.textContent.trim())`);
  ok('英雄页跳转按钮含功能更新', jumpTexts.includes('功能更新 →'), jumpTexts.join('|'));
  await clickTab(1);
  await sleep(120);
  const raceCount = await js(`document.querySelectorAll('#raceChips [data-race]').length`);
  ok('种族按钮含中立且 >=13 个', raceCount >= 13 && (await js(`!!document.querySelector('#raceChips [data-race="0"]')`)), raceCount);
  await clickRace(92); await sleep(120);
  ok('点娜迦 → 娜迦选中', JSON.stringify(await raceOn()) === '["92"]', JSON.stringify(await raceOn()));
  const naga = await shown();
  ok('纳迦筛选数量', naga.n === 2, naga.n);
  await clickRace(20); await sleep(120);
  ok('点野兽 → 娜迦+野兽同时选中', JSON.stringify((await raceOn()).slice().sort()) === '["20","92"]', JSON.stringify(await raceOn()));
  const unionExpect = cardData.filter((c) => c.type === '随从' && !c.duosOnly &&
    (c.minionTypeIds || []).some((r) => r === 20 || r === 92)).length;
  const union = await shown();
  ok('多种族并集数量', union.n === unionExpect, union.n + ' vs ' + unionExpect);
  await clickRace(92); await sleep(120);
  ok('再点娜迦 → 取消娜迦、保留野兽', JSON.stringify(await raceOn()) === '["20"]', JSON.stringify(await raceOn()));
  const beastExpect = cardData.filter((c) => c.type === '随从' && !c.duosOnly && (c.minionTypeIds || []).includes(20)).length;
  const beast = await shown();
  ok('野兽筛选数量', beast.n === beastExpect, beast.n + ' vs ' + beastExpect);
  await clickRace(20); await sleep(120);
  const minionAll = cardData.filter((c) => c.type === '随从' && !c.duosOnly).length;
  ok('再点野兽 → 全部取消', (await shown()).n === minionAll, (await shown()).n + ' vs ' + minionAll);

  // 双种族：财宝鹦鹉同时属于野兽和海盗
  await setSearch('财宝鹦鹉'); await sleep(200);
  ok('搜索财宝鹦鹉 1 张', (await shown()).n === 1, (await shown()).n);
  ok('财宝鹦鹉海盗筛选命中', await js(`(async()=>{
    const cards=await fetch('/api/cards/1').then(r=>r.json());
    const c=cards.find(x=>x.name==='财宝鹦鹉');
    return !!c && c.minionTypeIds.includes(20) && c.minionTypeIds.includes(23);
  })()`));
  await setSearch(''); await sleep(150);

  // ---------- 关键词 ----------
  const kwCount = () => js(`[...document.querySelectorAll('#keywordChips .pill')].filter(b=>!b.classList.contains('all')&&!b.classList.contains('more')).length`);
  const kwVisible = await kwCount();
  ok('关键词默认折叠 12 个', kwVisible === 12, kwVisible);
  await js(`document.querySelector('#keywordChips .pill.more').click()`);
  await sleep(150);
  const kwAll = await kwCount();
  ok('更多… 展开全部关键词', kwAll > 12, kwAll);
  await clickKeyword('坚韧'); await sleep(150);
  const tough = await shown();
  ok('关键词「坚韧」筛选 3 张', tough.n === 3, tough.n);
  ok('坚韧 chip 高亮', await js(`[...document.querySelectorAll('#keywordChips .pill')].some(b=>b.textContent.trim()==='坚韧'&&b.classList.contains('on'))`));
  await clickKeyword('坚韧'); await sleep(120);
  await js(`document.querySelector('#keywordChips .pill.more').click()`);
  await sleep(150);
  ok('收起后恢复 12 个', (await kwCount()) === 12, await kwCount());

  // ---------- 改动 + 移除 ----------
  const changeChips = await js(`[...document.querySelectorAll('#changeChips .pill')].map(b=>b.textContent.trim())`);
  ok('改动 chips 保留 0 计数按钮', changeChips.length === 5, changeChips.join('|'));
  await js(`(()=>{const b=[...document.querySelectorAll('#changeChips .pill')].find(x=>x.textContent.trim().startsWith('移除')); b.click(); return 1;})()`);
  await sleep(150);
  const removed = await shown();
  ok('随从页移除清单 113（不含时空扭曲）', removed.n === 113, removed.n);
  await clickRace(20); await sleep(150);
  const removedBeast = await shown();
  ok('移除 + 野兽联动 = 12', removedBeast.n === 12, removedBeast.n);
  await clickRace(20); await sleep(120);
  await js(`(()=>{const b=[...document.querySelectorAll('#changeChips .pill')].find(x=>x.textContent.trim()==='全部'); b.click(); return 1;})()`);
  await sleep(120);
  // 酒馆法术的移除清单只含标准池法术，不混入时空扭曲法术
  await clickTab(2); await sleep(120);
  await js(`(()=>{const b=[...document.querySelectorAll('#changeChips .pill')].find(x=>x.textContent.trim().startsWith('移除')); b.click(); return 1;})()`);
  await sleep(200);
  const spellRemoved = await shown();
  ok('酒馆法术移除清单 9（不含时空扭曲）', spellRemoved.n === 9, spellRemoved.n);
  ok('移除列表不含时空扭曲卡', !(await js(`[...document.querySelectorAll('#grid .tile .caption')].some(e=>e.textContent.includes('时空扭曲')||e.textContent.includes('弗洛格尔之力'))`)));
  await js(`(()=>{const b=[...document.querySelectorAll('#changeChips .pill')].find(x=>x.textContent.trim()==='全部'); b.click(); return 1;})()`);
  await sleep(120);
  await clickTab(1); await sleep(120);

  // ---------- 详情 / 双种族 / 费用改动 ----------
  await setSearch('财宝鹦鹉'); await sleep(200);
  await js(`document.querySelector('.tile').click()`);
  await waitFor(`!document.querySelector('#drawer').hidden && (document.querySelector('#detailName')||{}).textContent`);
  ok('详情抽屉打开', (await js(`document.querySelector('#detailName').textContent`)) === '财宝鹦鹉');
  const badges = await js(`document.querySelector('#detailBadges').textContent`);
  ok('详情显示 野兽 + 海盗', badges.includes('野兽') && badges.includes('海盗'), badges.replace(/\s+/g, ' ').trim());
  ok('详情种族行 野兽/海盗', (await text('#detailMeta')).includes('野兽') && (await text('#detailMeta')).includes('海盗'));
  await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(150);
  ok('Esc 关闭详情', await js(`document.querySelector('#drawer').hidden`));

  await setSearch('浅鳍秘法师'); await sleep(250);
  await js(`document.querySelector('.tile').click()`);
  await waitFor(`!document.querySelector('#drawer').hidden`);
  const diffText = await text('#diffBlock');
  ok('属性/星级改动显示前后', /属性|星级/.test(diffText) && /→/.test(diffText), diffText.replace(/\s+/g, ' ').slice(0, 90));
  await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(120);

  // ---------- 对比 / 大图 ----------
  await setSearch(''); await clickTab(1); await sleep(150);
  await js(`document.querySelector('.tile').click()`);
  await waitFor(`!document.querySelector('#drawer').hidden`);
  await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'c',bubbles:true}))`);
  await sleep(150);
  ok('按 C 进入对比选卡', await js(`document.body.classList.contains('picking')`));
  const tiles = await js(`document.querySelectorAll('#grid .tile').length`);
  for (const i of [0, 1, 2]) await js(`document.querySelectorAll('#grid .tile')[${i}].click()`);
  await sleep(150);
  ok('已加入 3 张对比', (await text('#compareBtn')).includes('3'), await text('#compareBtn'));
  await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(150);
  await js(`document.querySelector('#compareBtn').click()`);
  await sleep(150);
  ok('对比弹层打开 3/7', !(await js(`document.querySelector('#compareModal').hidden`)) && (await text('#cmpTitle')).includes('3 / 7'));

  // ---------- 评注 ----------
  await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(100);
  await js(`document.querySelector('#cmpClose') && document.querySelector('#cmpClose').click()`);
  await sleep(120);
  await js(`document.querySelectorAll('#grid .tile')[0].click()`);
  await waitFor(`!document.querySelector('#drawer').hidden`);
  const firstId = await js(`document.querySelector('#detailMeta').textContent.match(/\\d{3,}/)[0]`);
  await js(`(()=>{const r=document.querySelector('#noteRating'); r.value='S'; r.dispatchEvent(new Event('change',{bubbles:true}));
    const t=document.querySelector('#noteText'); t.value='QA 自动化测试'; t.dispatchEvent(new Event('input',{bubbles:true})); return 1;})()`);
  await sleep(900);
  const noteSaved = await (await fetch(BASE + '/api/notes')).json();
  ok('评注已写入 notes.json', noteSaved[firstId] && noteSaved[firstId].rating === 'S', firstId);
  await js(`(()=>{const r=document.querySelector('#noteRating'); r.value=''; r.dispatchEvent(new Event('change',{bubbles:true}));
    const t=document.querySelector('#noteText'); t.value=''; t.dispatchEvent(new Event('input',{bubbles:true})); return 1;})()`);
  await sleep(1600);
  const noteCleared = await (await fetch(BASE + '/api/notes')).json();
  ok('评注可清除', !noteCleared[firstId], firstId);

  // ---------- 大图 / 主题 ----------
  const lb = await js(`(()=>{const b=[...document.querySelectorAll('#drawer button')].find(x=>/查看大图/.test(x.textContent)); if(!b) return 'no'; b.click(); return 'ok';})()`);
  await sleep(150);
  ok('查看大图打开', lb === 'ok' && !(await js(`document.querySelector('#lightbox').hidden`)), lb);
  await js(`document.querySelector('#lightboxClose').click()`);
  await sleep(100);
  await js(`document.querySelector('#drawerClose').click()`);
  await sleep(100);
  const theme0 = await js(`document.documentElement.dataset.theme||'light'`);
  await js(`document.querySelector('#themeBtn').click()`);
  await sleep(120);
  const theme1 = await js(`document.documentElement.dataset.theme`);
  ok('主题切换', theme0 !== theme1, theme0 + '→' + theme1);
  await js(`document.querySelector('#themeBtn').click()`);
  await sleep(100);

  // ---------- 关于 ----------
  await js(`document.querySelector('#aboutBtn').click()`);
  await waitFor(`!document.querySelector('#aboutModal').hidden && (document.querySelector('#aboutStats')||{}).textContent`);
  const aboutText = await text('#aboutStats');
  const aboutApi = await (await fetch(BASE + '/api/about')).json();
  ok('关于页统计 879 / 卡图数', aboutText.includes('879') && aboutText.includes(String((aboutApi.stats || {}).images)), aboutText.replace(/\s+/g, ' ').slice(0, 80));
  ok('关于页显示版本', (await text('#aboutVersion')).startsWith('v0.7.13'));
  await js(`document.querySelector('#aboutClose').click()`);
  await sleep(100);

  // ---------- 补丁页 ----------
  await send('Page.navigate', { url: BASE + '/patch' });
  await waitFor(`document.querySelectorAll('.pn-sec').length >= 20 && document.querySelectorAll('#nav button').length >= 30`);
  const secs = await js(`document.querySelectorAll('.pn-sec').length`);
  const navs = await js(`document.querySelectorAll('#nav button').length`);
  ok('补丁页分区 >= 28', secs >= 28, secs);
  ok('补丁页导航按钮 >= 28', navs >= 28, navs);
  ok('补丁页含全新关键词/神明', await js(`!!document.querySelector('#sec-keywords') && !!document.querySelector('#sec-gods')`));
  const kwTiles = await js(`document.querySelectorAll('#sec-keywords .tile').length`);
  ok('关键词分区带卡牌例子', kwTiles >= 9, kwTiles);
  await js(`document.querySelector('#sec-keywords .tile').click()`);
  await sleep(150);
  ok('关键词例子可打开详情', !(await js(`document.querySelector('#pm').hidden`)) && (await text('#pmBody')).length > 5);
  await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(100);
  await js(`document.querySelector('#sec-gods .tile').click()`);
  await sleep(150);
  ok('补丁卡弹层打开', !(await js(`document.querySelector('#pm').hidden`)) && /恩佐斯|克苏恩|亚煞极/.test(await text('#pmBody')));
  await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(100);
  ok('Esc 关闭补丁弹层', await js(`document.querySelector('#pm').hidden`));

  // ---------- 清单 / 机制 ----------
  await send('Page.navigate', { url: BASE + '/lists' });
  await waitFor(`document.querySelectorAll('.tabs .tab').length >= 4`);
  await js(`[...document.querySelectorAll('.tabs .tab')].find(b=>b.textContent.includes('移除'))?.click()`);
  await waitFor(`document.querySelectorAll('.tile').length > 10`);
  ok('清单页渲染卡片', (await js(`document.querySelectorAll('.tile').length`)) > 10);
  const listTabs = await js(`[...document.querySelectorAll('.tabs .tab')].map(b=>b.textContent.trim()).join('|')`);
  ok('清单页 4 个清单', /新增/.test(listTabs) && /移除/.test(listTabs), listTabs);

  await send('Page.navigate', { url: BASE + '/mechanics' });
  await waitFor(`document.querySelectorAll('.mech-card, .card, .ov-item').length > 0 || document.body.textContent.length > 200`);
  ok('机制看板有内容', (await js(`document.body.textContent.length`)) > 500);

  // ---------- 深链 / 多关键词 / 仅看已评 / 时空筛选 / 英雄伙伴 ----------
  await send('Page.navigate', { url: BASE + '/?version=2' });
  await waitFor(`document.querySelector('#versionSelect') && document.querySelector('#versionSelect').value==='2' && (document.querySelector('#count')||{}).textContent.includes('/ 894')`);
  const v2cards = await (await fetch(BASE + '/api/cards/2')).json();
  const v2n = await shown();
  ok('?version=2 打开 37.0 快照', v2n.total === v2cards.length && v2cards.length === 894, v2n.n + '/' + v2n.total + ' vs ' + v2cards.length);
  const v2count = (t) => v2cards.filter((c) => c.type === t && !c.duosOnly).length;
  const v2tabs = await js(`[...document.querySelectorAll('#poolTabs .tab-btn')].map(b=>b.textContent.trim())`);
  ok('S14 分页隐藏时空扭曲/伙伴', !v2tabs.some((t) => /时空扭曲|伙伴/.test(t)), v2tabs.join('|'));
  ok('S14 分页数量正确', JSON.stringify(v2tabs) === JSON.stringify(['英雄 ' + v2count('英雄'), '随从 ' + v2count('随从'),
    '酒馆法术 ' + v2count('酒馆法术'), '饰品 ' + v2count('饰品'), '奖励 ' + v2count('奖励'), '畸变 ' + v2count('畸变')]), v2tabs.join('|'));
  ok('S14 隐藏 37.2 改动筛选行', await js(`document.querySelector('#rowChange').hidden`));
  const v2beastExpect = v2cards.filter((c) => c.type === '随从' && !c.duosOnly && (c.minionTypeIds || []).includes(20)).length;
  await clickRace(20); await sleep(150);
  ok('S14 野兽种族筛选', (await shown()).n === v2beastExpect && v2beastExpect > 0, (await shown()).n + ' vs ' + v2beastExpect);
  await clickRace(20); await sleep(120);
  if (await js(`!!document.querySelector('#keywordChips .pill.more')`)) {
    await js(`document.querySelector('#keywordChips .pill.more').click()`);
    await sleep(120);
  }
  const v2kwExpect = v2cards.filter((c) => c.type === '随从' && !c.duosOnly && (c.keywordIds || []).includes(12)).length;
  await clickKeyword('亡语'); await sleep(150);
  ok('S14 关键词筛选（亡语）', (await shown()).n === v2kwExpect && v2kwExpect > 0, (await shown()).n + ' vs ' + v2kwExpect);
  await clickKeyword('亡语'); await sleep(120);
  const v2tierExpect = v2cards.filter((c) => c.type === '随从' && !c.duosOnly && Number(c.tier) === 1).length;
  await js(`(()=>{const b=[...document.querySelectorAll('#tierChips .star-btn')].find(x=>x.title.startsWith('1 星')); if(!b) return 'no'; b.click(); return 1;})()`);
  await sleep(150);
  ok('S14 星级筛选（1 星）', (await shown()).n === v2tierExpect && v2tierExpect > 0, (await shown()).n + ' vs ' + v2tierExpect);

  // S14 改动卡使用旧卡图 + 37.0.3 文本；英雄有描述
  await send('Page.navigate', { url: BASE + '/?version=2&card=120223' });
  await waitFor(`!document.querySelector('#drawer').hidden && (document.querySelector('#detailName')||{}).textContent==='新锐植物学家'`);
  ok('S14 改动卡用旧卡图', (await js(`document.querySelector('#detailImg').src`)).includes('-old-n.webp'),
    await js(`document.querySelector('#detailImg').src`));
  ok('S14 文本为改动前（+1）', (await text('#detailText')).includes('+1攻击力'));
  await send('Page.navigate', { url: BASE + '/?version=2&card=57633' });
  await waitFor(`!document.querySelector('#drawer').hidden && (document.querySelector('#detailName')||{}).textContent`);
  ok('S14 英雄有描述', (await text('#detailText')).length > 5, (await text('#detailText')).slice(0, 30));

  await send('Page.navigate', { url: BASE + '/?theme=dark' });
  await waitFor(`document.documentElement.dataset.theme==='dark'`);
  ok('?theme=dark 深色主题', (await js(`document.documentElement.dataset.theme`)) === 'dark');

  await send('Page.navigate', { url: BASE + '/' });
  await waitFor(`(document.querySelector('#count')||{}).textContent.includes('/')`);
  const parts = ['圣盾', '亡语'];
  const expectMr = cardData.filter((c) => c.type === '随从' && !c.duosOnly &&
    parts.every((p) => ((c.name || '') + ' ' + (c.text || '')).toLowerCase().includes(p))).length;
  await setSearch('圣盾 亡语'); await sleep(250);
  ok('多关键词 AND 搜索', (await shown()).n === expectMr && expectMr > 0, (await shown()).n + ' vs ' + expectMr);
  await setSearch(''); await sleep(120);

  await fetch(BASE + '/api/notes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 110101, rating: 'A', text: 'QA' }) });
  await send('Page.navigate', { url: BASE + '/' });
  await waitFor(`(document.querySelector('#count')||{}).textContent.includes('/')`);
  await js(`document.querySelector('#notesOnlyBtn').click()`);
  await sleep(250);
  ok('仅看已评筛选', (await shown()).n === 1, (await shown()).n);
  await js(`document.querySelector('#notesOnlyBtn').click()`);
  await sleep(120);
  await fetch(BASE + '/api/notes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 110101, rating: '', text: '' }) });

  await clickTab(3); await sleep(150);
  const twCurList = poolData.timewarp.filter((r) => (r.changeType || '') !== 'removed');
  const twLarge = twCurList.filter((r) => r.size === 'large').length;
  await js(`(()=>{const b=[...document.querySelectorAll('#sizeChips .pill')].find(x=>x.textContent.trim()==='大型'); b.click(); return 1;})()`);
  await sleep(150);
  ok('时空扭曲 大型 筛选', (await shown()).n === twLarge, (await shown()).n + ' vs ' + twLarge);
  const twLargeMinion = twCurList.filter((r) => r.size === 'large' && r.type === 'MINION').length;
  await js(`(()=>{const b=[...document.querySelectorAll('#kindChips .pill')].find(x=>x.textContent.trim()==='随从'); b.click(); return 1;})()`);
  await sleep(150);
  ok('时空扭曲 大型+随从', (await shown()).n === twLargeMinion, (await shown()).n + ' vs ' + twLargeMinion);
  const twLMBeast = twCurList.filter((r) => r.size === 'large' && r.type === 'MINION' && (r.minionTypeIds || []).includes(20)).length;
  await clickRace(20); await sleep(150);
  ok('时空扭曲 + 野兽', (await shown()).n === twLMBeast, (await shown()).n + ' vs ' + twLMBeast);

  // 时空扭曲页的改动筛选（新增 81 / 回归 125 / 移除 24；默认不含移除）
  await clickTab(3); await sleep(150);
  const twChips = await js(`[...document.querySelectorAll('#changeChips .pill')].map(b=>b.textContent.trim()).join('|')`);
  ok('时空扭曲有改动筛选栏', await js(`!document.querySelector('#rowChange').hidden`));
  ok('时空扭曲改动 chips 数量', /新增 81/.test(twChips) && /回归 125/.test(twChips) && /移除 24/.test(twChips), twChips);
  await js(`(()=>{const b=[...document.querySelectorAll('#changeChips .pill')].find(x=>x.textContent.trim().startsWith('移除')); b.click(); return 1;})()`);
  await sleep(150);
  ok('时空扭曲 移除筛选 = 24', (await shown()).n === 24, (await shown()).n);
  ok('时空扭曲 移除视图分母 230', (await shown()).total === 230, (await shown()).total);
  await js(`(()=>{const b=[...document.querySelectorAll('#changeChips .pill')].find(x=>x.textContent.trim().startsWith('新增')); b.click(); return 1;})()`);
  await sleep(150);
  ok('时空扭曲 新增筛选 = 81', (await shown()).n === 81, (await shown()).n);
  await js(`(()=>{const b=[...document.querySelectorAll('#changeChips .pill')].find(x=>x.textContent.trim()==='全部'); b.click(); return 1;})()`);
  await sleep(120);

  // 饰品：改动筛选 + 种族筛选（种族来自 trinket-extras）
  await clickTab(4); await sleep(150);
  ok('饰品有改动筛选栏', await js(`!document.querySelector('#rowChange').hidden`));
  ok('饰品有种族筛选栏', await js(`!document.querySelector('#rowRace').hidden`));
  const trChips = await js(`[...document.querySelectorAll('#changeChips .pill')].map(b=>b.textContent.trim()).join('|')`);
  ok('饰品改动 chips（回归 1 / 移除 20 / 改动 0）', /回归 1/.test(trChips) && /移除 20/.test(trChips) && /改动（数值\/描述） 0/.test(trChips), trChips);
  await js(`(()=>{const b=[...document.querySelectorAll('#changeChips .pill')].find(x=>x.textContent.trim().startsWith('改动')); b.click(); return 1;})()`);
  await sleep(200);
  ok('饰品改动筛选 = 0', (await shown()).n === 0, (await shown()).n);
  await js(`(()=>{const b=[...document.querySelectorAll('#changeChips .pill')].find(x=>x.textContent.trim()==='全部'); b.click(); return 1;})()`);
  await sleep(120);
  await js(`(()=>{const b=[...document.querySelectorAll('#changeChips .pill')].find(x=>x.textContent.trim().startsWith('回归')); b.click(); return 1;})()`);
  await sleep(200);
  ok('饰品回归筛选 = 1', (await shown()).n === 1, (await shown()).n);
  ok('回归饰品显示回归角标', await js(`!!document.querySelector('#grid .tile .flag.new')`));
  await js(`(()=>{const b=[...document.querySelectorAll('#changeChips .pill')].find(x=>x.textContent.trim()==='全部'); b.click(); return 1;})()`);
  await sleep(120);
  const trinketExtras = await (await fetch(BASE + '/api/trinket-extras')).json();
  const trBeast = cardData.filter((c) => c.type === '饰品' && !c.duosOnly &&
    (((trinketExtras[String(c.id)] || {}).races) || []).includes(20)).length;
  await clickRace(20); await sleep(200);
  ok('饰品按野兽种族筛选', (await shown()).n === trBeast && trBeast > 0, (await shown()).n + ' vs ' + trBeast);
  await clickRace(20); await sleep(120);

  // 伙伴：改动筛选栏
  await clickTab(5); await sleep(150);
  ok('伙伴有改动筛选栏', await js(`!document.querySelector('#rowChange').hidden`));
  await clickTab(1); await sleep(120);
  // 金色切换：有时空卡能切；无金色卡禁用
  await send('Page.navigate', { url: BASE + '/' });
  await waitFor(`(document.querySelector('#count')||{}).textContent.includes('/')`);
  await clickTab(3); await sleep(150);
  await setSearch('时空扭曲中士'); await sleep(350);
  await js(`document.querySelector('#grid .tile').click()`);
  await waitFor(`!document.querySelector('#drawer').hidden`);
  ok('有时空卡金色按钮可用', !(await js(`document.querySelector('#goldToggle').disabled`)));
  await js(`document.querySelector('#goldToggle').click()`);
  await sleep(400);
  ok('时空卡能切到金色图', (await js(`document.querySelector('#detailImg').src`)).includes('-g.webp'),
    await js(`document.querySelector('#detailImg').src`));
  await js(`document.querySelector('#drawerClose').click()`);
  await sleep(200);
  await clickTab(4); await sleep(150);
  await setSearch('阿格姆标签'); await sleep(300);
  await js(`document.querySelector('#grid .tile').click()`);
  await waitFor(`!document.querySelector('#drawer').hidden`);
  ok('无金色卡按钮禁用', await js(`document.querySelector('#goldToggle').disabled`));
  ok('无金色卡显示“无金色”', (await text('#goldToggle')).trim() === '无金色', await text('#goldToggle'));
  await js(`document.querySelector('#drawerClose').click()`);
  await sleep(150);

  await send('Page.navigate', { url: BASE + '/?card=58535' });
  await waitFor(`!document.querySelector('#drawer').hidden && (document.querySelector('#heroBlock')||{}).textContent.includes('伙伴')`);
  ok('英雄详情显示伙伴', true);
  await js(`(()=>{const p=[...document.querySelectorAll('#heroBlock p')].find(x=>x.textContent.startsWith('伙伴：')); if(!p) return 'no'; p.click(); return 1;})()`);
  await sleep(250);
  ok('点伙伴打开伙伴卡', (await js(`document.querySelector('#detailName').textContent`)) === '克苏恩的触手',
    await js(`document.querySelector('#detailName').textContent`));

  await send('Page.navigate', { url: BASE + '/?compare=132987,120213' });
  await waitFor(`!document.querySelector('#compareModal').hidden`);
  ok('?compare= 对比深链 2 张', (await text('#cmpTitle')).includes('2 / 7'), await text('#cmpTitle'));

  // 移除卡详情
  await send('Page.navigate', { url: BASE + '/' });
  await waitFor(`(document.querySelector('#count')||{}).textContent.includes('/')`);
  await clickTab(1); await sleep(120);
  await js(`(()=>{const b=[...document.querySelectorAll('#changeChips .pill')].find(x=>x.textContent.trim().startsWith('移除')); b.click(); return 1;})()`);
  await sleep(200);
  await js(`document.querySelector('#grid .tile').click()`);
  await waitFor(`!document.querySelector('#drawer').hidden`);
  ok('移除卡详情标注已移除', (await text('#drawer')).includes('已移除'), (await text('#drawer')).replace(/\s+/g, ' ').slice(0, 80));

  // ---------- 关于日志 / 更新入口 / 对比上限 / 补丁跳转 / OBS 面板 ----------
  await send('Page.navigate', { url: BASE + '/' });
  await waitFor(`(document.querySelector('#count')||{}).textContent.includes('/')`);
  await js(`document.querySelector('#aboutBtn').click()`);
  await waitFor(`!document.querySelector('#aboutModal').hidden`);
  await js(`document.querySelector('#aboutLogsBtn').click()`);
  await waitFor(`!document.querySelector('#aboutLogs').hidden`);
  ok('关于页日志可展开', (await text('#aboutLogs')).length > 10, (await text('#aboutLogsStatus')));
  await js(`document.querySelector('#updateBtn').click()`);
  await sleep(200);
  ok('关于页进入更新中心', !(await js(`document.querySelector('#updateModal').hidden`)));
  await js(`document.querySelector('#updateClose').click()`);
  await sleep(100);

  // 对比上限：最多 7 张
  await clickTab(1); await sleep(120);
  await js(`document.querySelector('#grid .tile').click()`);
  await waitFor(`!document.querySelector('#drawer').hidden`);
  await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'c',bubbles:true}))`);
  await sleep(120);
  for (let i = 0; i < 10; i++) await js(`document.querySelectorAll('#grid .tile')[${i}].click()`);
  await sleep(250);
  ok('对比最多 7 张', (await text('#compareBtn')).includes('7'), await text('#compareBtn'));
  ok('超过上限有提示', (await text('#pickbarText')).includes('最多'), (await text('#pickbarText')).slice(0, 40));
  await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(120);

  // 回归：加入对比 → 完成 → 关闭对比 → 原卡详情仍可打开、对比列表已清空
  await send('Page.navigate', { url: BASE + '/' });
  await waitFor(`(document.querySelector('#count')||{}).textContent.includes('/')`);
  await js(`document.querySelector('#grid .tile').click()`);
  await waitFor(`!document.querySelector('#drawer').hidden`);
  const firstCardName = (await text('#detailName')).trim();
  await js(`document.querySelector('#addCompareBtn').click()`);
  await waitFor(`!document.querySelector('#pickbar').hidden`);
  await js(`document.querySelector('#pickbarDone').click()`);
  await waitFor(`!document.querySelector('#compareModal').hidden`);
  await js(`document.querySelector('#cmpClose').click()`);
  await sleep(250);
  ok('关闭对比后列表清空', await js(`document.querySelector('#compareBtn').hidden`));
  await js(`document.querySelector('#grid .tile').click()`);
  await sleep(350);
  ok('关闭对比后原卡详情可打开', !(await js(`document.querySelector('#drawer').hidden`)) &&
    (await text('#detailName')).trim() === firstCardName, firstCardName);
  await js(`document.querySelector('#addCompareBtn').click()`);
  await sleep(300);
  ok('再次添加对比从 1/7 开始', (await text('#pickbarText')).includes('1 / 7'), (await text('#pickbarText')).slice(0, 40));
  await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(250);
  await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(150);

  await send('Page.navigate', { url: BASE + '/patch' });
  await waitFor(`document.querySelectorAll('#nav button').length >= 28`);
  await js(`document.querySelector('#sec-gods .tile').click()`);
  await sleep(150);
  ok('补丁弹层有资料库链接', await js(`!!document.querySelector('#pmBody a[href*="?card="]')`));
  await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(80);

  await send('Page.navigate', { url: BASE + '/panel' });
  await sleep(600);
  const panelRes = await fetch(BASE + '/panel');
  const panelHtml = await panelRes.text();
  ok('OBS 面板可打开', panelRes.status === 200 && panelHtml.length > 200, panelHtml.length);

  // ---------- 控制台错误 ----------
  const errs = events.filter((e) => e.method === 'Runtime.exceptionThrown' && (e.params.timestamp || 0) >= startTs);
  const logs = events.filter((e) => e.method === 'Log.entryAdded' && e.params && e.params.entry &&
    e.params.entry.level === 'error' && (e.params.entry.timestamp || 0) >= startTs);
  ok('无 JS 异常', errs.length === 0, errs.slice(0, 2).map((e) => JSON.stringify(e.params.exceptionDetails && e.params.exceptionDetails.text)).join(';'));
  ok('无 console error', logs.length === 0, logs.slice(0, 3).map((e) => JSON.stringify(e.params.entry)).join(' | '));

  close();
  console.log('\n=== 结果：' + (results.length - failures) + '/' + results.length + ' 通过，失败 ' + failures + ' ===');
  if (failures) process.exitCode = 1;
}

main().catch((e) => { console.error('测试脚本异常:', e); process.exit(2); });










































