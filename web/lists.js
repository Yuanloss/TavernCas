const state = { data: null, kind: 'added', version: null, excluded: new Set() };
const $ = (id) => document.getElementById(id);
const norm = (v) => (v === null || v === undefined ? 0 : v);

const KINDS = [
  ['added', '新增'],
  ['adjusted', '调整（数值/描述）'],
  ['removed', '移除'],
  ['returning', '回归'],
];

async function init() {
  const params = new URLSearchParams(location.search);
  state.version = Number(params.get('version')) || null;
  await load();
  $('backBtn').onclick = () => { location.href = '/?version=' + state.data.version; };
  $('mdBtn').onclick = () => download('md');
  $('zipBtn').onclick = () => download('zip');
  $('allBtn').onclick = () => { state.excluded.clear(); render(); };
  $('noneBtn').onclick = () => { for (const c of items()) state.excluded.add(c.id); render(); };
}

async function load() {
  const url = '/api/lists' + (state.version ? '?v=' + state.version : '');
  state.data = await fetch(url).then((r) => r.json());
  state.version = state.data.version;
  state.excluded.clear();
  const meta = await fetch('/api/snapshots').then((r) => r.json()).catch(() => []);
  const snap = meta.find((s) => s.version === state.data.version);
  $('meta').textContent = (snap ? (snap.season || '') + (snap.patch ? ' · ' + snap.patch : '') : '') + ' · 基准 ' + (state.data.baseVersion ? 'v' + state.data.baseVersion : '无');
  buildTabs();
  render();
}

function items() {
  if (!state.data) return [];
  return state.data[state.kind] || [];
}

function buildTabs() {
  const box = $('kindTabs');
  box.innerHTML = '';
  for (const [key, label] of KINDS) {
    const n = state.data.counts[key];
    const b = document.createElement('button');
    b.className = 'tab' + (state.kind === key ? ' active' : '');
    b.textContent = label + ' ' + n;
    b.onclick = () => { state.kind = key; state.excluded.clear(); buildTabs(); render(); };
    box.appendChild(b);
  }
}

function noticeText() {
  if (!state.data.hasBase) return '还没有基准版本，清单为空。先跑一次 npm run fetch 生成新快照。';
  if (state.kind === 'removed' && state.data.basePoolRestricted) {
    return '移除清单暂不可用：当前基准快照（v' + state.data.baseVersion + '）只收录了当前卡池内的卡，无法判断「哪些被移除」。等下一次官方快照（npm run fetch）后自动可用。';
  }
  if (state.kind === 'returning' && !state.data.olderVersion) {
    return '回归清单需要至少 3 个快照（本版 / 上一版 / 更早一版）才能判定「消失又回来」。目前只有 ' + (state.data.hasBase ? 2 : 1) + ' 个，等下一次快照后自动可用。';
  }
  return '';
}

function render() {
  const list = items();
  const notice = noticeText();
  $('notice').innerHTML = notice ? '<div class="notice">' + notice + '</div>' : '';
  const picked = list.filter((x) => !state.excluded.has(x.id)).length;
  $('pickInfo').textContent = '已选 ' + picked + ' / ' + list.length;

  const grid = $('grid');
  grid.innerHTML = '';
  for (const item of list) {
    const card = state.kind === 'adjusted' ? null : item;
    const id = item.id;
    const name = item.name;
    const tile = document.createElement('div');
    tile.className = 'tile list-item' + (state.excluded.has(id) ? ' dim' : '');
    tile.onclick = () => {
      if (state.excluded.has(id)) state.excluded.delete(id); else state.excluded.add(id);
      render();
    };
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.src = '/data/images/' + id + '-n.webp';
    img.onerror = () => {
      if (img.dataset.fallback) return;
      img.dataset.fallback = '1';
      img.src = '/data/images/' + id + '-n.png';
    };
    img.alt = name;
    tile.appendChild(img);

    const mark = document.createElement('span');
    mark.className = 'mark';
    mark.textContent = state.excluded.has(id) ? '' : '✓';
    tile.appendChild(mark);

    if (card && card.tier > 0) {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = card.tier + '★';
      tile.appendChild(badge);
    }

    const cap = document.createElement('div');
    cap.className = 'caption';
    if (state.kind === 'adjusted') {
      const b = item.before, a = item.after;
      const parts = [];
      if (b.attack !== a.attack || b.health !== a.health) parts.push(b.attack + '/' + b.health + '→' + a.attack + '/' + a.health);
      if (b.tier !== a.tier) parts.push((b.tier || '—') + '→' + (a.tier || '—') + '星');
      if (!parts.length) parts.push('文本');
      cap.textContent = name + ' · ' + parts.join(' · ');
      cap.style.color = 'var(--accent)';
    } else {
      cap.textContent = name;
    }
    tile.appendChild(cap);
    grid.appendChild(tile);
  }
}

function download(format) {
  const list = items().filter((x) => !state.excluded.has(x.id));
  if (!list.length) { alert('没有选中的卡'); return; }
  const ids = list.map((x) => x.id).join(',');
  const url = '/api/export?kind=' + state.kind + '&format=' + format + '&v=' + state.version + '&ids=' + ids;
  const a = document.createElement('a');
  a.href = url;
  a.download = '';
  a.click();
}

init().catch((e) => {
  document.body.insertAdjacentHTML('beforeend', '<pre style="color:#f66;padding:20px">' + e.message + '</pre>');
});
