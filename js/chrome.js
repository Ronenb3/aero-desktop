/* chrome.js : the parts of the interface every page shares.
 *   - the Aqua menu bar with drop-down menus (each page says which menus and links it has)
 *   - page transitions (a quick fade so moving between the HTML pages feels like moving between windows)
 *   - the dock, with icon magnification when the pointer slides over it
 *   - a small "now playing" capsule when music is going
 * The site is a labyrinth of separate .html files; links are ordinary <a href> links, this file only adds the fade. */
(function () {
  'use strict';
  const C = {};
  const $ = (s, r) => (r || document).querySelector(s);

  /* ---------- page transition ---------- */
  document.documentElement.classList.add('entering');
  addEventListener('pageshow', () => { document.documentElement.classList.remove('leaving'); setTimeout(() => document.documentElement.classList.remove('entering'), 500); });
  C.go = function (href, delay) {
    document.documentElement.classList.add('leaving');
    setTimeout(() => { location.href = href; }, delay == null ? 240 : delay);
  };
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href]');
    if (!a || a.target === '_blank' || e.metaKey || e.ctrlKey || e.shiftKey || e.defaultPrevented) return;
    const h = a.getAttribute('href');
    if (!h || h[0] === '#' || /^(mailto|tel|https?):/i.test(h)) return;
    if (a.hasAttribute('data-bounce')) return;       // the dock does its own animation first
    e.preventDefault(); C.go(h);
  });

  /* ---------- menu bar ---------- */
  const SHELL = '<svg class="mb-logo" viewBox="0 0 24 24" aria-hidden="true"><defs><radialGradient id="mbg" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#9fe0ff"/><stop offset="1" stop-color="#1a7fe0"/></radialGradient></defs><circle cx="12" cy="12" r="9.5" fill="url(#mbg)" stroke="#0f5aa8" stroke-width=".8"/><ellipse cx="9" cy="8" rx="4" ry="2.2" fill="#fff" opacity=".9" transform="rotate(-25 9 8)"/></svg>';
  /* cfg: { app:'Music', menus:[ {label:'File', items:[ {label, href|action|disabled|sep} ]} ] } */
  C.menubar = function (cfg) {
    const nav = document.createElement('nav'); nav.className = 'menubar'; nav.setAttribute('aria-label', 'Menu bar');
    let html = '<a class="mb-logo-link" href="index.html" aria-label="Desktop" title="Desktop">' + SHELL + '</a><span class="mb-item mb-app" data-menu="-1">' + cfg.app + '</span>';
    cfg.menus.forEach((m, i) => { html += '<span class="mb-item mb-opt" data-menu="' + i + '" tabindex="0" role="button" aria-haspopup="true">' + m.label + '</span>'; });
    html += '<span class="mb-spacer"></span><span class="mb-item mb-clock" id="clock"></span>';
    nav.innerHTML = html; document.body.prepend(nav);
    const drop = document.createElement('div'); drop.className = 'mb-drop'; drop.hidden = true; document.body.appendChild(drop);
    let openIdx = null;
    function close() { drop.hidden = true; nav.querySelectorAll('.open').forEach(x => x.classList.remove('open')); openIdx = null; }
    function open(el, idx) {
      const m = idx === -1 ? cfg.appMenu : cfg.menus[idx]; if (!m) return;
      close(); openIdx = idx; el.classList.add('open');
      drop.innerHTML = (m.items || m).map((it, k) => it.sep ? '<hr>' : '<a class="mb-di' + (it.disabled ? ' off' : '') + '" role="menuitem" data-k="' + k + '"' + (it.href && !it.disabled ? ' href="' + it.href + '"' : '') + '><span>' + it.label + '</span><kbd>' + (it.key || '') + '</kbd></a>').join('');
      const r = el.getBoundingClientRect(); drop.style.left = r.left + 'px'; drop.hidden = false;
      drop.querySelectorAll('.mb-di:not(.off)').forEach(a => a.addEventListener('click', ev => { const it = (m.items || m)[+a.dataset.k]; if (it.action) { ev.preventDefault(); close(); it.action(); } else close(); }));
    }
    nav.querySelectorAll('.mb-item[data-menu]').forEach(el => {
      const idx = +el.dataset.menu;
      el.addEventListener('click', e => { e.stopPropagation(); openIdx === idx ? close() : open(el, idx); });
      el.addEventListener('mouseenter', () => { if (openIdx !== null) open(el, idx); });
      el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(el, idx); } if (e.key === 'Escape') close(); });
    });
    document.addEventListener('click', close); addEventListener('blur', close);
    AeroGlass.clock('#clock');
    return nav;
  };
  C.menus = {
    app: (self) => [{ label: 'About This Mac', href: 'about.html' }, { sep: 1 }, { label: 'Desktop', href: 'index.html' }, { label: 'Quit ' + self, href: 'index.html', key: '⌘Q' }],
    go: (here) => [
      { label: 'Desktop', href: 'index.html', disabled: here === 'desktop' }, { label: 'Music', href: 'music.html', disabled: here === 'music' },
      { label: 'Aquarium', href: 'aquarium.html', disabled: here === 'aquarium' }, { label: 'Now Playing', href: 'nowplaying.html', disabled: here === 'nowplaying' },
      { sep: 1 }, { label: 'About This Mac', href: 'about.html', disabled: here === 'about' }, { label: 'Trash', href: 'trash.html' }],
  };

  /* ---------- dock ---------- */
  C.dock = function (items, picks) {
    const dock = document.createElement('nav'); dock.className = 'lg lg-glass dock'; dock.setAttribute('aria-label', 'Dock');
    dock.innerHTML = '<div class="dock-row">' + items.map(it => it.sep ? '<span class="dock-sep"></span>' : '<a class="dock-item" href="' + it.href + '" data-bounce data-label="' + it.label + '" style="--h:' + it.hue + '"><span class="di-tile">' + (it.img ? '<img alt="" src="' + it.img + '">' : it.svg || '') + '</span></a>').join('') + '</div>';
    document.body.appendChild(dock);
    const els = [...dock.querySelectorAll('.dock-item')];
    function mag(clientX) {
      // each icon grows by a bell curve of its distance from the pointer; neighbours slide apart so nothing overlaps
      const sc = els.map(el => { const r = el.getBoundingClientRect(), d = clientX == null ? 999 : Math.abs(clientX - (r.left + r.width / 2) + (parseFloat(el.dataset.tx) || 0)); return 1 + 0.62 * Math.exp(-Math.pow(d / 84, 2)); });
      const extra = sc.map(v => (v - 1) * 66), total = extra.reduce((a, b) => a + b, 0);
      let left = 0;
      els.forEach((el, i) => { const tx = left + extra[i] / 2 - total / 2; left += extra[i]; el.dataset.tx = tx.toFixed(1); el.style.setProperty('--s', sc[i].toFixed(3)); el.style.setProperty('--tx', tx.toFixed(1) + 'px'); });
    }
    dock.addEventListener('pointermove', e => mag(e.clientX)); dock.addEventListener('pointerleave', () => mag(null));
    els.forEach(el => el.addEventListener('click', e => {
      if (e.metaKey || e.ctrlKey) return;
      e.preventDefault(); el.classList.add('bounce'); setTimeout(() => C.go(el.getAttribute('href'), 0), 520);
    }));
    mag(null);
    dock.style.pointerEvents = 'auto';
    return dock;
  };
  /* pick pictures for the dock icons: a pick may say "dock": "music" | "about" | "trash" | "aquarium"; otherwise by position */
  C.dockImages = function (picks) {
    const out = {}, byTag = k => (picks.all || []).find(p => String((p.raw && (p.raw.dock || p.raw.icon || p.raw.for)) || '').toLowerCase() === k);
    for (const k of ['aquarium', 'music', 'about', 'trash']) { const t = byTag(k); if (t) out[k] = t.url; }
    const fish = picks.fish[0], c = picks.cutout;
    out.aquarium = out.aquarium || (fish && fish.url) || null;
    out.music = out.music || (c[0] && c[0].url) || null;
    out.about = out.about || (c[1] && c[1].url) || (c[0] && c[0].url) || null;
    out.trash = out.trash || (c[2] && c[2].url) || (c[1] && c[1].url) || null;
    return out;
  };

  /* ---------- the small now-playing capsule ---------- */
  C.pill = async function () {
    if (!window.AeroAudio) return;
    await AeroAudio.init(); if (!AeroAudio.tracks.length) return;
    const el = document.createElement('div'); el.className = 'lg lg-glass pill-ui'; el.style.cssText = '--r:999px';
    el.innerHTML = '<div class="lg-body"><a class="pill-t" href="music.html"><b></b><i></i></a><button class="pill-b" aria-label="Play or pause"></button></div>';
    document.body.appendChild(el);
    const t = $('b', el), a = $('i', el), b = $('button', el);
    const icon = playing => '<svg viewBox="0 0 24 24"><path d="' + (playing ? 'M6 5h4v14H6zM14 5h4v14h-4z' : 'M8 5v14l11-7z') + '"/></svg>';
    const sync = () => { const tr = AeroAudio.current(); t.textContent = tr ? tr.title : ''; a.textContent = tr ? tr.artist || '' : ''; b.innerHTML = icon(!AeroAudio.audio.paused); el.classList.toggle('on', !AeroAudio.audio.paused || AeroAudio.blocked); };
    AeroAudio.on('state', sync); AeroAudio.on('track', sync); AeroAudio.on('blocked', () => { b.innerHTML = icon(false); el.classList.add('on'); });
    b.addEventListener('click', () => AeroAudio.toggle());
    sync(); return el;
  };
  window.AeroChrome = C;
})();
