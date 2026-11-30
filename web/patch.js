// 补丁说明页：按 hsbg 37.2 页面结构渲染卡牌网格，点击看详情。
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const version = params.get('version') || '';

const CHANGE = {
  added: { label: '新增', cls: 'new' },
  returning: { label: '回归', cls: 'new' },
  changed: { label: '改动', cls: 'text' },
  removed: { label: '移除', cls: 'down' },
  staying: { label: '保留', cls: '' },
};
const TYPE_ZH = { minion: '随从', spell: '法术', hero: '英雄', hero_power: '英雄技能', trinket: '饰品' };
const RACE_ZH = {
  BEAST: '野兽', MECH: '机械', MECHANICAL: '机械', QUILBOAR: '野猪人', MURLOC: '鱼人', DRAGON: '龙',
  ELEMENTAL: '元素', PIRATE: '海盗', DEMON: '恶魔', UNDEAD: '亡灵', NAGA: '纳迦',
  ABERRATION: '畸变怪', ALL: '全种族',
};
const KW_ZH = {
  'Divine Shield': '圣盾', Taunt: '嘲讽', Windfury: '风怒', Deathrattle: '亡语',
  Battlecry: '战吼', Reborn: '复生', Poisonous: '烈毒', Venomous: '烈毒', Stealth: '潜行',
  'Start of Combat': '战斗开始时', 'Start of Turn': '回合开始时', 'End of Turn': '回合结束',
  Avenge: '复仇', Spellcraft: '塑造法术', Magnetic: '磁力', Rally: '进击', Discover: '发现',
  Aura: '光环', Pass: '传递', Activate: '发动', 'Choose One': '抉择', Refresh: '刷新',
};

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plain = (s) => String(s == null ? '' : s).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

let hsbg = null;
let byId = new Map();

function imgSrc(id, big) {
  return '/data/images/' + id + (big ? '-n.webp' : '-n.webp');
}

function changeOf(c) {
  return CHANGE[c.changeType] || { label: c.changeType || '', cls: '' };
}

function statsOf(c) {
  const out = [];
  if (c.tier) out.push(c.tier + ' ★');
  if (c.attack != null || c.health != null) out.push((c.attack ?? '?') + ' / ' + (c.health ?? '?'));
  if (c.manaCost != null) out.push('费用 ' + c.manaCost);
  return out;
}

function cardTags(c) {
  const tags = [];
  const ch = changeOf(c);
  if (ch.label) tags.push('<span class="' + ch.cls + '">' + esc(ch.label) + '</span>');
  if (TYPE_ZH[c.cardType]) tags.push('<span>' + TYPE_ZH[c.cardType] + '</span>');
  for (const s of statsOf(c)) tags.push('<span class="st">' + esc(s) + '</span>');
  for (const r of c.minionTypes || []) tags.push('<span>' + esc(RACE_ZH[String(r).toUpperCase()] || r) + '</span>');
  for (const k of c.keywords || []) tags.push('<span class="kw">' + esc(KW_ZH[k] || k) + '</span>');
  return tags.join('');
}

function tileHtml(c) {
  const ch = changeOf(c);
  const badge = c.tier ? '<span class="badge">' + c.tier + '★</span>' : '';
  const flag = ch.label ? '<span class="flag ' + ch.cls + '">' + ch.label + '</span>' : '';
  const dim = c.changeType === 'removed' ? ' dim' : '';
  const src = imgSrc(c.id);
  return '<div class="tile' + dim + '" data-id="' + c.id + '" title="' + esc(c.name) + '">' +
    '<img loading="lazy" src="' + src + '" alt="' + esc(c.name) + '" ' +
    'onerror="this.onerror=null;this.src=\'' + imgSrc(c.id) + '\'.replace(/\\.webp$/, \'.png\')">' +
    badge + flag +
    '<div class="caption">' + esc(c.name) + '</div>' +
    '</div>';
}

function renderSection(section, cards) {
  if (!cards.length) return '';
  const kind = section.changeType || (section.id === 'staying' ? 'staying' : '');
  const kindLabel = kind ? (CHANGE[kind] || {}).label : '';
  const kindHtml = kindLabel ? '<span class="kind ' + kind + '">' + kindLabel + '</span>' : '';
  return '<section class="pn-sec" id="sec-' + esc(section.id) + '" data-label="' + esc(section.label) + '">' +
    '<div class="pn-sec-head"><h2>' + esc(section.label) + '</h2>' + kindHtml +
    '<span class="n">' + cards.length + ' 张</span></div>' +
    '<div class="grid">' + cards.map(tileHtml).join('') + '</div>' +
    '</section>';
}

function renderStats(summary, stayingCount) {
  const items = [
    ['new', '新增', summary.added],
    ['ret', '回归', summary.returning],
    ['chg', '改动', summary.changed],
    ['rem', '移除', summary.removed],
    ['', '保留', stayingCount],
  ];
  $('stats').innerHTML = items
    .filter((x) => x[2] != null)
    .map(([cls, label, n]) => '<span class="pn-stat ' + cls + '">' + label + ' <b>' + n + '</b></span>')
    .join('');
}

// 官方公告要点：全新关键词 + 神明更新（卡片网格之外的说明块）
function renderHighlights(h) {
  const list = h.highlights || [];
  const parts = [];
  const nav = [];
  const kw = list.find((x) => x.id === 'keywords');
  if (kw && (kw.items || []).length) {
    const kwHtml = kw.items.map((it) => {
      const examples = (it.cards || []).map((id) => byId.get(id)).filter(Boolean);
      return '<div class="kw-item">' +
        '<div class="kw-head"><h3>' + esc(it.name) + '</h3><p>' + esc(it.text) + '</p></div>' +
        (examples.length
          ? '<div class="grid kw-examples">' + examples.map(tileHtml).join('') + '</div>'
          : '') +
        '</div>';
    }).join('');
    parts.push('<section class="pn-sec" id="sec-keywords" data-label="全新关键词">' +
      '<div class="pn-sec-head"><h2>全新关键词</h2><span class="kind added">新增</span></div>' +
      '<div class="kw-list">' + kwHtml + '</div></section>');
    nav.push({ jump: 'sec-keywords', label: '全新关键词', count: kw.items.length });
  }
  const gods = list.find((x) => x.id === 'gods');
  if (gods) {
    const cards = (gods.cards || []).map((id) => byId.get(id)).filter(Boolean);
    if (cards.length) {
      parts.push('<section class="pn-sec" id="sec-gods" data-label="神明更新">' +
        '<div class="pn-sec-head"><h2>神明更新</h2><span class="kind changed">改动</span><span class="n">' + cards.length + ' 张</span></div>' +
        (gods.text ? '<p class="pn-sec-note">' + esc(gods.text) + '</p>' : '') +
        '<div class="grid">' + cards.map(tileHtml).join('') + '</div></section>');
      nav.push({ jump: 'sec-gods', label: '神明更新', count: cards.length });
    }
  }
  return { html: parts.join(''), nav };
}

function renderNav(items) {
  $('nav').innerHTML = '<button data-jump="top">全部</button>' +
    items.map((it) => '<button data-jump="' + it.jump + '">' + esc(it.label) +
      (it.count != null ? '<em>' + it.count + '</em>' : '') + '</button>').join('');
  $('nav').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.jump === 'top') return window.scrollTo({ top: 0, behavior: 'smooth' });
    const el = document.getElementById(b.dataset.jump);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
}

function openCard(c) {
  if (!c) return;
  const ch = changeOf(c);
  const before = plain(c.oldText);
  const after = plain(c.text);
  const showDiff = before && after && before !== after;
  const detailLink = '/?card=' + c.id + (version ? '&version=' + encodeURIComponent(version) : '');
  $('pmImg').src = imgSrc(c.id);
  $('pmImg').alt = c.name;
  $('pmBody').innerHTML =
    '<h2>' + esc(c.name) + '</h2>' +
    '<div class="pm-tags">' + cardTags(c) + '</div>' +
    (after ? '<p class="pm-text">' + esc(after) + '</p>' : '<p class="pm-text" style="color:var(--muted)">（无描述）</p>') +
    (showDiff ? '<div class="pm-diff"><h3>改动前（37.0.3）</h3><p class="old">' + esc(before) + '</p><h3>改动后（37.2）</h3><p>' + esc(after) + '</p></div>' : '') +
    (c.tip ? '<p class="pm-text" style="color:var(--muted);font-size:13px">' + esc(c.tip) + '</p>' : '') +
    '<div class="pm-actions"><a class="ghost" href="' + detailLink + '">在资料库中查看</a></div>';
  $('pm').hidden = false;
  document.body.classList.add('modal-open');
  $('pmClose').focus();
}

function closeCard() {
  $('pm').hidden = true;
  document.body.classList.remove('modal-open');
}

function bindCards(root) {
  root.querySelectorAll('.tile').forEach((tile) => {
    tile.onclick = () => openCard(byId.get(Number(tile.dataset.id)));
  });
}

function renderOfficial(patch) {
  const sections = (patch && patch.sections) || [];
  const official = sections.filter((s) => s.source === '官方公告 37.2');
  if (!official.length) return;
  $('official').hidden = false;
  $('officialList').innerHTML = official.map((s) => {
    const names = s.names || [];
    const items = names.map((n) => {
      const isSentence = String(n).length > 14 || /[，。！？；]/.test(n);
      if (isSentence) return '<p>' + esc(n) + '</p>';
      return '<a href="/?q=' + encodeURIComponent(n) + '">' + esc(n) + '</a>';
    }).join('');
    return '<details id="off-' + esc(s.id) + '"><summary>' + esc(s.title) +
      '<span>' + names.length + ' 项</span></summary><div class="names">' + items + '</div></details>';
  }).join('');
}

function applyFocus() {
  const focus = params.get('focus');
  if (!focus) return;
  if (focus === 'fix') {
    $('official').scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  const target = focus === '神明' || focus === '神明更新' ? 'sec-gods'
    : (focus === '关键词' || focus === '新关键词') ? 'sec-keywords'
    : Array.from(document.querySelectorAll('.pn-sec')).find((s) => (s.dataset.label || '').includes(focus));
  const el = typeof target === 'string' ? document.getElementById(target) : target;
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  // 目标分区图片立即加载，避免跳转后一片空白
  el.querySelectorAll('img').forEach((im) => { im.loading = 'eager'; });
  if (focus === '神明' || focus === '神明更新') {
    el.querySelectorAll('.tile').forEach((tile) => tile.classList.add('hl'));
  }
}

async function init() {
  const [h, pt] = await Promise.all([
    fetch('/api/hsbg').then((r) => r.json()).catch(() => null),
    fetch('/api/patch').then((r) => r.json()).catch(() => null),
  ]);
  if (!h) throw new Error('补丁数据不可用');
  hsbg = h;
  byId = new Map((h.cards || []).map((c) => [c.id, c]));
  document.title = 'TavernCas · ' + (h.patch || '') + ' 补丁说明';
  $('title').textContent = (h.patch || '') + ' 补丁说明';
  $('tag').textContent = '预更新 · 尚未上线';
  const launch = (pt && pt.launch) || '';
  $('meta').textContent = (launch ? '上线日期 ' + launch + ' · ' : '') +
    '预览条目 ' + (h.cards || []).length + ' 张 · 数据来源 hsbg.cards（37.2 补丁页）';
  if (h.intro) { $('intro').textContent = h.intro; $('intro').hidden = false; }

  const sections = [];
  for (const s of h.sections || []) {
    const cards = (s.cards || []).map((id) => byId.get(id)).filter(Boolean);
    if (!cards.length) continue;
    sections.push({ id: s.id, label: s.label, changeType: s.changeType, cards });
  }
  // 保留卡（staying）单独一节
  const staying = (h.stayingIds || []).map((id) => byId.get(id)).filter(Boolean);
  if (staying.length) sections.push({ id: 'staying', label: '保留（' + staying.length + '）', changeType: 'staying', cards: staying });

  renderStats(h.summary || {}, staying.length);
  const hl = renderHighlights(h);
  const navItems = hl.nav.concat(sections.map((s) => ({ jump: 'sec-' + s.id, label: s.label, count: s.cards.length })));
  renderNav(navItems);
  $('sections').innerHTML = hl.html + sections.map((s) => renderSection(s, s.cards)).join('');
  bindCards($('sections'));
  renderOfficial(pt);

  $('backBtn').onclick = () => { location.href = '/' + (version ? '?version=' + encodeURIComponent(version) : ''); };
  $('pmClose').onclick = closeCard;
  $('pm').onclick = (e) => { if (e.target.id === 'pm') closeCard(); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('pm').hidden) closeCard(); });
  applyFocus();
}

init().catch((e) => {
  document.body.insertAdjacentHTML('beforeend', '<pre style="color:#a63a2c;padding:24px">' + esc(e.message) + '</pre>');
});
