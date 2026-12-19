/* page-music.js : THE PLAYER (and the library browser). Its red button goes back to the desktop (the LOOP); its green button opens Now Playing.
 *
 * With the library server on, this shows the owner's whole library (about 10,000 songs): search, Songs / Artists / Albums, a queue and
 * "Sounds like this". With no server it shows the small demo list from music/tracks.json, in the same window.
 *
 * HOW 10,000 ROWS STAY SMOOTH: a VIRTUAL LIST. The scrolling box has an empty "spacer" as tall as all the rows would be, but only the
 * ~20 rows you can actually see exist as DOM nodes; when you scroll they are moved (translateY) and re-filled with the next songs. */
(async function () {
  'use strict';
  const G = AeroGlass, C = AeroChrome, A = AeroAudio, $ = s => document.querySelector(s);
  const win = $('#player');
  const stageP = AeroStage.start({ mode: 'player', fishCount: 14, audio: true, pointerMode: 'curious', bigWindow: true, onClick(x, y, s) { if (!s.popAt(x, y)) s.spawnBubbles(x, y, 4, 24, 0.8); } });
  C.menubar({
    app: 'Music', appMenu: C.menus.app('Music'),
    menus: [
      { label: 'File', items: [{ label: 'Close Window', href: 'index.html', key: '⌘W' }] },
      { label: 'Controls', items: [{ label: 'Play / Pause', key: 'space', action: () => A.toggle() }, { label: 'Next', action: () => A.next() }, { label: 'Previous', action: () => A.prev() }, { label: 'Shuffle', action: () => A.setShuffle(!A.shuffle) }, { label: 'Repeat', action: () => A.cycleRepeat() }, { sep: 1 }, { label: 'Now Playing (full screen)', href: 'nowplaying.html' }] },
      { label: 'Go', items: C.menus.go('music') },
      { label: 'Window', items: [{ label: 'Shrink / Expand', action: () => toggleMini() }] },
    ],
  });
  const place = () => G.place(win, Math.max(8, (innerWidth - win.offsetWidth) / 2), Math.max(36, (innerHeight - win.offsetHeight) / 2 + 12));
  place(); addEventListener('resize', place);
  G.draggable(win, '.win-bar');
  G.lens(win, { like: 'pill', blur: 0.9, saturate: 1.25, brightness: 1.05 });
  function toggleMini() { win.classList.toggle('mini'); place(); }
  $('#mini').addEventListener('click', toggleMini);

  const picks = await AeroPicks.load();
  $('#vstatus').textContent = 'Loading library…';
  await A.init();
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  if (!A.tracks.length) { win.classList.add('is-empty'); return; }
  $('#srcbadge').textContent = A.mode === 'library' ? 'Library · ' + A.tracks.length.toLocaleString() + ' songs' : 'Demo';
  $('#srcbadge').classList.toggle('lib', A.mode === 'library');
  $('#foot').innerHTML = A.mode === 'library' ? 'Streaming from <code>' + esc(A.base) + '</code> · nothing is copied into the site' : 'Demo list. Add songs in <code>music/tracks.json</code>, or run the library server.';

  /* ---------- data: sort once, index once ---------- */
  const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  const songsAll = A.tracks.slice().sort((x, y) => cmp(x.albumArtist.toLowerCase(), y.albumArtist.toLowerCase()) || cmp(x.album.toLowerCase(), y.album.toLowerCase()) || (x.disc - y.disc) || (x.track - y.track) || cmp(x.title.toLowerCase(), y.title.toLowerCase()));
  for (const t of songsAll) t._h = (t.title + ' ' + t.artist + ' ' + t.album + ' ' + t.genre + ' ' + t.year).toLowerCase();
  const artistMap = new Map(), albumMap = new Map();
  for (const t of songsAll) {
    const ak = t.albumArtist || '(unknown)'; let a = artistMap.get(ak); if (!a) { a = { name: ak, songs: [], albums: new Set(), _h: ak.toLowerCase() }; artistMap.set(ak, a); } a.songs.push(t); a.albums.add(t.album_id || t.album);
    const bk = t.album_id || (ak + '|' + t.album); let b = albumMap.get(bk); if (!b) { b = { key: bk, title: t.album || '(no album)', artist: ak, year: t.year, art: t.art, songs: [], _h: ((t.album || '') + ' ' + ak).toLowerCase() }; albumMap.set(bk, b); } b.songs.push(t); if (!b.art && t.art) b.art = t.art;
  }
  const artistsAll = [...artistMap.values()].sort((x, y) => cmp(x._h, y._h)), albumsAll = [...albumMap.values()].sort((x, y) => cmp(x._h, y._h));

  /* ---------- the virtual list ---------- */
  class VList {
    constructor(el, rowH, render, isGrid) {
      this.el = el; this.rowH = rowH; this.render = render; this.items = []; this.pool = []; this.force = true;
      this.inner = document.createElement('div'); this.inner.className = 'vinner'; el.appendChild(this.inner);
      el.addEventListener('scroll', () => this.sched(), { passive: true }); new ResizeObserver(() => { this.force = true; this.sched(); }).observe(el);
    }
    setItems(items, keep) { this.items = items; this.inner.style.height = items.length * this.rowH + 'px'; if (!keep) this.el.scrollTop = 0; this.force = true; this.update(); }
    sched() { if (this._raf) return; this._raf = requestAnimationFrame(() => { this._raf = 0; this.update(); }); }
    refresh() { this.force = true; this.update(); }
    update() {
      const h = this.el.clientHeight || 400, st = this.el.scrollTop, first = Math.max(0, Math.floor(st / this.rowH) - 3), count = Math.ceil(h / this.rowH) + 7;
      while (this.pool.length < count) { const n = document.createElement('div'); n.className = 'vrow'; n.style.height = this.rowH + 'px'; this.inner.appendChild(n); this.pool.push(n); }
      const P = this.pool.length; for (const n of this.pool) n._used = false;
      for (let i = first; i < Math.min(this.items.length, first + count); i++) {
        const n = this.pool[i % P]; n._used = true; n.style.display = ''; n.style.transform = 'translateY(' + i * this.rowH + 'px)';
        if (n._i !== i || n._it !== this.items[i] || this.force) { n._i = i; n._it = this.items[i]; this.render(n, this.items[i], i); }
      }
      for (const n of this.pool) if (!n._used) { n.style.display = 'none'; n._i = -1; }
      this.force = false;
    }
    ensureVisible(i) { const t = i * this.rowH, h = this.el.clientHeight; if (t < this.el.scrollTop) this.el.scrollTop = t; else if (t + this.rowH > this.el.scrollTop + h) this.el.scrollTop = t + this.rowH - h; }
  }

  /* ---------- state of the browser ---------- */
  const S = { view: 'songs', q: '', artist: null, album: null, songs: songsAll, sel: -1 };
  const songsEl = $('#vlist'), gridEl = $('#agrid');
  const playingId = () => { const t = A.current(); return t ? t.id : null; };
  /* rows are built once and then only their text and classes change, so a click never replaces the element under the pointer (a double-click needs it to stay) */
  const songList = new VList(songsEl, 46, (n, it, i) => {
    if (n._kind !== S.view) {
      n._kind = S.view;
      n.innerHTML = S.view === 'artists' ? '<span class="n"></span><span class="t"><b></b><span></span></span><button class="mini-play" data-act="play" aria-label="Play artist">▶</button>'
        : '<span class="n"></span><span class="t"><b></b><span></span></span><span class="al"></span><span class="d"></span>';
      n._c = [...n.querySelectorAll('span.n, .t b, .t span, .al, .d')];
    }
    const c = n._c;
    if (S.view === 'artists') {
      n.className = 'vrow artist'; c[1].textContent = it.name; c[2].textContent = it.songs.length.toLocaleString() + ' songs · ' + it.albums.size + ' albums';
    } else {
      const on = it.id === playingId(), cur = i === S.sel;
      n.className = 'vrow song' + (on ? ' on' : '') + (cur ? ' sel' : '');
      c[0].textContent = on ? '' : (it.track || i + 1); c[0].className = 'n' + (on ? ' eqn' : '');
      c[1].textContent = it.title; c[2].textContent = it.artist; c[3].textContent = it.album; c[4].textContent = it.duration ? A.fmt(it.duration) : '';
    }
  });
  const cell = { w: 150, h: 196 };
  const albumGrid = new VList(gridEl, cell.h, (n, row) => {
    n.className = 'vrow arow'; n.style.setProperty('--c', row.cols);
    n.innerHTML = row.items.map(al => '<div class="alb" data-k="' + esc(al.key) + '"><div class="alb-art" style="--h:' + (hue(al.key + al.title)) + '">' + (al.art ? '<img loading="lazy" decoding="async" alt="" src="' + esc(al.art) + '" onerror="this.remove()">' : '') + '<span class="ph">' + esc(initials(al.title)) + '</span><button class="mini-play" data-act="play" aria-label="Play album">▶</button></div><b>' + esc(al.title) + '</b><span>' + esc(al.artist) + '</span></div>').join('');
  });
  function hue(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h % 360; }
  const initials = t => t.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  const rowsOfAlbums = list => { const cols = Math.max(2, Math.floor((gridEl.clientWidth - 8) / cell.w)), rows = []; for (let i = 0; i < list.length; i += cols) rows.push({ cols, items: list.slice(i, i + cols) }); return rows; };

  const toks = q => q.toLowerCase().split(/\s+/).filter(Boolean);
  function apply(keepScroll) {
    const t0 = performance.now(), k = toks(S.q);
    let list;
    if (S.view === 'songs') {
      list = songsAll; if (S.artist) list = list.filter(t => t.albumArtist === S.artist); if (S.album) list = list.filter(t => (t.album_id || (t.albumArtist + '|' + t.album)) === S.album);
      if (k.length) list = list.filter(t => k.every(w => t._h.includes(w)));
      S.songs = list; S.sel = Math.min(S.sel, list.length - 1); songsEl.hidden = false; gridEl.hidden = true; songList.setItems(list, keepScroll);
      $('#vstatus').textContent = list.length.toLocaleString() + ' song' + (list.length === 1 ? '' : 's') + (S.q || S.artist || S.album ? ' found' : '');
    } else if (S.view === 'artists') {
      list = k.length ? artistsAll.filter(a => k.every(w => a._h.includes(w))) : artistsAll;
      S.artists = list; songsEl.hidden = false; gridEl.hidden = true; songList.setItems(list, keepScroll); $('#vstatus').textContent = list.length.toLocaleString() + ' artists';
    } else {
      list = k.length ? albumsAll.filter(a => k.every(w => a._h.includes(w))) : albumsAll;
      S.albums = list; songsEl.hidden = true; gridEl.hidden = false; albumGrid.setItems(rowsOfAlbums(list), keepScroll); $('#vstatus').textContent = list.length.toLocaleString() + ' albums';
    }
    chips(); S.lastMs = performance.now() - t0; window.__lib.lastSearchMs = S.lastMs;
  }
  function chips() {
    const c = [];
    if (S.artist) c.push('<button data-x="artist">Artist: ' + esc(S.artist) + ' ✕</button>'); if (S.album) { const al = albumMap.get(S.album); c.push('<button data-x="album">Album: ' + esc(al ? al.title : '') + ' ✕</button>'); }
    $('#chips').innerHTML = c.join('');
  }
  $('#chips').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S[b.dataset.x] = null; apply(); });
  let qt = 0; $('#q').addEventListener('input', e => { S.q = e.target.value; clearTimeout(qt); qt = setTimeout(() => apply(), 50); });
  $('#views').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; setView(b.dataset.v); });
  function setView(v) { S.view = v; [...$('#views').children].forEach(x => x.classList.toggle('on', x.dataset.v === v)); songsEl.setAttribute('aria-label', v === 'artists' ? 'Artists' : 'Songs'); apply(); }

  /* clicking and double-clicking */
  const songAt = n => S.songs[n._i];
  songsEl.addEventListener('click', e => {
    const n = e.target.closest('.vrow'); if (!n) return;
    if (S.view === 'artists') { const a = S.artists[n._i]; if (e.target.closest('[data-act=play]')) { A.playList(a.songs, 0); return; } S.artist = a.name; S.album = null; S.q = ''; $('#q').value = ''; setView('songs'); return; }
    S.sel = n._i; songList.refresh();
  });
  songsEl.addEventListener('dblclick', e => { const n = e.target.closest('.vrow.song'); if (n) A.playList(S.songs, n._i); });
  songsEl.addEventListener('keydown', e => {
    if (S.view !== 'songs') { if (e.key === 'Enter' && S.sel >= 0 && S.artists) { const a = S.artists[S.sel]; if (a) A.playList(a.songs, 0); } return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); S.sel = Math.max(0, Math.min(S.songs.length - 1, (S.sel < 0 ? 0 : S.sel + (e.key === 'ArrowDown' ? 1 : -1)))); songList.ensureVisible(S.sel); songList.refresh(); }
    if (e.key === 'Enter' && S.sel >= 0) { e.preventDefault(); A.playList(S.songs, S.sel); }
  });
  gridEl.addEventListener('click', e => {
    const c = e.target.closest('.alb'); if (!c) return; const al = albumMap.get(c.dataset.k); if (!al) return;
    if (e.target.closest('[data-act=play]')) { A.playList(al.songs, 0); return; }
    S.album = al.key; S.artist = null; S.q = ''; $('#q').value = ''; setView('songs');
  });
  addEventListener('resize', () => { if (S.view === 'albums') albumGrid.setItems(rowsOfAlbums(S.albums || albumsAll), true); });
  new ResizeObserver(() => { if (S.view === 'albums' && !gridEl.hidden) albumGrid.setItems(rowsOfAlbums(S.albums || albumsAll), true); }).observe(gridEl);

  /* ---------- the cover, the transport ---------- */
  async function showTrack() {
    const t = A.current(); if (!t) return;
    $('#ttl').textContent = t.title || 'Untitled'; $('#art').textContent = [t.artist, t.album].filter(Boolean).join(' · ');
    songList.refresh();
    await AeroCollage.cover($('#cover'), $('#coverimg'), t, picks, 600, A);
    sideRender();
  }
  const playBtn = $('#play'), path = playBtn.querySelector('path');
  const sync = () => {
    path.setAttribute('d', A.audio.paused ? 'M8 5v14l11-7z' : 'M6 5h4v14H6zM14 5h4v14h-4z'); playBtn.setAttribute('aria-label', A.audio.paused ? 'Play' : 'Pause');
    $('#shuf').classList.toggle('on', A.shuffle); $('#shuf').setAttribute('aria-pressed', A.shuffle);
    $('#rep').classList.toggle('on', A.repeat !== 'off'); $('#rep').classList.toggle('one', A.repeat === 'one'); $('#rep').setAttribute('aria-label', 'Repeat: ' + A.repeat);
  };
  playBtn.addEventListener('click', () => A.toggle()); $('#next').addEventListener('click', () => A.next()); $('#prev').addEventListener('click', () => A.prev());
  $('#shuf').addEventListener('click', () => A.setShuffle(!A.shuffle)); $('#rep').addEventListener('click', () => A.cycleRepeat());
  A.on('state', sync); A.on('track', showTrack); A.on('queue', () => sideRender()); sync(); showTrack();
  A.on('time', t => {
    const d = A.audio.duration || 0; $('#t1').textContent = A.fmt(t); $('#t2').textContent = d ? '-' + A.fmt(d - t) : '0:00';
    $('#seek').style.setProperty('--p', d ? (t / d).toFixed(4) : 0); $('#seek').setAttribute('aria-valuenow', d ? Math.round(t / d * 100) : 0);
  });
  function slider(el, get, set) {
    let on = false;
    const at = e => { const r = el.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
    el.addEventListener('pointerdown', e => { on = true; el.setPointerCapture(e.pointerId); set(at(e)); });
    el.addEventListener('pointermove', e => { if (on) set(at(e)); });
    el.addEventListener('pointerup', () => { on = false; });
    el.addEventListener('keydown', e => { const k = e.key === 'ArrowRight' ? 0.05 : e.key === 'ArrowLeft' ? -0.05 : 0; if (k) { set(Math.max(0, Math.min(1, get() + k))); e.preventDefault(); } });
  }
  slider($('#seek'), () => (A.audio.currentTime / (A.audio.duration || 1)), f => { if (A.audio.duration) A.seek(f * A.audio.duration); });
  slider($('#vol'), () => A.audio.volume, f => { A.setVolume(f); $('#vol').style.setProperty('--p', f); $('#vol').setAttribute('aria-valuenow', Math.round(f * 100)); });
  $('#vol').style.setProperty('--p', A.audio.volume);
  addEventListener('keydown', e => { if (e.target.closest('input,[role=slider],.vlist')) return; if (e.code === 'Space') { e.preventDefault(); A.toggle(); } if (e.key === 'ArrowRight') A.next(); if (e.key === 'ArrowLeft') A.prev(); });

  /* ---------- the side list: Up Next / Sounds like this ---------- */
  let side = 'next', simToken = 0;
  $('#sidetabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; side = b.dataset.s; [...$('#sidetabs').children].forEach(x => x.classList.toggle('on', x === b)); sideRender(); });
  const rowHTML = (t, extra) => '<li class="srow" tabindex="0"><span class="t"><b>' + esc(t.title) + '</b><span>' + esc(t.artist) + '</span></span>' + (extra || '') + '</li>';
  async function sideRender() {
    const list = $('#sidelist'), cur = A.current();
    if (side === 'next') {
      const q = A.queue.slice(A.pos + 1, A.pos + 61);
      list.innerHTML = '<li class="shead">' + (A.queue.length - A.pos - 1).toLocaleString() + ' up next' + (A.shuffle ? ' · shuffled' : '') + '</li>' + (q.length ? q.map(t => rowHTML(t, '<span class="d">' + (t.duration ? A.fmt(t.duration) : '') + '</span>')).join('') : '<li class="sempty">Nothing queued. Double-click a song.</li>');
      [...list.querySelectorAll('.srow')].forEach((li, i) => { li.onclick = () => A.jump(A.pos + 1 + i); });
    } else {
      if (A.mode !== 'library') { list.innerHTML = '<li class="sempty">"Sounds like this" needs the library server.</li>'; return; }
      const tok = ++simToken; list.innerHTML = '<li class="sempty">Listening for matches…</li>';
      const sim = await A.similar(cur); if (tok !== simToken || side !== 'similar') return;
      list.innerHTML = sim.length ? '<li class="shead">Sounds like “' + esc(cur ? cur.title : '') + '”</li>' + sim.map(x => rowHTML(x.t, '<span class="sim"><i style="width:' + Math.round(x.s * 100) + '%"></i></span>')).join('') : '<li class="sempty">No matches.</li>';
      [...list.querySelectorAll('.srow')].forEach((li, i) => { li.onclick = () => A.playList(sim.map(x => x.t), i); });
    }
  }

  /* ---------- the spectrum strip ---------- */
  const viz = $('#viz'), vg = viz.getContext('2d'), peaks = new Float32Array(36);
  (function loop() {
    const w = viz.width, h = viz.height; vg.clearRect(0, 0, w, h);
    const f = A.freq(), N = 36, bw = w / N, playing = !A.audio.paused;
    for (let i = 0; i < N; i++) {
      const lo = Math.floor(Math.pow(i / N, 1.7) * 160) + 1, hi = Math.max(lo + 1, Math.floor(Math.pow((i + 1) / N, 1.7) * 160) + 1);
      let s = 0; for (let k = lo; k < hi; k++) s += f[k] || 0; s = playing ? s / (hi - lo) / 255 : 0;
      const v = Math.min(1, Math.pow(s, 0.9) * 1.25), bh = Math.max(4, v * (h - 18)); peaks[i] = Math.max(peaks[i] - 0.012, v);
      const x = i * bw + 3, y = h - bh, gr = vg.createLinearGradient(0, y, 0, h); gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(0.5, 'rgba(160,225,255,.75)'); gr.addColorStop(1, 'rgba(40,150,235,.55)');
      vg.fillStyle = gr; vg.beginPath(); vg.roundRect ? vg.roundRect(x, y, bw - 6, bh, 6) : vg.rect(x, y, bw - 6, bh); vg.fill();
      const py = h - peaks[i] * (h - 18) - 8; vg.fillStyle = 'rgba(255,255,255,.9)'; vg.beginPath(); vg.arc(x + (bw - 6) / 2, py, 3.2, 0, 6.3); vg.fill();
    }
    requestAnimationFrame(loop);
  })();

  /* while a list scrolls, hold the sea still: nothing changes behind the glass, so the browser recomputes nothing */
  [songsEl, gridEl, $('#sidelist')].forEach(el => el.addEventListener('scroll', () => AeroStage.hold(220), { passive: true }));
  window.__lib = { mode: A.mode, count: A.tracks.length, S, songList, albumGrid, lastSearchMs: 0, setView, apply };
  apply();
  const scene = await stageP; window.__aero = { scene, stats: AeroStage.stats, quality: AeroStage.quality };
})();
