function ensureFloatNav() {
  if (document.getElementById('floatNav')) return;
  const box = document.createElement('div');
  box.className = 'float-nav';
  box.id = 'floatNav';
  const isHome = location.pathname === '/' || location.pathname === '/index.html';
  const iconBack = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>';
  const iconUp = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 15l-6-6-6 6"/></svg>';
  box.innerHTML = (isHome ? '' : '<button id="backPageBtn" class="float-btn" title="返回上一页" aria-label="返回上一页">' + iconBack + '</button>') +
    '<button id="toTopBtn" class="float-btn" title="回到顶部" aria-label="回到顶部">' + iconUp + '</button>';
  document.body.appendChild(box);
  const top = box.querySelector('#toTopBtn');
  if (top) top.onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });
  const back = box.querySelector('#backPageBtn');
  if (back) back.onclick = () => { if (history.length > 1) history.back(); else location.href = '/'; };
}
ensureFloatNav();

const tcWin = window.tcWin;
if (tcWin) {
  document.body.classList.add('electron-shell');
  const host = document.querySelector('.topbar') || document.querySelector('header');
  if (host) {
    const box = document.createElement('div');
    box.className = 'win-controls';
    box.innerHTML = '<button class="win-btn" data-act="min" title="最小化">—</button>' +
      '<button class="win-btn" data-act="max" title="最大化">□</button>' +
      '<button class="win-btn win-close" data-act="close" title="关闭">✕</button>';
    document.body.appendChild(box);
    const maxBtn = box.querySelector('[data-act="max"]');
    box.addEventListener('click', (e) => {
      const btn = e.target.closest('.win-btn');
      if (!btn) return;
      if (btn.dataset.act === 'min') tcWin.minimize();
      else if (btn.dataset.act === 'max') tcWin.toggleMax();
      else if (btn.dataset.act === 'close') tcWin.close();
    });
    tcWin.onState((state) => {
      const maximized = Boolean(state && state.maximized);
      maxBtn.textContent = maximized ? '❐' : '□';
      maxBtn.title = maximized ? '还原（再点一次恢复原大小）' : '最大化';
    });
    host.addEventListener('dblclick', (e) => {
      if (e.target.closest('button, input, select, a, .win-controls')) return;
      tcWin.toggleMax();
    });
  }
}
