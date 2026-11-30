const state = {
  snapshots: [],
  version: null,
  cards: [],
  base: null,
  baseMap: new Map(),
  dicts: null,
  filters: { q: '', tab: 'minion', tiers: [], sizes: [], kinds: [], races: [], keywords: [], modes: ['solos'], sort: 'tier', changes: [], notesOnly: false },
  kwExpanded: false,
  notes: {},
  overrides: {},
  heroExtras: {},
  trinketExtras: {},
  goldIds: new Set(),
  oldArt: new Set(),
  oldGold: new Set(),
  patch: null,
  poolCards: { timewarp: [], buddy: [] },
  changedCards: new Map(),
  changedCardsById: new Map(),
  remoteMissing: [],
  view: [],
  selected: null,
  compare: [],
  compareSel: null,
  picking: false,
  lightboxGold: false,
  gold: false,
};

const MAX_COMPARE = 7;

const $ = (id) => document.getElementById(id);
const TYPE_ORDER = ['', '随从', '酒馆法术', '法术', '英雄', '饰品', '畸变', '奖励'];
const TIERS = [1, 2, 3, 4, 5, 6, 7];

function imgUrl(id, gold) {
  // 归档快照里「37.2 改动」的卡使用旧版卡图（-old-n / -old-g）
  const old = state.oldArt && state.oldArt.has(String(id));
  const useGold = gold && (!old || (state.oldGold && state.oldGold.has(String(id))));
  return '/data/images/' + id + (old ? '-old' : '') + (useGold ? '-g' : '-n') + '.webp';
}

function withFallback(img, id, gold) {
  img.onerror = () => {
    const step = Number(img.dataset.fallback || 0);
    if (step >= 3) { img.onerror = null; return; }
    img.dataset.fallback = String(step + 1);
    if (step === 0) {
      img.src = '/data/images/' + id + (gold ? '-n.webp' : '-n.png');
    } else if (step === 1) {
      img.src = '/data/images/' + id + '-n.png';
    } else {
      img.onerror = null;
    }
  };
}

function norm(v) {
  return v === null || v === undefined ? 0 : v;
}

function stripDigits(text) {
  return (text || '').replace(/[0-9]+/g, '');
}

function classifyTextDiff(before, after) {
  const a = before || '';
  const b = after || '';
  if (a === b) return 'same';
  if (stripDigits(a) === stripDigits(b)) return 'numbers';
  if (stripDigits(a).replace(/\s+/g, '') === stripDigits(b).replace(/\s+/g, '')) return 'noise';
  return 'text';
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const btn = $('themeBtn');
  if (btn) btn.textContent = theme === 'light' ? '🌙 夜间' : '☀ 日间';
  try { localStorage.setItem('tc-theme', theme); } catch {}
}

function toggleTheme() {
  const cur = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  applyTheme(cur === 'light' ? 'dark' : 'light');
}

function openLightbox() {
  if (!state.selected) return;
  state.lightboxGold = false;
  renderLightbox();
  $('lightbox').hidden = false;
}

function renderLightbox() {
  const c = state.selected;
  if (!c) return;
  const gold = state.lightboxGold && c.imageGold;
  const img = $('lightboxImg');
  img.onerror = () => { img.onerror = null; img.src = '/data/images/' + c.id + (gold ? '-g.png' : '-n.png'); };
  img.src = imgUrl(c.id, gold);
  $('lightboxName').textContent = c.name + (gold ? ' · 金色' : '');
}

function closeLightbox() {
  $('lightbox').hidden = true;
}

async function init() {
  const themeParam = new URLSearchParams(location.search).get('theme');
  applyTheme(themeParam === 'dark' || themeParam === 'light'
    ? themeParam
    : (() => { try { return localStorage.getItem('tc-theme') || 'light'; } catch { return 'light'; } })());
  watchModalScrollLock();
  state.dicts = await fetch('/api/dicts').then((r) => r.json()).catch(() => ({}));
  state.goldIds = new Set((await fetch('/data/meta/gold-ids.json').then((r) => r.json()).catch(() => [])).map(String));
  state.notes = await fetch('/api/notes').then((r) => r.json()).catch(() => ({}));
  state.poolCards = await fetch('/api/pool').then((r) => r.json()).catch(() => ({ timewarp: [], buddy: [] }));
  const changed = await fetch('/api/changed-cards').then((r) => r.json()).catch(() => ({ cards: [] }));
  state.changedCards = new Map(((changed && changed.cards) || []).map((x) => [x.name, x]));
  state.changedCardsById = new Map(((changed && changed.cards) || []).map((x) => [String(x.id ?? x.afterImageId ?? x.name), x]));
  const [ov, hx, pt, te] = await Promise.all([
    fetch('/api/overrides').then((r) => r.json()).catch(() => ({})),
    fetch('/api/heroes').then((r) => r.json()).catch(() => ({})),
    fetch('/api/patch').then((r) => r.json()).catch(() => null),
    fetch('/api/trinket-extras').then((r) => r.json()).catch(() => ({})),
  ]);
  state.overrides = ov || {};
  state.heroExtras = hx || {};
  state.patch = pt;
  state.trinketExtras = te || {};
  state.snapshots = await fetch('/api/snapshots').then((r) => r.json());
  if (!state.snapshots.length) {
    $('empty').hidden = false;
    $('empty').textContent = '还没有数据快照，请先运行 npm run fetch';
    return;
  }
  const wanted = Number(new URLSearchParams(location.search).get('version'));
  const byTime = [...state.snapshots].sort((a, b) => new Date(b.fetchedAt) - new Date(a.fetchedAt));
  const initial = state.snapshots.find((s) => s.version === wanted) || byTime[0];
  renderVersionSelect();
  await loadVersion(initial.version);
  $('versionSelect').value = String(initial.version);
  bindEvents();
  if (new URLSearchParams(location.search).get('help') === '1') $('helpModal').hidden = false;
  if (new URLSearchParams(location.search).get('import') === '1') $('importModal').hidden = false;
  if (new URLSearchParams(location.search).get('about') === '1') openAbout();
  const params = new URLSearchParams(location.search);
  const presetQ = params.get('q');
  if (presetQ) {
    state.filters.q = presetQ;
    state.filters.tab = 'all';
    $('search').value = presetQ;
    apply();
  }
  const poolParam = params.get('pool');
  const typeParam = params.get('type');
  if (poolParam) {
    state.filters.tab = poolParam;
    apply();
  } else if (typeParam) {
    state.filters.tab = TYPE_TABS[typeParam] || 'all';
    apply();
  }
  const changeParam = params.get('change');
  if (changeParam) {
    state.filters.change = changeParam;
    state.filters.tab = 'all';
    renderChangeChips();
    apply();
  }
  const cardId = Number(new URLSearchParams(location.search).get('card'));
  const cmpParam = new URLSearchParams(location.search).get('compare');
  if (cmpParam) {
    state.compare = cmpParam.split(',').map(Number).filter(Boolean)
      .map((id) => state.cards.find((c) => c.id === id)).filter(Boolean).slice(0, MAX_COMPARE);
  }
  if (cardId) {
    const target = state.cards.find((c) => c.id === cardId);
    if (target) openCard(target);
  } else if (state.compare.length) {
    $('drawer').hidden = false;
    renderCompare();
  }
}

function renderVersionSelect() {
  const sel = $('versionSelect');
  sel.innerHTML = '';
  for (const s of state.snapshots) {
    const opt = document.createElement('option');
    opt.value = String(s.version);
    const patch = s.patch ? ' · ' + s.patch : '';
    opt.textContent = 'v' + s.version + ' · ' + (s.season || '未标注赛季') + patch + ' · ' + s.cardCount + ' 张';
    sel.appendChild(opt);
  }
  sel.onchange = () => loadVersion(Number(sel.value));
}

async function loadVersion(version) {
  state.version = version;
  if (!isLatestSnapshot()) {
    // 归档快照：隐藏 37.2 专属的时空扭曲/伙伴页签与补丁改动筛选
    state.filters.changes = [];
    if (currentTab().pool) state.filters.tab = 'minion';
  }
  state.selected = null;
  state.compare = [];
  state.picking = false;
  document.body.classList.remove('picking');
  if ($('pickbar')) $('pickbar').hidden = true;
  $('drawer').hidden = true;
  if ($('compareModal')) $('compareModal').hidden = true;
  state.cards = await fetch('/api/cards/' + version).then((r) => r.json());
  state.oldArt = new Set((state.cards || []).filter((c) => c.artOld).map((c) => String(c.id)));
  state.oldGold = new Set((state.cards || []).filter((c) => c.artOldGold).map((c) => String(c.id)));
  const meta = state.snapshots.find((s) => s.version === version);
  if (meta) {
    $('snapshotMeta').textContent = meta.cardCount + ' 张 · ' + meta.imageCount + ' 张卡图 · ' + new Date(meta.fetchedAt).toLocaleString('zh-CN');
  }
  buildPoolTabs();
  buildFilterRows();
  const older = state.snapshots
    .filter((s) => new Date(s.fetchedAt) < new Date(meta ? meta.fetchedAt : Date.now()))
    .sort((a, b) => new Date(b.fetchedAt) - new Date(a.fetchedAt));
  await reloadBase(older.length ? older[0].version : null);
}

async function reloadBase(baseVersion) {
  state.base = null;
  state.baseMap = new Map();
  if (baseVersion) {
    state.base = await fetch('/api/cards/' + baseVersion).then((r) => r.json());
    state.baseMap = new Map(state.base.map((c) => [c.id, c]));
  }
  renderChangeChips();
  apply();
}

function changeOf(card) {
  if (!state.base) return null;
  const before = state.baseMap.get(card.id);
  if (!before) return { kind: 'new', before: null };
  const stats = norm(before.attack) !== norm(card.attack) || norm(before.health) !== norm(card.health) || norm(before.tier) !== norm(card.tier);
  const textKind = classifyTextDiff(before.text, card.text);
  if (stats) return { kind: 'stats', before, statsToo: textKind !== 'same' };
  if (textKind === 'same') return null;
  return { kind: textKind, before };
}

function removedCards() {
  if (!state.base) return [];
  const currentIds = new Set(state.cards.map((c) => c.id));
  return state.base.filter((c) => !currentIds.has(c.id));
}

// 「改动」：优先用 37.2 补丁差异表；饰品没有逐条差异表，用 37.0 基线对比（与卡面角标一致）
function isDiffCard(card) {
  if (!card) return false;
  if (changedEntry(card)) return true;
  if (card.type === '饰品') {
    const ch = changeOf(card);
    return Boolean(ch && ch.kind !== 'new');
  }
  return false;
}

function buildChangeChips() {
  const box = $('changeChips');
  if (!box) return;
  box.innerHTML = '';
  if (!isLatestSnapshot()) {
    // 归档快照没有「37.2 补丁改动」的概念，改动行由 buildFilterRows 隐藏
    $('rowChange').hidden = true;
    return;
  }
  const tab = currentTab();
  const pool = tab.pool ? poolList(tab.pool) : null;
  const scope = pool || state.cards.filter((c) => (tab.type ? c.type === tab.type : true));
  const sub = scope.filter(matchesBase);
  const tagCount = { new: 0, returning: 0, diff: 0 };
  for (const c of sub) {
    const tags = tagsOf(c);
    if (tags.has('new')) tagCount.new += 1;
    if (tags.has('returning')) tagCount.returning += 1;
    if (isDiffCard(c)) tagCount.diff += 1;
  }
  const removedCount = tab.pool
    ? poolList(tab.pool).filter((c) => c._change === 'removed').length
    : removedOfTab().filter(matchesBase).length;
  const sel = state.filters.changes || [];
  const mk = (key, label, n) => {
    const b = document.createElement('button');
    b.className = 'pill' + ((key === '' ? sel.length === 0 : sel.includes(key)) ? ' on' : '');
    b.textContent = label + (key ? ' ' + n : '');
    b.onclick = () => {
      if (!key) { state.filters.changes = []; }
      else if (key === 'removed') { state.filters.changes = sel.includes('removed') ? [] : ['removed']; }
      else {
        const next = new Set((state.filters.changes || []).filter((k) => k !== 'removed'));
        if (next.has(key)) next.delete(key); else next.add(key);
        state.filters.changes = [...next];
      }
      buildChangeChips();
      apply();
    };
    box.appendChild(b);
  };
  mk('', '全部', sub.length);
  mk('new', '新增', tagCount.new);
  mk('returning', '回归', tagCount.returning);
  mk('removed', '移除', removedCount);
  mk('diff', '改动（数值/描述）', tagCount.diff);
  if (tab.key === 'hero') {
    for (const [label, focus] of [
      ['英雄更新 →', '英雄更新'],
      ['神明改动 →', '神明'],
      ['错误修复 →', 'fix'],
      ['功能更新 →', '功能更新'],
    ]) {
      const b = document.createElement('button');
      b.className = 'pill jump';
      b.textContent = label;
      b.title = '跳转到补丁说明对应位置';
      b.onclick = () => { location.href = '/patch?version=' + state.version + '&focus=' + encodeURIComponent(focus); };
      box.appendChild(b);
    }
  }
}

function removedOfTab() {
  const tt = tabType();
  // 时空扭曲是独立卡池，它的被移除卡只在「时空扭曲」页签的「移除」里出现，
  // 不再混进随从 / 酒馆法术等标准页签的移除清单。
  const all = patchRemovedList().filter((c) => !/时空扭曲/.test(c.removedSection || ''));
  return tt ? all.filter((c) => c.type === tt) : all;
}


function renderChangeChips() {
  buildChangeChips();
}

const TYPE_EMBLEM = { 随从: '随', 酒馆法术: '酒', 法术: '法', 英雄: '英', 饰品: '饰', 畸变: '畸', 奖励: '奖' };
const TYPE_LABEL = { 畸变: '畸变（模式）' };
const typeLabel = (t) => TYPE_LABEL[t] || t;
const RACE_LABEL = { 畸变怪: '畸变怪（种族）' };
const raceLabel = (r) => RACE_LABEL[r] || r;
const RACE_EMBLEM = { 11: '亡', 15: '魔', 23: '海', 17: '机', 24: '龙', 92: '娜', 20: '兽', 43: '猪', 14: '鱼', 18: '元', 0: '中', 126: '畸', 26: '全' };
// 双种族：优先用 minionTypeIds 数组，旧数据回退到单一 id
function raceIdsOf(card) {
  if (!card) return [0];
  // 饰品本身没有种族字段，用 hsjson 的「关联种族」补上（放 sidecar，不改 v1 数据）
  if (card.type === '饰品') {
    const ex = (state.trinketExtras || {})[String(card.id)];
    if (ex && Array.isArray(ex.races) && ex.races.length) return ex.races.map(Number);
  }
  const arr = Array.isArray(card.minionTypeIds) ? card.minionTypeIds : [];
  if (arr.length) return arr.map(Number).filter((x) => !Number.isNaN(x));
  return [Number(card.minionTypeId) || 0];
}
function raceNamesOf(card) {
  return raceIdsOf(card).map((id) => raceName(id));
}

function renderIcoSelect(btn, menu, items, current, onPick) {
  const cur = items.find((i) => i.value === current) || items[0];
  btn.innerHTML = '<span class="emblem">' + (cur.emblem || '·') + '</span>' + cur.label;
  menu.innerHTML = '';
  for (const item of items) {
    const row = document.createElement('div');
    row.className = 'ico-item' + (item.value === current ? ' on' : '');
    row.innerHTML = '<span class="emblem">' + (item.emblem || '·') + '</span>' + item.label
      + (item.count != null ? '<em>' + item.count + '</em>' : '');
    row.onclick = () => { onPick(item.value); menu.hidden = true; };
    menu.appendChild(row);
  }
  btn.onclick = (e) => {
    e.stopPropagation();
    const wasOpen = !menu.hidden;
    closeAllIcoMenus();
    if (wasOpen) return;
    const rect = btn.getBoundingClientRect();
    document.body.appendChild(menu);
    menu.style.position = 'fixed';
    menu.style.left = Math.round(rect.left) + 'px';
    menu.style.top = Math.round(rect.bottom + 6) + 'px';
    menu.style.minWidth = Math.max(200, Math.round(rect.width)) + 'px';
    menu.hidden = false;
  };
}

function closeAllIcoMenus() {
  for (const m of document.querySelectorAll('.ico-menu')) m.hidden = true;
}

function watchModalScrollLock() {
  const ids = ['helpModal', 'importModal', 'updateModal', 'aboutModal', 'compareModal', 'lightbox'];
  const sync = () => {
    const anyOpen = ids.some((id) => {
      const el = $(id);
      return el && !el.hidden;
    });
    document.body.classList.toggle('modal-open', anyOpen);
  };
  for (const id of ids) {
    const el = $(id);
    if (el) new MutationObserver(sync).observe(el, { attributes: true, attributeFilter: ['hidden'] });
  }
  sync();
}

function tierList() {
  return Array.isArray(state.filters.tiers) ? state.filters.tiers : [];
}

function buildTierChips() {
  const box = $('tierChips');
  if (!box) return;
  box.innerHTML = '';
  const active = new Set(tierList().map(String));
  for (const t of TIERS) {
    const b = document.createElement('button');
    b.className = 'star-btn' + (active.has(String(t)) ? ' on' : '');
    const img = document.createElement('img');
    img.src = '/assets/tiers/' + t + '.png';
    img.alt = t + ' 星';
    img.draggable = false;
    b.appendChild(img);
    b.title = t + ' 星（可多选，再点取消）';
    b.onclick = () => {
      const s = String(t);
      if (active.has(s)) active.delete(s); else active.add(s);
      state.filters.tiers = [...active].map(Number);
      buildTierChips();
      apply();
    };
    box.appendChild(b);
  }
  const all = document.createElement('button');
  all.className = 'pill all' + (active.size === TIERS.length ? ' on' : '');
  all.textContent = '全选';
  all.title = active.size === TIERS.length ? '再点一次清除星级' : '选中 1–7 星';
  all.onclick = () => {
    state.filters.tiers = active.size === TIERS.length ? [] : TIERS.slice();
    buildTierChips();
    apply();
  };
  box.appendChild(all);
}

function buildRaceChips() {
  const box = $('raceChips');
  if (!box) return;
  box.innerHTML = '';
  const tab = currentTab();
  const source = tab.pool
    ? poolList(tab.pool).filter((c) => c._change !== 'removed')
    : state.cards.filter((c) => (tab.type ? c.type === tab.type : true));
  const counts = {};
  for (const c of source) {
    // 双种族：一只随从同时计入两个种族
    for (const id of new Set(raceIdsOf(c).map(String))) counts[id] = (counts[id] || 0) + 1;
  }
  const active = new Set((state.filters.races || []).map(String));
  // 保留全部种族（含「中立」与 0 张的种族），数量为 0 也照常显示
  const types = (state.dicts?.minionTypes || []).filter((m) => m.id !== -1);
  types.sort((a, b) => (counts[String(b.id)] || 0) - (counts[String(a.id)] || 0));
  for (const m of types) {
    const n = counts[String(m.id)] || 0;
    const b = document.createElement('button');
    b.className = 'pill' + (active.has(String(m.id)) ? ' on' : '');
    b.dataset.race = String(m.id);
    b.textContent = m.name;
    b.title = m.name + ' ' + n + ' 张（可多选，再点一次取消）';
    b.onclick = () => {
      const s = String(m.id);
      const set = new Set((state.filters.races || []).map(String));
      if (set.has(s)) set.delete(s); else set.add(s);
      state.filters.races = [...set].map(Number);
      buildRaceChips();
      apply();
    };
    box.appendChild(b);
  }
  const all = document.createElement('button');
  all.className = 'pill all' + (active.size === 0 ? ' on' : '');
  all.textContent = '全选';
  all.title = '清除种族筛选，显示全部';
  all.onclick = () => {
    state.filters.races = [];
    buildRaceChips();
    apply();
  };
  box.appendChild(all);
}

function buildKeywordChips() {
  const box = $('keywordChips');
  if (!box) return;
  box.innerHTML = '';
  const tab = currentTab();
  const source = tab.pool
    ? poolList(tab.pool).filter((c) => c._change !== 'removed')
    : state.cards.filter((c) => (tab.type ? c.type === tab.type : true));
  const counts = {};
  for (const c of source) {
    for (const id of new Set((c.keywordIds || []).map(String))) {
      if (id === '0') continue;
      counts[id] = (counts[id] || 0) + 1;
    }
  }
  const list = (state.dicts?.filter?.keyword_list || []).filter((k) => counts[String(k.id)]);
  list.sort((a, b) => (counts[String(b.id)] || 0) - (counts[String(a.id)] || 0));
  const active = new Set((state.filters.keywords || []).map(String));
  if (!list.length) {
    const none = document.createElement('span');
    none.className = 'f-empty';
    none.textContent = '这个分类没有可筛的关键词';
    box.appendChild(none);
    return;
  }
  const TOP_KEYWORDS = 12;
  const expanded = Boolean(state.kwExpanded);
  let visible = list;
  if (!expanded && list.length > TOP_KEYWORDS) {
    visible = list.slice(0, TOP_KEYWORDS);
    // 已选中的关键词即使排在后排也保持可见
    for (const id of active) {
      if (visible.some((k) => String(k.id) === id)) continue;
      const hit = list.find((k) => String(k.id) === id);
      if (hit) visible = [hit, ...visible.slice(0, TOP_KEYWORDS - 1)];
    }
  }
  for (const k of visible) {
    const b = document.createElement('button');
    b.className = 'pill' + (active.has(String(k.id)) ? ' on' : '');
    b.textContent = (k.name || '').replace(/\s+/g, ' ').trim();
    b.title = b.textContent + ' ' + counts[String(k.id)] + ' 张（可多选）';
    b.onclick = () => {
      const s = new Set((state.filters.keywords || []).map(String));
      const id = String(k.id);
      if (s.has(id)) s.delete(id); else s.add(id);
      state.filters.keywords = [...s].map(Number);
      buildKeywordChips();
      apply();
    };
    box.appendChild(b);
  }
  if (list.length > TOP_KEYWORDS) {
    const more = document.createElement('button');
    more.className = 'pill more' + (expanded ? ' on' : '');
    more.textContent = expanded ? '收起' : '更多 ' + (list.length - TOP_KEYWORDS) + ' …';
    more.title = expanded ? '收起关键词' : '展开全部关键词';
    more.onclick = () => {
      state.kwExpanded = !state.kwExpanded;
      buildKeywordChips();
    };
    box.appendChild(more);
  }
  const all = document.createElement('button');
  all.className = 'pill all' + (active.size === 0 ? ' on' : '');
  all.textContent = '全部';
  all.onclick = () => { state.filters.keywords = []; buildKeywordChips(); apply(); };
  box.appendChild(all);
}

function matchesBase(c) {
  const f = state.filters;
  const tt = tabType();
  if (tt && c.type !== tt) return false;
  if (f.tiers && f.tiers.length && !f.tiers.map(String).includes(String(c.tier))) return false;
  if (f.races && f.races.length) {
    const mine = raceIdsOf(c).map(String);
    if (!f.races.map(String).some((r) => mine.includes(r))) return false;
  }
  if (f.keywords?.length) {
    const mine = (c.keywordIds || []).map(String);
    if (!f.keywords.map(String).some((k) => mine.includes(k))) return false;
  }
  const modes = f.modes || [];
  if (modes.length === 1) {
    if (modes.includes('solos') && c.duosOnly) return false;
    if (modes.includes('duos') && c.solosOnly) return false;
  }
  if (f.q) {
    // 多关键词：空格分隔，全部命中（卡名 + 描述）
    const parts = String(f.q).toLowerCase().split(/\s+/).filter(Boolean);
    if (parts.length) {
      const hay = ((c.name || '') + ' ' + (c.text || '')).toLowerCase();
      if (!parts.every((p) => hay.includes(p))) return false;
    }
  }
  if (f.notesOnly && !state.notes[String(c.id)]) return false;
  return true;
}

function changePass(c) {
  const f = state.filters;
  const sel = f.changes || [];
  if (!sel.length || sel.includes('removed')) return true;
  const tags = tagsOf(c);
  const ch = changeOf(c);
  if (sel.includes('new') && tags.has('new')) return true;
  if (sel.includes('returning') && tags.has('returning')) return true;
  if (sel.includes('diff') && isDiffCard(c)) return true;
  return false;
}

function matches(c) {
  return matchesBase(c) && changePass(c);
}

function baseFiltered() {
  return state.cards.filter(matchesBase);
}

function removedFiltered() {
  return removedCards().filter(matchesBase);
}

function poolSets() {
  if (!state.poolCache) {
    const timewarp = new Set();
    const sections = (state.patch && state.patch.sections) || [];
    for (const section of sections) {
      if (!/时空扭曲/.test(section.title)) continue;
      for (const name of section.names || []) timewarp.add(name);
    }
    const heroNames = new Set((state.patch && state.patch.overview ? [] : []).concat([]));
    state.poolCache = { timewarp, heroNames };
  }
  return state.poolCache;
}

function poolList(kind) {
  const pool = state.poolCards || {};
  return (pool[kind] || []).map((item) => ({
    id: item.dbfId,
    name: item.name,
    type: item.type === 'MINION' ? '随从' : (item.type === 'BATTLEGROUND_SPELL' ? '酒馆法术' : (item.type === 'BATTLEGROUND_TRINKET' ? '饰品' : '法术')),
    tier: item.tier || 0,
    attack: item.attack,
    health: item.health,
    text: item.text || '',
    image: item.dbfId ? 'cached' : '',
    imageGold: '',
    keywordIds: [],
    childIds: [],
    _pool: kind,
    _owner: item.owner || '',
    _placeholder: Boolean(item.placeholder),
    _size: item.size || '',
    _rawType: item.type || '',
    _change: item.changeType || '',
    _before: item.before || '',
    minionTypeId: item.minionTypeId || 0,
    minionTypeIds: item.minionTypeIds || (item.minionTypeId ? [item.minionTypeId] : [0]),
  }));
}

const TAB_DEFS = [
  { key: 'hero', label: '英雄', type: '英雄', rows: ['change'] },
  { key: 'minion', label: '随从', type: '随从', rows: ['change', 'tier', 'race', 'keyword'] },
  { key: 'tavernspell', label: '酒馆法术', type: '酒馆法术', rows: ['change', 'tier', 'keyword'] },
  { key: 'timewarp', label: '时空扭曲', pool: 'timewarp', rows: ['change', 'size', 'kind', 'race'] },
  { key: 'trinket', label: '饰品', type: '饰品', rows: ['change', 'race', 'keyword'] },
  { key: 'buddy', label: '伙伴', pool: 'buddy', rows: ['change', 'tier', 'race'] },
  { key: 'reward', label: '奖励', type: '奖励', rows: ['change'] },
  { key: 'anomaly', label: '畸变', type: '畸变', rows: ['change'] },
];
const TYPE_TABS = { 随从: 'minion', 酒馆法术: 'tavernspell', 饰品: 'trinket', 畸变: 'anomaly', 奖励: 'reward', 英雄: 'hero', 法术: 'tavernspell' };

// 全局搜索（?q=）用「全部」伪标签：不按类型过滤
const ALL_TAB = { key: 'all', label: '全部', rows: ['change', 'tier', 'race', 'keyword'] };

// 只有最新快照（37.2）才有补丁页/时空扭曲/伙伴这些 37.2 专属数据；归档快照只展示自身卡池
function isLatestSnapshot() {
  if (!state.snapshots || !state.snapshots.length) return true;
  const byTime = [...state.snapshots].sort((a, b) => new Date(b.fetchedAt || 0) - new Date(a.fetchedAt || 0));
  return state.version === byTime[0].version;
}

function currentTab() {
  const def = TAB_DEFS.find((t) => t.key === state.filters.tab);
  if (def) return def;
  if (state.filters.tab === 'all') return ALL_TAB;
  return TAB_DEFS[0];
}

function tabType() {
  return currentTab().type || '';
}

function buildPoolTabs() {
  const box = $('poolTabs');
  if (!box) return;
  // 分页数量跟随「单打 / 双打」模式：默认单打时不把仅双打卡算进去，避免和「显示 N」对不上
  const modeOk = (c) => {
    const m = state.filters.modes || [];
    if (m.length !== 1) return true;
    if (m[0] === 'solos' && c.duosOnly) return false;
    if (m[0] === 'duos' && c.solosOnly) return false;
    return true;
  };
  const counts = {};
  for (const c of state.cards) if (modeOk(c)) counts[c.type] = (counts[c.type] || 0) + 1;
  const poolCount = (k) => {
    const arr = state.poolCards?.[k] || [];
    return k === 'timewarp' ? arr.filter((r) => (r.changeType || '') !== 'removed').length : arr.length;
  };
  box.innerHTML = '';
  let changedCount = 0;
  for (const c of state.cards) if (modeOk(c) && tagsOf(c).size) changedCount += 1;
  changedCount += (state.patch && state.patch.removedCount) || 0;
  for (const def of TAB_DEFS) {
    if (def.pool && !isLatestSnapshot()) continue;
    const n = def.key === 'changes' ? changedCount : (def.pool ? poolCount(def.pool) : (counts[def.type] || 0));
    const b = document.createElement('button');
    b.className = 'tab-btn' + (state.filters.tab === def.key ? ' on' : '');
    b.textContent = def.label + ' ' + n;
    b.onclick = () => {
      state.filters.tab = def.key;
      state.filters.changes = [];
      state.filters.tiers = [];
      state.filters.sizes = [];
      state.filters.kinds = [];
      state.filters.races = [];
      state.filters.keywords = [];
      state.kwExpanded = false;
      buildPoolTabs();
      buildFilterRows();
      apply();
    };
    box.appendChild(b);
  }
}

function buildFilterRows() {
  const rows = new Set(currentTab().rows);
  const latest = isLatestSnapshot();
  for (const id of ['rowTier', 'rowSize', 'rowKind', 'rowRace', 'rowChange', 'rowKeyword']) {
    const el = $(id);
    if (el) el.hidden = !rows.has(id.slice(3).toLowerCase()) || (id === 'rowChange' && !latest);
  }
  if (rows.has('tier')) buildTierChips();
  if (rows.has('race')) buildRaceChips();
  if (rows.has('size')) buildSizeChips();
  if (rows.has('kind')) buildKindChips();
  if (rows.has('change') && latest) buildChangeChips();
  buildKeywordChips();
}

function buildSizeChips() {
  const box = $('sizeChips');
  if (!box) return;
  box.innerHTML = '';
  const opts = [['small', '小型'], ['large', '大型']];
  const active = new Set(state.filters.sizes || []);
  for (const [v, label] of opts) {
    const b = document.createElement('button');
    b.className = 'pill' + (active.has(v) ? ' on' : '');
    b.textContent = label;
    b.onclick = () => {
      const s = new Set(state.filters.sizes || []);
      if (s.has(v)) s.delete(v); else s.add(v);
      state.filters.sizes = [...s];
      buildSizeChips();
      apply();
    };
    box.appendChild(b);
  }
}

function buildKindChips() {
  const box = $('kindChips');
  if (!box) return;
  box.innerHTML = '';
  const opts = [['MINION', '随从'], ['BATTLEGROUND_SPELL', '法术']];
  const active = new Set(state.filters.kinds || []);
  for (const [v, label] of opts) {
    const b = document.createElement('button');
    b.className = 'pill' + (active.has(v) ? ' on' : '');
    b.textContent = label;
    b.onclick = () => {
      const s = new Set(state.filters.kinds || []);
      if (s.has(v)) s.delete(v); else s.add(v);
      state.filters.kinds = [...s];
      buildKindChips();
      apply();
    };
    box.appendChild(b);
  }
}

function overrideOf(card) {
  const o = state.overrides[String(card.id)];
  if (!o) return null;
  if (!o.status || o.status === '保留') return null;
  return o;
}

function changedEntry(card) {
  if (!card || !state.changedCards || !state.changedCards.size) return null;
  // 只对最新版本（37.2 预览）展示这批改动
  const newest = [...state.snapshots].sort((a, b) => new Date(b.fetchedAt) - new Date(a.fetchedAt))[0];
  if (!newest || Number(state.version) !== Number(newest.version)) return null;
  return state.changedCardsById.get(String(card.id)) || state.changedCards.get(card.name) || null;
}

function tagsOf(card) {
  const tags = new Set();
  if (!isLatestSnapshot()) return tags;
  if (card.type === '饰品') {
    const ex = (state.trinketExtras || {})[String(card.id)];
    if (ex && ex.status === '回归') tags.add('returning');
  }
  const o = overrideOf(card);
  if (o) {
    const status = o.status || '';
    // 新增与回归互斥：公告里同时写"新增/回归"时按新增处理（这些是新卡）
    const isNew = o.isNew === true || status.includes('新增');
    const returning = !isNew && (o.isReturning === true || status.includes('回归'));
    if (isNew) tags.add('new');
    if (returning) tags.add('returning');
    if (o.isChanged === true || status.includes('改动')) tags.add('changed');
    const sections = (o.sections || []).join(' ');
    if (/时空扭曲|饰品|系统/.test(sections)) tags.add('system');
    if (card.type === '英雄') tags.add('hero');
  }
  return tags;
}

const REMOVED_SECTION_ORDER = ['被移除的随从', '被移除的法术', '酒馆法术移除', '被移除的大型时空扭曲卡牌', '被移除的小型时空扭曲卡牌', '从大型时空扭曲中移除', '从小型时空扭曲中移除', '被移除的大型饰品', '被移除的小型饰品'];

function patchRemovedList() {
  const list = (state.patch && state.patch.removed) || [];
  const ordered = [...list].sort((a, b) => {
    const ia = REMOVED_SECTION_ORDER.indexOf(a.section);
    const ib = REMOVED_SECTION_ORDER.indexOf(b.section);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  return ordered.map((item, index) => ({
    id: item.dbfId || ('rem-' + index),
    name: item.name,
    type: item.kind === 'MINION' ? '随从'
      : (item.kind === 'BATTLEGROUND_SPELL' ? '酒馆法术'
        : (item.kind === 'BATTLEGROUND_TRINKET' ? '饰品' : (item.kind || '已移除'))),
    tier: item.tier || 0,
    attack: item.attack,
    health: item.health,
    text: item.text || '',
    image: item.dbfId ? 'cached' : '',
    imageGold: '',
    hsId: item.hsId || '',
    keywordIds: [],
    minionTypeId: Number(item.minionTypeId) || 0,
    minionTypeIds: item.minionTypeIds || (item.minionTypeId ? [Number(item.minionTypeId)] : [0]),
    childIds: [],
    _removed: true,
    removedSection: item.section,
  }));
}

function changeCounts() {
  if (!state.base) return null;
  const out = { new: 0, stats: 0, text: 0, numbers: 0, removed: removedFiltered().length };
  for (const card of baseFiltered()) {
    const ch = changeOf(card);
    if (!ch) continue;
    if (ch.kind === 'new') out.new++;
    else if (ch.kind === 'stats' || ch.statsToo) out.stats++;
    else if (ch.kind === 'text') out.text++;
    else if (ch.kind === 'numbers') out.numbers++;
  }
  return out;
}

function apply() {
  const f = state.filters;
  let list = state.cards.filter(matches);
  if (f.tab === 'timewarp' || f.tab === 'buddy') {
    list = poolList(f.tab).filter((c) => {
      const qp = String(f.q || '').toLowerCase().split(/\s+/).filter(Boolean);
      if (qp.length) {
        const hay = ((c.name || '') + ' ' + (c.text || '')).toLowerCase();
        if (!qp.every((x) => hay.includes(x))) return false;
      }
      if (f.sizes?.length && !f.sizes.includes(c._size)) return false;
      if (f.kinds?.length && !f.kinds.includes(c._rawType)) return false;
      if (f.tiers?.length && !f.tiers.map(String).includes(String(c.tier))) return false;
      if (f.races?.length) {
        const mine = raceIdsOf(c).map(String);
        if (!f.races.map(String).some((r) => mine.includes(r))) return false;
      }
      const sel = f.changes || [];
      if (f.notesOnly && !state.notes[String(c.id)]) return false;
      if (sel.length) {
        if (sel.includes('removed')) return c._change === 'removed';
        const t = tagsOf(c);
        if (sel.includes('new') && t.has('new')) return true;
        if (sel.includes('returning') && t.has('returning')) return true;
        if (sel.includes('diff') && isDiffCard(c)) return true;
        return false;
      }
      // 默认只显示当前池；已移除的卡通过「移除」筛选查看
      return c._change !== 'removed';
    });
  } else if ((f.changes || []).includes('removed')) {
    // 移除清单同样吃星级 / 种族 / 关键词 / 搜索等筛选
    list = removedOfTab().filter(matchesBase);
  } else if (f.change === 'removed-legacy') {
    list = removedCards().filter((c) => {
      if (f.type && c.type !== f.type) return false;
      const qp = String(f.q || '').toLowerCase().split(/\s+/).filter(Boolean);
      if (qp.length) {
        const hay = ((c.name || '') + ' ' + (c.text || '')).toLowerCase();
        if (!qp.every((x) => hay.includes(x))) return false;
      }
      return true;
    });
  }
  const sorters = {
    tier: (a, b) => norm(a.tier) - norm(b.tier) || a.name.localeCompare(b.name, 'zh'),
    tierDesc: (a, b) => norm(b.tier) - norm(a.tier) || a.name.localeCompare(b.name, 'zh'),
    attack: (a, b) => norm(b.attack) - norm(a.attack),
    health: (a, b) => norm(b.health) - norm(a.health),
    name: (a, b) => a.name.localeCompare(b.name, 'zh'),
  };
  const byPlaceholder = (a, b) => Number(Boolean(a._placeholder)) - Number(Boolean(b._placeholder));
  state.view = f.change === 'removed'
    ? list
    : list.sort((a, b) => byPlaceholder(a, b) || (sorters[f.sort] || sorters.tier)(a, b));
  renderChangeChips();
  const cur = currentTab();
  const poolAll = cur.pool ? poolList(cur.pool) : [];
  const denom = cur.pool
    ? (poolAll.filter((c) => c._change !== 'removed').length + ((f.changes || []).includes('removed') ? poolAll.filter((c) => c._change === 'removed').length : 0))
    : state.cards.length;
  $('count').textContent = '显示 ' + state.view.length + ' / ' + denom;
  $('empty').hidden = state.view.length > 0;
  renderGrid();
}

function flagFor(card) {
  if (card._removed) return { text: '移除', cls: 'down' };
  if (card._pool === 'buddy') return { text: '伙伴', cls: 'new' };
  if (card._pool === 'timewarp') return { text: '时空扭曲', cls: 'text' };
  if (!isLatestSnapshot()) return null;
  if (card.type === '饰品') {
    const ex = (state.trinketExtras || {})[String(card.id)];
    if (ex && ex.status === '回归') return { text: '回归', cls: 'new' };
  }
  const ov = overrideOf(card);
  if (ov) {
    if (ov.status.includes('新增')) return { text: '新增', cls: 'new' };
    if (ov.status.includes('回归')) return { text: '回归', cls: 'new' };
    if (ov.status.includes('改动')) return { text: '改动', cls: 'text' };
  }
  const ch = changeOf(card);
  if (!ch) return null;
  if (ch.kind === 'new') return { text: '新增', cls: 'new' };
  if (ch.kind === 'stats') {
    const delta = (norm(card.attack) + norm(card.health)) - (norm(ch.before.attack) + norm(ch.before.health));
    return delta >= 0 ? { text: '↑ 属性', cls: 'up' } : { text: '↓ 属性', cls: 'down' };
  }
  if (ch.kind === 'numbers') return { text: '数值更改', cls: 'text' };
  if (ch.kind === 'noise') return null;
  return { text: '描述更改', cls: 'text' };
}

function renderGrid() {
  const grid = $('grid');
  grid.innerHTML = '';
  const frag = document.createDocumentFragment();
  for (const c of state.view) {
    const tile = document.createElement('div');
    tile.className = 'tile';
    tile.dataset.id = String(c.id);
    tile.onclick = () => openCard(c);
    if (c.image) {
      const img = document.createElement('img');
      img.loading = 'lazy';
      img.src = imgUrl(c.id, false);
      withFallback(img, c.id, false);
      img.alt = c.name;
      tile.appendChild(img);
    } else {
      const ph = document.createElement('div');
      ph.className = 'noimg';
      ph.textContent = c.name;
      tile.appendChild(ph);
    }
    if (c.tier > 0) {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = c.tier + '★';
      tile.appendChild(badge);
    }
    const flag = flagFor(c);
    const typeBadge = document.createElement('span');
    typeBadge.className = 'badge type';
    typeBadge.textContent = flag ? flag.text : c.type;
    if (flag) typeBadge.className = 'flag ' + flag.cls;
    tile.appendChild(typeBadge);
    const note = state.notes[String(c.id)];
    const cap = document.createElement('div');
    cap.className = 'caption';
    cap.textContent = c._removed
      ? c.name + ' · ' + (c.removedSection || '').replace('的随从', '').replace('被移除的', '')
      : (note && (note.rating || note.text) ? (note.rating || '✎') + ' · ' + c.name : c.name);
    if (note && (note.rating || note.text)) cap.style.color = 'var(--accent)';
    tile.appendChild(cap);
    frag.appendChild(tile);
  }
  grid.appendChild(frag);
  markAddedTiles();
}

function openCard(c) {
  if (state.picking) {
    addCompare(c);
    return;
  }
  state.selected = c;
  state.gold = false;
  $('drawer').hidden = false;
  renderDetail();
  renderCompare();
}

// 按 dbfId 打开卡（伙伴等不在当前快照里的卡从伙伴池找）
function openCardById(id) {
  const hit = state.cards.find((x) => Number(x.id) === Number(id)) ||
    poolList('buddy').find((x) => Number(x.id) === Number(id)) ||
    poolList('timewarp').find((x) => Number(x.id) === Number(id));
  if (hit) openCard(hit);
}

function inCompare(id) {
  return state.compare.some((c) => c.id === id);
}

function addCompare(c) {
  if (inCompare(c.id)) return;
  if (state.compare.length >= MAX_COMPARE) {
    $('pickbarText').textContent = '最多 ' + MAX_COMPARE + ' 张对比卡，先移除一张再加';
    return;
  }
  state.compare.push(c);
  renderCompare();
  markAddedTiles();
  if (state.picking) {
    $('pickbarText').textContent = '选卡模式：已加入 ' + state.compare.length + ' / ' + MAX_COMPARE + ' 张（再点卡面继续加，Esc 完成）';
  }

}

function removeCompare(id) {
  state.compare = state.compare.filter((c) => c.id !== id);
  renderCompare();
  markAddedTiles();
  if (state.picking) {
    $('pickbarText').textContent = '选卡模式：已加入 ' + state.compare.length + ' / ' + MAX_COMPARE + ' 张（Esc 完成）';
  }
}

function clearCompare() {
  state.compare = [];
  state.selected = null;
  closeCompare();
  renderCompare();
  markAddedTiles();
  $('drawer').hidden = true;
}

function markAddedTiles() {
  for (const tile of document.querySelectorAll('.tile')) {
    tile.classList.toggle('added', inCompare(Number(tile.dataset.id)));
  }
}

function renderCompare() {
  const list = state.compare;
  const btn = $('compareBtn');
  if (btn) {
    btn.hidden = list.length === 0;
    btn.textContent = '对比 ' + list.length;
  }
  const modal = $('compareModal');
  if (!modal) return;
  $('cmpTitle').textContent = list.length + ' / ' + MAX_COMPARE;
  if (!list.length) { modal.hidden = true; return; }

  if (!state.compareSel || !list.some((c) => c.id === state.compareSel.id)) {
    state.compareSel = list[0];
  }
  const sel = state.compareSel;

  const strip = $('cmpStrip');
  strip.innerHTML = '';
  list.forEach((b, i) => {
    const chip = document.createElement('div');
    chip.className = 'cmp-chip' + (sel && sel.id === b.id ? ' main' : '');
    chip.draggable = true;
    chip.dataset.index = String(i);

    const img = document.createElement('img');
    img.src = imgUrl(b.id, false);
    withFallback(img, b.id, false);
    img.alt = b.name;
    chip.appendChild(img);

    const n = document.createElement('div');
    n.className = 'n';
    n.textContent = (i + 1) + '. ' + b.name;
    chip.appendChild(n);

    const x = document.createElement('button');
    x.className = 'x';
    x.textContent = '✕';
    x.title = '移除';
    x.onclick = (e) => { e.stopPropagation(); removeCompare(b.id); };
    chip.appendChild(x);

    chip.onclick = () => {
      state.compareSel = b;
      renderCompare();
    };
    chip.ondragstart = (e) => {
      chip.classList.add('dragging');
      e.dataTransfer.setData('text/plain', String(i));
      e.dataTransfer.effectAllowed = 'move';
    };
    chip.ondragend = () => chip.classList.remove('dragging');
    chip.ondragover = (e) => e.preventDefault();
    chip.ondrop = (e) => {
      e.preventDefault();
      const from = Number(e.dataTransfer.getData('text/plain'));
      const to = Number(chip.dataset.index);
      if (Number.isNaN(from) || Number.isNaN(to) || from === to) return;
      const item = state.compare.splice(from, 1)[0];
      state.compare.splice(to, 0, item);
      renderCompare();
    };
    strip.appendChild(chip);
  });

  const detail = $('cmpDetail');
  detail.innerHTML = '';
  const b = sel;
  const panel = document.createElement('div');
  panel.className = 'cmp-panel';

  const h = document.createElement('h4');
  h.textContent = b.name;
  panel.appendChild(h);

  if (b._placeholder) {
    const ph = document.createElement('div');
    ph.className = 'txt';
    ph.textContent = '仅名字对比：37.2 新内容暂无卡面与数值，只列出名字与类型。';
    panel.appendChild(ph);
    detail.appendChild(panel);
    return;
  }

  const img = document.createElement('img');
  img.src = imgUrl(b.id, false);
  withFallback(img, b.id, false);
  img.alt = b.name;
  panel.appendChild(img);

  const facts = [];
  facts.push((b.tier > 0 ? b.tier + ' 星' : b.type) + ' · ' + norm(b.attack) + '/' + norm(b.health));
  if (b.type === '随从') {
    const br = raceNamesOf(b);
    if (br.length) facts.push(br.join(' / '));
  }
  const kws = keywordNames(b.keywordIds || []).map((k) => k.name);
  if (kws.length) facts.push(kws.join('、'));
  const line = document.createElement('div');
  line.className = 'line';
  line.innerHTML = facts.map((x) => '<b>' + x + '</b>').join(' · ');
  panel.appendChild(line);

  const txt = document.createElement('div');
  txt.className = 'txt';
  txt.textContent = b.text || '（无描述）';
  panel.appendChild(txt);
  detail.appendChild(panel);
}

function openCompare() {
  if (!state.compare.length) return;
  $('compareModal').hidden = false;
  renderCompare();
}

// 关闭对比弹层：默认同时清空对比列表，避免「看不见但还在列表里」
function closeCompare(clear) {
  $('compareModal').hidden = true;
  if (clear) {
    state.compare = [];
    state.compareSel = null;
    renderCompare();
    markAddedTiles();
  }
}

function setPicking(on) {
  state.picking = Boolean(on);
  document.body.classList.toggle('picking', state.picking);
  $('pickbar').hidden = !state.picking;
  if (state.picking) {
    $('drawer').hidden = true;
    $('pickbarText').textContent = '选卡模式：点卡面加入对比（' + state.compare.length + ' / ' + MAX_COMPARE + '），也可直接用上方搜索缩小范围';
    markAddedTiles();
  } else {
    $('pickbarText').textContent = '';
    if (state.compare.length) {
      openCompare();
    } else if (state.selected) {
      $('drawer').hidden = false;
      renderDetail();
    }
  }
}

function renderDetail() {
  const c = state.selected;
  if (!c) return;
  const canGold = state.goldIds && state.goldIds.has(String(c.id));
  if (!canGold) state.gold = false;
  const goldMode = state.gold && canGold;
  const gt = $('goldToggle');
  if (gt) {
    gt.disabled = !canGold;
    gt.textContent = canGold ? (goldMode ? '查看普通 N' : '切金色 G') : '无金色';
    gt.title = canGold ? '切换金色 / 普通卡图（G）' : '这张卡没有金色卡图';
  }
  $('detailImg').onerror = null;
  withFallback($('detailImg'), c.id, goldMode);
  $('detailImg').src = imgUrl(c.id, goldMode);
  $('detailName').textContent = c.name;

  const badges = $('detailBadges');
  badges.innerHTML = '';
  const add = (txt, cls, onClick) => {
    const s = document.createElement('span');
    if (cls) s.className = cls;
    s.textContent = txt;
    if (onClick) { s.style.cursor = 'pointer'; s.onclick = onClick; s.title = '点一下只看这一类'; }
    badges.appendChild(s);
  };
  add(typeLabel(c.type));
  if (c.type === '英雄') {
    add('生命 ' + norm(c.health));
    if (!c.imageGold) add('无金色立绘');
  } else {
    if (c.tier > 0) add(c.tier + ' 星');
    add(norm(c.attack) + ' / ' + norm(c.health));
  }
  if (c.duosOnly) add('仅双打');
  if (c.solosOnly) add('仅单排');
  if (c.type === '随从') {
    for (const rid of raceIdsOf(c)) add(raceLabel(raceName(rid)), '', () => focusFilter('race', String(rid)));
  }
  for (const k of keywordNames(c.keywordIds)) add(k.name, 'kw', () => focusFilter('keyword', String(k.id)));

  $('detailText').textContent = c.text || '（无描述）';

  const meta = $('detailMeta');
  meta.innerHTML = '';
  const metaRows = c.type === '随从'
    ? [['种族', raceNamesOf(c).join(' / ') || '—'], ['卡牌 ID', String(c.id)], ['画师', c.artist || '—'], ['金色卡图', c.imageGold ? '有' : '无']]
    : [['卡牌 ID', String(c.id)], ['画师', c.artist || '—'], ['金色卡图', c.imageGold ? '有' : '无']];
  for (const row of metaRows) {
    const dt = document.createElement('dt'); dt.textContent = row[0];
    const dd = document.createElement('dd'); dd.textContent = row[1];
    meta.appendChild(dt); meta.appendChild(dd);
  }

  const related = $('detailRelated');
  related.innerHTML = '';
  const links = [];
  if (c.upgradeId) links.push(c.upgradeId);
  for (const id of c.childIds || []) links.push(id);
  for (const id of links.slice(0, 8)) {
    const target = state.cards.find((x) => x.id === id);
    if (!target) continue;
    const a = document.createElement('a');
    a.textContent = target.name;
    a.onclick = () => openCard(target);
    related.appendChild(a);
  }

  if (c._pool) {
    $('noteBlock').hidden = true;
    let block = $('heroBlock');
    if (!block) {
      block = document.createElement('div');
      block.id = 'heroBlock';
      block.className = 'note';
      $('detailMeta').after(block);
    }
    block.hidden = false;
    block.innerHTML = '';
    const h = document.createElement('h3');
    h.textContent = c._pool === 'buddy' ? '伙伴池' : '时空扭曲池';
    block.appendChild(h);
    const p = document.createElement('p');
    p.style.margin = '0';
    p.style.fontSize = '13px';
    p.textContent = c._placeholder
      ? '37.2 新内容，官方与社区暂未收录详情，先用占位图；拿到数据后会在「更新」里补上。'
      : (c._pool === 'buddy'
        ? '归属英雄：' + (c._owner || '—') + '（37.2 伙伴池）'
        : '来源：37.2 时空扭曲酒馆（小型 / 大型）');
    block.appendChild(p);
    $('detailRelated').innerHTML = '';
    return;
  }
  if (c._removed) {
    $('noteBlock').hidden = true;
    let block = $('heroBlock');
    if (!block) {
      block = document.createElement('div');
      block.id = 'heroBlock';
      block.className = 'note';
      $('detailMeta').after(block);
    }
    block.hidden = false;
    block.innerHTML = '';
    const h = document.createElement('h3');
    h.textContent = '补丁信息';
    block.appendChild(h);
    const p = document.createElement('p');
    p.style.margin = '0';
    p.style.fontSize = '13px';
    p.textContent = '已移除 · 来源：' + (c.removedSection || '官方公告') + '（37.2 上线后从卡池移除）';
    block.appendChild(p);
    $('detailRelated').innerHTML = '';
    $('navPos').textContent = '';
    return;
  }
  $('noteBlock').hidden = false;
  renderHeroBlock(c);
  renderNoteBlock(c);
  renderDiffBlock(c);

  const idx = state.view.findIndex((x) => x.id === c.id);
  $('navPos').textContent = idx >= 0 ? idx + 1 + ' / ' + state.view.length : '';
}

function renderHeroBlock(card) {
  let block = $('heroBlock');
  if (!block) {
    block = document.createElement('div');
    block.id = 'heroBlock';
    block.className = 'note';
    $('detailMeta').after(block);
  }
  block.innerHTML = '';
  const ex = state.heroExtras[String(card.id)];
  const ov = overrideOf(card);
  const isHero = card.type === '英雄';
  const skillText = (ov && ov.heroText) || (ex && ex.heroPower ? ex.heroPower.name + '：' + ex.heroPower.text : '');
  // 英雄卡永远展示该区块：至少说明伙伴（没有数据就写清楚）
  if (!isHero && !skillText && !ex) { block.hidden = true; return; }
  block.hidden = false;
  const h = document.createElement('h3');
  h.textContent = isHero ? '英雄技能 / 伙伴 / 数据' : '补充数据';
  block.appendChild(h);
  if (skillText) {
    const p = document.createElement('p');
    p.style.margin = '0 0 6px';
    p.style.fontSize = '13px';
    p.style.lineHeight = '1.7';
    p.textContent = skillText.replace(/<[^>]+>/g, '');
    block.appendChild(p);
  }
  if (ex && ex.armor) {
    const p = document.createElement('p');
    p.style.margin = '0 0 6px';
    p.style.fontSize = '13px';
    p.style.color = 'var(--muted)';
    p.textContent = '护甲：' + ex.armor;
    block.appendChild(p);
  }
  if (isHero) {
    const p = document.createElement('p');
    p.style.margin = '0';
    p.style.fontSize = '13px';
    p.style.color = 'var(--muted)';
    if (ex && ex.buddy) {
      const buddyCard = state.poolCards?.buddy?.find((b) => b.name === ex.buddy.name);
      const name = buddyCard ? buddyCard.name : ex.buddy.name;
      p.textContent = '伙伴：' + name + (ex.buddy.tier ? '（' + ex.buddy.tier + ' 星）' : '') +
        (ex.buddy.text ? ' · ' + ex.buddy.text.replace(/<[^>]+>/g, '') : '');
      if (buddyCard) {
        p.style.cursor = 'pointer';
        p.title = '点一下查看伙伴卡牌';
        p.onclick = () => openCardById(buddyCard.dbfId);
      }
    } else {
      p.textContent = '伙伴：本季未收录（新英雄的伙伴可能尚未公布）';
    }
    block.appendChild(p);
  }
}

function renderNoteBlock(card) {
  const note = state.notes[String(card.id)] || { rating: '', text: '' };
  $('noteRating').value = note.rating || '';
  $('noteText').value = note.text || '';
  $('noteStatus').textContent = note.updatedAt ? '已保存' : '';
}

let noteTimer = null;

async function saveNote(cardId) {
  const rating = $('noteRating').value;
  const text = $('noteText').value.trim();
  const res = await fetch('/api/notes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: cardId, rating, text }),
  }).then((r) => r.json()).catch(() => null);
  if (!res) { $('noteStatus').textContent = '保存失败'; return; }
  if (res.note) state.notes[String(cardId)] = res.note;
  else delete state.notes[String(cardId)];
  $('noteStatus').textContent = '已保存 ' + new Date().toLocaleTimeString('zh-CN');
  updateTileRating(cardId);
}

function updateTileRating(cardId) {
  const tile = document.querySelector('.tile[data-id="' + cardId + '"]');
  if (!tile) return;
  const card = state.cards.find((c) => c.id === cardId);
  const cap = tile.querySelector('.caption');
  if (!card || !cap) return;
  const note = state.notes[String(cardId)];
  if (note && (note.rating || note.text)) {
    cap.textContent = (note.rating || '✎') + ' · ' + card.name;
    cap.style.color = 'var(--accent)';
  } else {
    cap.textContent = card.name;
    cap.style.color = '';
  }
}

function exportNotes() {
  const rows = [];
  const byId = new Map(state.cards.map((c) => [c.id, c]));
  const ids = Object.keys(state.notes).map(Number).filter((id) => byId.has(id));
  ids.sort((a, b) => {
    const ca = byId.get(a); const cb = byId.get(b);
    return norm(ca.tier) - norm(cb.tier) || ca.name.localeCompare(cb.name, 'zh');
  });
  const meta = state.snapshots.find((s) => s.version === state.version) || {};
  rows.push('# TavernCas 批注 · ' + (meta.season || '') + (meta.patch ? ' · ' + meta.patch : ''));
  rows.push('');
  for (const id of ids) {
    const c = byId.get(id);
    const n = state.notes[String(id)];
    rows.push('## ' + c.name + '（' + c.type + (c.tier > 0 ? ' · ' + c.tier + '星' : '') + ' · ' + norm(c.attack) + '/' + norm(c.health) + '）');
    if (n.rating) rows.push('- 评级：' + n.rating);
    if (n.text) rows.push('- 点评：' + n.text);
    if (c.text) rows.push('- 原文：' + c.text);
    rows.push('');
  }
  const blob = new Blob([rows.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'TavernCas-批注-v' + state.version + '.md';
  a.click();
  URL.revokeObjectURL(a.href);
}

function renderDiffBlock(card) {
  let box = $('diffBlock');
  if (!box) {
    box = document.createElement('div');
    box.id = 'diffBlock';
    box.className = 'diff';
    $('detailRelated').before(box);
  }
  box.innerHTML = '';
  if (!isLatestSnapshot()) { box.hidden = true; return; }
  const auth = changedEntry(card);
  if (auth) {
    box.hidden = false;
    const h0 = document.createElement('h3');
    h0.textContent = '对比结果：' + (auth.note || '本版有改动');
    box.appendChild(h0);
    const mk = (label, text) => {
      if (!text) return;
      const row = document.createElement('div');
      row.className = 'diff-row';
      const lb = document.createElement('span');
      lb.textContent = label;
      const tx = document.createElement('span');
      tx.textContent = text;
      row.appendChild(lb);
      row.appendChild(tx);
      box.appendChild(row);
    };
    if (auth.afterImageId) {
      const pair = document.createElement('div');
      pair.className = 'diff-pair';
      const make = (label, src) => {
        const fig = document.createElement('figure');
        fig.className = 'diff-fig';
        const im = document.createElement('img');
        im.src = src;
        im.alt = label;
        im.onerror = () => { fig.hidden = true; };
        const cap = document.createElement('figcaption');
        cap.textContent = label;
        fig.appendChild(im);
        fig.appendChild(cap);
        return fig;
      };
      pair.appendChild(make('改动前（37.0.3）', '/data/images/' + auth.afterImageId + '-old-n.webp'));
      pair.appendChild(make('改动后（37.2）', '/data/images/' + auth.afterImageId + '-n.webp'));
      box.appendChild(pair);
    }
    // 属性 / 星级变化（纯数值改动时文本可能一样，这里单独列出）
    const os = auth.oldStats || [];
    const ns = auth.newStats || [];
    const fmt = (s) => (s && s.length === 3 ? [s[0] ? s[0] + ' 星' : '—', norm(s[1]) + ' / ' + norm(s[2])].join(' · ') : '');
    if (os.length === 3 && ns.length === 3) {
      if (norm(os[0]) !== norm(ns[0])) mk('星级', (os[0] || '—') + '  →  ' + (ns[0] || '—'));
      if (norm(os[1]) !== norm(ns[1]) || norm(os[2]) !== norm(ns[2])) {
        mk('属性', norm(os[1]) + ' / ' + norm(os[2]) + '  →  ' + norm(ns[1]) + ' / ' + norm(ns[2]));
      }
    }
    const FIELD_ZH = { manaCost: '费用', minionTypes: '种族', attack: '攻击力', health: '生命值', tier: '星级', text: '描述' };
    const showVal = (v) => Array.isArray(v) ? v.join('/') : (v == null ? '—' : String(v));
    for (const chg of auth.changesDetail || []) {
      const f = chg && chg.field;
      if (!f || f === 'text') continue;
      mk(FIELD_ZH[f] || f, showVal(chg.oldValue) + '  →  ' + showVal(chg.newValue));
    }
    const sameText = (auth.before || '') === (auth.after || '');
    if (!sameText) {
      mk('改动前', auth.before);
      mk('改动后', auth.after);
    } else if (!os.length && !ns.length) {
      mk('改动前', auth.before);
      mk('改动后', auth.after);
    } else if (fmt(os) === fmt(ns)) {
      mk('文本', '前后文本一致');
    }
    return;
  }
  const ch = changeOf(card);
  if (!ch) { box.hidden = true; return; }
  box.hidden = false;
  const h = document.createElement('h3');
  h.textContent = ch.kind === 'new' ? '对比：本版新增' : '对比：v' + state.base.find((x) => x.id === card.id) ? '对比基准改动' : '';
  h.textContent = ch.kind === 'new' ? '对比结果：本版新增' : '对比结果：相对基准版本有改动';
  box.appendChild(h);

  if (ch.kind === 'new' || !ch.before) return;
  const before = ch.before;
  if (norm(before.attack) !== norm(card.attack) || norm(before.health) !== norm(card.health)) {
    box.appendChild(diffRow('属性', norm(before.attack) + ' / ' + norm(before.health), norm(card.attack) + ' / ' + norm(card.health)));
  }
  if (norm(before.tier) !== norm(card.tier)) {
    box.appendChild(diffRow('星级', String(norm(before.tier) || '—'), String(norm(card.tier) || '—')));
  }
  if ((before.text || '') !== (card.text || '')) {
    const row = document.createElement('div');
    row.className = 'diff-row';
    const k = document.createElement('div'); k.className = 'k'; k.textContent = '描述';
    const v = document.createElement('div');
    const b1 = document.createElement('div'); b1.className = 'text-before'; b1.textContent = before.text || '—';
    const a1 = document.createElement('div'); a1.className = 'text-after'; a1.textContent = card.text || '—';
    v.appendChild(b1); v.appendChild(a1);
    row.appendChild(k); row.appendChild(v);
    box.appendChild(row);
  }
  if (classifyTextDiff(before.text, card.text) === 'noise') {
    const note = document.createElement('div');
    note.className = 'diff-row';
    note.innerHTML = '';
    const k = document.createElement('div'); k.className = 'k'; k.textContent = '提示';
    const v = document.createElement('div'); v.textContent = '仅空占位差异（数字 vs 留空），不计入筛选，以游戏内为准';
    note.appendChild(k); note.appendChild(v);
    box.appendChild(note);
  }
}

function diffRow(label, beforeText, afterText) {
  const row = document.createElement('div');
  row.className = 'diff-row';
  const k = document.createElement('div'); k.className = 'k'; k.textContent = label;
  const v = document.createElement('div');
  const b = document.createElement('span'); b.className = 'before'; b.textContent = beforeText + '  →  ';
  const a = document.createElement('span'); a.className = 'after'; a.textContent = afterText;
  v.appendChild(b); v.appendChild(a);
  row.appendChild(k); row.appendChild(v);
  return row;
}

function keywordNames(ids) {
  const list = state.dicts?.filter?.keyword_list || [];
  const out = [];
  for (const id of ids || []) {
    const hit = list.find((k) => Number(k.id) === Number(id));
    if (hit) out.push({ id: hit.id, name: (hit.name || '').replace(/\s+/g, ' ').trim() });
  }
  return out;
}

function focusFilter(kind, value) {
  // 保留当前标签（类型即标签），只清掉改动筛选
  state.filters.tab = state.filters.tab || 'minion';
  state.filters.change = '';
  if (kind === 'race') {
    state.filters.races = [Number(value)];
    buildFilterRows();
  } else if (kind === 'tier') {
    state.filters.tiers = [Number(value)];
    buildFilterRows();
  } else if (kind === 'keyword') {
    state.filters.keywords = [Number(value)];
    buildKeywordChips();
  }
  buildPoolTabs();
  renderChangeChips();
  apply();
}

function raceName(id) {
  const hit = (state.dicts?.minionTypes || []).find((m) => Number(m.id) === Number(id));
  return hit ? hit.name : '—';
}

function step(delta) {
  if (!state.selected) return;
  const idx = state.view.findIndex((x) => x.id === state.selected.id);
  if (idx < 0) return;
  const next = state.view[idx + delta];
  if (next) openCard(next);
}

async function runImport() {
  const status = $('importStatus');
  let payload;
  try {
    payload = JSON.parse($('importText').value);
  } catch (e) {
    status.style.color = '#c0392b';
    status.textContent = 'JSON 解析失败：' + e.message;
    return;
  }
  const mode = $('importMode').value;
  status.style.color = '';
  status.textContent = '导入中…';
  const res = await fetch('/api/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode, payload }),
  }).then((r) => r.json()).catch(() => null);
  if (!res || !res.ok) {
    status.style.color = '#c0392b';
    status.textContent = '导入失败';
    return;
  }
  status.textContent = '已导入 ' + res.merged + ' 条，当前共 ' + res.total + ' 条';
  state.overrides = await fetch('/api/overrides').then((r) => r.json()).catch(() => state.overrides);
  state.cards = await fetch('/api/cards/' + state.version).then((r) => r.json()).catch(() => state.cards);
  renderChangeChips();
  apply();
}

async function openAbout() {
  $('aboutModal').hidden = false;
  $('aboutLogs').hidden = true;
  $('aboutLogsStatus').textContent = '';
  const info = await fetch('/api/about').then((r) => r.json()).catch(() => null);
  if (!info) return;
  const st = info.stats || {};
  $('aboutVersion').textContent = 'v' + (info.version || '—');

  const statItems = [
    [st.cards || '—', '卡牌'],
    [st.images || '—', '卡图'],
    [st.timewarp || '—', '时空扭曲'],
    [st.buddy || '—', '伙伴'],
    [st.patch || '—', '补丁'],
    [st.snapshots || '—', '数据快照'],
  ];
  $('aboutStats').innerHTML = statItems
    .map(([v, k]) => '<div class="about-stat"><b>' + String(v) + '</b><span>' + k + '</span></div>')
    .join('');

  const author = $('aboutAuthor');
  author.textContent = '作者：';
  const link = document.createElement('a');
  link.href = 'https://github.com/' + (info.author || 'Yuanloss');
  link.target = '_blank';
  link.rel = 'noreferrer';
  link.textContent = (info.author || 'Yuanloss') + '（GitHub）';
  author.appendChild(link);

  const fetched = st.fetchedAt ? new Date(st.fetchedAt).toLocaleString('zh-CN') : '—';
  $('aboutData').textContent = '数据：v' + (info.dataVersion || '—') +
    (st.patch ? ' · ' + st.patch : '') + (st.season ? ' · ' + st.season : '') +
    ' · 快照 ' + fetched;

  const bits = ['Node ' + (info.node || '?')];
  if (info.electron) bits.push('Electron ' + info.electron);
  if (info.chrome) bits.push('Chromium ' + String(info.chrome).split('.')[0]);
  bits.push(info.platform || '');
  $('aboutRuntime').textContent = '运行：' + bits.filter(Boolean).join(' · ');
}

async function toggleLogs() {
  const box = $('aboutLogs');
  if (!box.hidden) {
    box.hidden = true;
    $('aboutLogsStatus').textContent = '';
    return;
  }
  $('aboutLogsStatus').textContent = '读取中…';
  const data = await fetch('/api/logs?tail=200').then((r) => r.json()).catch(() => null);
  box.textContent = data ? data.text : '读取失败';
  box.hidden = false;
  box.scrollTop = box.scrollHeight;
  $('aboutLogsStatus').textContent = '共 ' + (box.textContent || '').split('\n').length + ' 行';
}

async function openUpdateCenter() {
  $('updateModal').hidden = false;
  $('updTips').textContent = '—';
  $('updRemoteResult').textContent = '尚未检查';
  $('updPullBtn').disabled = true;
  $('updFetchStatus').textContent = '';
  $('updPullStatus').textContent = '';
  const cfg = await fetch('/api/update/config').then((r) => r.json()).catch(() => ({ baseUrl: '' }));
  $('updBaseUrl').value = cfg.baseUrl || '';
}

async function saveUpdateConfig() {
  const baseUrl = $('updBaseUrl').value.trim();
  const res = await fetch('/api/update/config', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ baseUrl }),
  }).then((r) => r.json()).catch(() => null);
  $('updTips').innerHTML = res
    ? '<div class="tip-ok">已保存更新服务器：' + (res.baseUrl || '（空）') + '</div>'
    : '<div class="tip-app">保存失败</div>';
}

async function checkRemote() {
  const box = $('updRemoteResult');
  box.textContent = '检查中…';
  const data = await fetch('/api/update/remote').then((r) => r.json()).catch(() => null);
  if (!data) { box.textContent = '检查失败'; return; }
  if (!data.configured) {
    box.textContent = '未配置更新服务器：只使用①的本地抓取方式。填地址后保存再检查。';
    $('updPullBtn').disabled = true;
    return;
  }
  if (data.error) { box.textContent = '连不上更新服务器：' + data.error; return; }

  const app = data.app || {};
  const d = data.data || {};
  const lines = [];
  lines.push('软件：本地 v' + app.local + ' · 远端 ' + (app.remote || '未提供') + (app.outdated ? '（可更新）' : '（已最新）'));
  lines.push('数据：远端 ' + d.totalFiles + ' 个文件 · 补丁 ' + (d.patch || '—') + ' · 生成于 ' + (d.generatedAt || '—'));
  lines.push('本地缺失 ' + (d.missing || []).length + ' 个 · 大小不一致 ' + (d.corrupt || []).length + ' 个');
  box.textContent = lines.join('\n');

  state.remoteMissing = (d.missingItems || []).slice();
  $('updPullBtn').disabled = state.remoteMissing.length === 0;

  const tips = [];
  if (app.outdated) {
    tips.push('<div class="tip-app">软件：发现新版本 v' + app.remote + (app.url ? ' — <a href="' + app.url + '" target="_blank" rel="noreferrer">下载</a>' : '') + (app.notes ? '<br><span style="color:var(--muted)">' + app.notes + '</span>' : '') + '</div>');
  } else {
    tips.push('<div class="tip-ok">软件：已是最新（v' + app.local + '）</div>');
  }
  if (state.remoteMissing.length) {
    const imgs = state.remoteMissing.filter((p) => p.path.includes('/images/')).length;
    tips.push('<div class="tip-data">数据：缺 ' + state.remoteMissing.length + ' 个文件（其中卡图 ' + imgs + ' 个），点「补下缺失文件」只补这些</div>');
  } else {
    tips.push('<div class="tip-ok">数据：本地已与服务器清单一致</div>');
  }
  $('updTips').innerHTML = tips.join('');
}

async function pullMissing() {
  const items = state.remoteMissing || [];
  if (!items.length) return;
  const status = $('updPullStatus');
  status.textContent = '补下中…（' + items.length + ' 个）';
  $('updPullBtn').disabled = true;
  const res = await fetch('/api/update/pull', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ files: items }),
  }).then((r) => r.json()).catch(() => null);
  if (!res || !res.ok) {
    status.textContent = '补下失败';
    $('updPullBtn').disabled = false;
    return;
  }
  const ok = (res.results || []).filter((r) => r.ok).length;
  const failed = (res.results || []).filter((r) => !r.ok);
  status.textContent = '完成 ' + ok + ' / ' + items.length;
  $('updTips').innerHTML = '<div class="' + (failed.length ? 'tip-app' : 'tip-ok') + '">补下结果：成功 ' + ok + ' 个' +
    (failed.length ? '，失败 ' + failed.length + ' 个（' + failed.slice(0, 3).map((x) => x.path.split('/').pop() + '：' + x.error).join('；') + '）' : '') + '</div>';
  state.remoteMissing = failed.map((x) => items.find((i) => i.path === x.path)).filter(Boolean);
  $('updPullBtn').disabled = state.remoteMissing.length === 0;
}

async function startUpdate() {
  const btn = $('updateBtn');
  if (btn.disabled) return;
  btn.disabled = true;
  $('updateStatus').className = 'update-status busy';
  $('updateStatus').textContent = '更新中…';
  if ($('updFetchStatus')) $('updFetchStatus').textContent = '抓取中…';
  try {
    await fetch('/api/update', { method: 'POST' });
  } catch (e) {
    $('updateStatus').className = 'update-status fail';
    $('updateStatus').textContent = '启动更新失败';
    btn.disabled = false;
    return;
  }
  pollUpdate(false);
}

async function pollUpdate(quiet) {
  let s;
  try { s = await fetch('/api/update').then((r) => r.json()); } catch { return; }
  const btn = $('updateBtn');
  const status = $('updateStatus');
  const last = (s.log || []).slice(-1)[0] || '';
  if (s.running) {
    btn.disabled = true;
    status.className = 'update-status busy';
    status.textContent = last || '更新中…';
    setTimeout(() => pollUpdate(false), 1200);
    return;
  }
  btn.disabled = false;
  if (s.ok === true) {
    status.className = 'update-status done';
    status.textContent = '已更新 · ' + new Date().toLocaleTimeString('zh-CN');
    if ($('updFetchStatus')) $('updFetchStatus').textContent = '抓取完成 ' + new Date().toLocaleTimeString('zh-CN');
    if ($('updTips')) $('updTips').innerHTML = '<div class="tip-ok">数据：本地抓取完成，快照已刷新</div>';
    const before = state.snapshots.length;
    state.snapshots = await fetch('/api/snapshots').then((r) => r.json()).catch(() => state.snapshots);
    renderVersionSelect();
    if (state.snapshots.length !== before || !quiet) {
      const newest = [...state.snapshots].sort((a, b) => new Date(b.fetchedAt) - new Date(a.fetchedAt))[0];
      if (newest) await loadVersion(newest.version);
      $('versionSelect').value = String(state.version);
    }
    setTimeout(() => { status.textContent = ''; status.className = 'update-status'; }, 6000);
  } else if (s.ok === false) {
    status.className = 'update-status fail';
    status.textContent = last || '更新失败，看 logs/serve.log';
    btn.disabled = false;
  } else if (!quiet) {
    status.className = 'update-status';
    status.textContent = '无需更新';
  }
}

async function pushToPanel() {
  const ids = state.view.map((c) => c.id);
  await fetch('/api/panel/ids', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids, index: 0 }) });
  window.open('/panel', 'taverncas-panel', 'width=960,height=760');
}

function bindEvents() {
  $('search').oninput = (e) => { state.filters.q = e.target.value.trim(); apply(); };
  $('sortSelect').onchange = (e) => { state.filters.sort = e.target.value; apply(); };
  $('modeSeg').querySelectorAll('.mode-btn').forEach((b) => {
    b.classList.toggle('on', (state.filters.modes || []).includes(b.dataset.mode));
    b.onclick = () => {
      const s = new Set(state.filters.modes || []);
      if (s.has(b.dataset.mode)) s.delete(b.dataset.mode); else s.add(b.dataset.mode);
      state.filters.modes = [...s];
      $('modeSeg').querySelectorAll('.mode-btn').forEach((x) => x.classList.toggle('on', (state.filters.modes || []).includes(x.dataset.mode)));
      buildPoolTabs();
      apply();
    };
  });
  $('cmpAddBtn').onclick = () => { closeCompare(); setPicking(true); };
  $('themeBtn').onclick = toggleTheme;
  $('importBtn').onclick = () => { $('importModal').hidden = false; $('importStatus').textContent = ''; };
  $('importClose').onclick = () => { $('importModal').hidden = true; };
  $('importModal').onclick = (e) => { if (e.target.id === 'importModal') $('importModal').hidden = true; };
  $('importFile').onchange = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    $('importText').value = await file.text();
    $('importStatus').textContent = '已读取 ' + file.name;
  };
  $('importRun').onclick = runImport;
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.ico-wrap') && !e.target.closest('.ico-menu')) closeAllIcoMenus();
  });
  window.addEventListener('resize', closeAllIcoMenus);
  window.addEventListener('scroll', closeAllIcoMenus, true);
  $('bigPicBtn').onclick = openLightbox;
  $('lightboxClose').onclick = closeLightbox;
  $('lightbox').onclick = (e) => { if (e.target.id === 'lightbox') closeLightbox(); };
  $('patchBtn').onclick = () => window.location.href = '/patch?version=' + state.version;
  $('mechanicsBtn').onclick = () => window.location.href = '/mechanics?version=' + state.version;
  $('updateBtn').onclick = openUpdateCenter;
  $('aboutBtn').onclick = openAbout;
  $('aboutClose').onclick = () => { $('aboutModal').hidden = true; };
  $('aboutModal').onclick = (e) => { if (e.target.id === 'aboutModal') $('aboutModal').hidden = true; };
  $('aboutLogsBtn').onclick = toggleLogs;
  $('updateClose').onclick = () => { $('updateModal').hidden = true; };
  $('updateModal').onclick = (e) => { if (e.target.id === 'updateModal') $('updateModal').hidden = true; };
  $('updFetchBtn').onclick = startUpdate;
  $('updSaveCfg').onclick = saveUpdateConfig;
  $('updCheckBtn').onclick = checkRemote;
  $('updPullBtn').onclick = pullMissing;
  pollUpdate(true);
  $('obsBtn').onclick = () => { $('helpModal').hidden = false; };
  $('helpClose').onclick = () => { $('helpModal').hidden = true; };
  $('openPanelBtn').onclick = () => window.open('/panel', 'taverncas-panel', 'width=960,height=760');
  $('helpModal').onclick = (e) => { if (e.target.id === 'helpModal') $('helpModal').hidden = true; };
  for (const btn of document.querySelectorAll('[data-copy]')) {
    btn.onclick = async () => {
      const text = btn.getAttribute('data-copy');
      try {
        await navigator.clipboard.writeText(text);
        const old = btn.textContent;
        btn.textContent = '已复制';
        setTimeout(() => { btn.textContent = old; }, 1200);
      } catch {
        btn.textContent = '复制失败';
      }
    };
  }
  $('listsBtn').onclick = () => window.location.href = '/lists?version=' + state.version;
  $('exportNotesBtn').onclick = exportNotes;
  $('notesOnlyBtn').onclick = () => {
    state.filters.notesOnly = !state.filters.notesOnly;
    $('notesOnlyBtn').className = 'tab' + (state.filters.notesOnly ? ' active' : '');
    apply();
  };
  $('noteRating').onchange = () => { if (state.selected) saveNote(state.selected.id); };
  $('noteText').oninput = () => {
    clearTimeout(noteTimer);
    $('noteStatus').textContent = '输入中…';
    noteTimer = setTimeout(() => { if (state.selected) saveNote(state.selected.id); }, 700);
  };
  $('resetBtn').onclick = () => {
    state.filters = { q: '', tab: 'minion', tiers: [], sizes: [], kinds: [], races: [], keywords: [], modes: ['solos'], sort: 'tier', change: '', changeType: '', notesOnly: false };
    state.kwExpanded = false;
    buildPoolTabs();
    buildFilterRows();
    $('modeSeg').querySelectorAll('.mode-btn').forEach((x) => x.classList.toggle('on', x.dataset.mode === 'solos'));
    $('search').value = '';
    $('sortSelect').value = 'tier';
    $('modeSeg').querySelectorAll('.mode-btn').forEach((x) => x.classList.toggle('on', x.dataset.mode === 'solos'));
    $('notesOnlyBtn').className = 'tab';
    renderChangeChips();
    apply();
  };
  $('drawerClose').onclick = () => {
    $('drawer').hidden = true;
    state.selected = null;
    state.compare = [];
    setPicking(false);
    renderCompare();
  };
  $('addCompareBtn').onclick = () => {
    if (!state.picking && state.selected) {
      addCompare(state.selected);
      if (state.compare.length >= MAX_COMPARE) return; // 已满：保留「最多 7 张」提示
    }
    setPicking(!state.picking);
  };
  $('toTopBtn').onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });
  const back = $('backPageBtn');
  if (back) {
    back.onclick = () => { if (history.length > 1) history.back(); else location.href = '/'; };
  }
  $('compareBtn').onclick = openCompare;
  $('cmpClose').onclick = () => closeCompare(true);
  $('compareModal').onclick = (e) => { if (e.target.id === 'compareModal') closeCompare(true); };
  $('clearCompareBtn').onclick = clearCompare;

  $('pickbarDone').onclick = () => setPicking(false);
  $('goldToggle').onclick = () => {
    if (!state.selected || !state.goldIds.has(String(state.selected.id))) return;
    state.gold = !state.gold;
    renderDetail();
  };
  $('prevBtn').onclick = () => step(-1);
  $('nextBtn').onclick = () => step(1);
  window.addEventListener('keydown', (e) => {
    const tag = e.target.tagName;
    const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    // Esc 永远优先处理浮层，哪怕焦点在输入框里
    if (e.key === 'Escape') {
      if (document.querySelector('.ico-menu:not([hidden])')) { closeAllIcoMenus(); return; }
      if (!$('helpModal').hidden) { $('helpModal').hidden = true; return; }
      if (!$('importModal').hidden) { $('importModal').hidden = true; return; }
      if (!$('updateModal').hidden) { $('updateModal').hidden = true; return; }
      if (!$('aboutModal').hidden) { $('aboutModal').hidden = true; return; }
      if (!$('compareModal').hidden) { closeCompare(true); return; }
      if (!$('lightbox').hidden) { closeLightbox(); return; }
      if (state.picking) { setPicking(false); return; }
      if (inField) { e.target.blur(); return; }
      $('drawer').hidden = true;
      state.selected = null;
      state.compare = [];
      renderCompare();
      return;
    }
    if (inField) return;
    if (e.key === '/') { e.preventDefault(); $('search').focus(); return; }
    if ((e.key === 'c' || e.key === 'C') && state.selected) { setPicking(!state.picking); return; }
    if ((e.key === 's' || e.key === 'S') && state.compare.length) { swapCompare(); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    if (e.key === 'g' || e.key === 'G') {
      if (!$('lightbox').hidden) { state.lightboxGold = !state.lightboxGold; renderLightbox(); return; }
      if (!state.selected || !state.goldIds.has(String(state.selected.id))) return;
      state.gold = !state.gold;
      renderDetail();
    }
    if ((e.key === 'b' || e.key === 'B') && state.selected) { openLightbox(); return; }
  });
}

init().catch((e) => {
  document.body.insertAdjacentHTML('beforeend', '<pre style="color:#f66;padding:20px">' + e.message + '</pre>');
});
