const state = { version: null, data: null, filter: '', q: '' };
const $ = (id) => document.getElementById(id);

const STATUS_LABEL = { new: '新机制', returning: '返场', existing: '旧机制', retired: '已下线' };
const STATUS_ORDER = ['', 'new', 'returning', 'existing', 'retired'];

async function init() {
  const params = new URLSearchParams(location.search);
  state.version = Number(params.get('version')) || null;
  const url = '/api/mechanics' + (state.version ? '?v=' + state.version : '');
  state.data = await fetch(url).then((r) => r.json());
  const snapshots = await fetch('/api/snapshots').then((r) => r.json()).catch(() => []);
  const snap = snapshots.find((s) => s.version === state.data.version);
  if (snap) {
    $('meta').textContent = (snap.season || '') + (snap.patch ? ' · ' + snap.patch : '') + ' · 基准 ' + (state.data.baseVersion ? 'v' + state.data.baseVersion : '无更早快照');
  }
  $('backBtn').onclick = () => { location.href = '/?version=' + state.data.version; };
  $('search').oninput = (e) => { state.q = e.target.value.trim(); render(); };
  buildTabs();
  render();
}

function buildTabs() {
  const box = $('statusTabs');
  box.innerHTML = '';
  for (const key of STATUS_ORDER) {
    const n = key ? state.data.mechanics.filter((m) => m.status === key).length : state.data.mechanics.length;
    const b = document.createElement('button');
    b.className = 'tab' + (state.filter === key ? ' active' : '');
    b.textContent = (key ? STATUS_LABEL[key] : '全部') + ' ' + n;
    b.onclick = () => { state.filter = key; buildTabs(); render(); };
    box.appendChild(b);
  }
}

function render() {
  const grid = $('grid');
  grid.innerHTML = '';
  const list = state.data.mechanics
    .filter((m) => !state.filter || m.status === state.filter)
    .filter((m) => !state.q || (m.name + ' ' + m.desc).includes(state.q))
    .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || b.count - a.count);

  for (const m of list) {
    const card = document.createElement('div');
    card.className = 'mec';
    const head = document.createElement('div');
    head.className = 'mec-head';
    const name = document.createElement('div');
    name.className = 'mec-name';
    name.textContent = m.name;
    head.appendChild(name);
    const tag = document.createElement('span');
    tag.className = 'mec-tag ' + m.status;
    tag.textContent = STATUS_LABEL[m.status] + (m.season ? ' · ' + m.season : '');
    head.appendChild(tag);
    card.appendChild(head);

    const desc = document.createElement('p');
    desc.className = 'mec-desc';
    desc.textContent = m.desc;
    card.appendChild(desc);

    const stats = document.createElement('div');
    stats.className = 'mec-stats';
    stats.textContent = '相关卡 ' + m.count + ' 张' + (m.baseVersion ? ' · 本季新增 ' + m.newCount + ' 张' : '');
    card.appendChild(stats);

    const links = document.createElement('div');
    links.className = 'mec-cards';
    for (const c of m.cards.slice(0, 10)) {
      const a = document.createElement('a');
      a.textContent = c.name;
      a.onclick = () => { location.href = '/?version=' + state.data.version + '&q=' + encodeURIComponent(c.name); };
      links.appendChild(a);
    }
    if (m.count > 10) {
      const more = document.createElement('a');
      more.textContent = '查看全部 ' + m.count + ' 张 →';
      more.onclick = () => { location.href = '/?version=' + state.data.version + '&q=' + encodeURIComponent(m.aliases[0] || m.name); };
      links.appendChild(more);
    }
    card.appendChild(links);
    grid.appendChild(card);
  }
}

init().catch((e) => {
  document.body.insertAdjacentHTML('beforeend', '<pre style="color:#f66;padding:20px">' + e.message + '</pre>');
});
