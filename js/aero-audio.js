/* aero-audio.js : the one music player shared by every page.
 *
 * WHERE THE SONGS COME FROM
 *   1. the LIBRARY SERVER: a small local server that streams the owner's whole library (it never copies songs into the site).
 *      Default http://127.0.0.1:18475, or  ?lib=URL  on any page (remembered for the tab). It answers
 *        GET /library.json   {root_name, count, tracks:[{id,title,artist,album_artist,album,album_id,year,genre,duration,track,disc,codec,ext,art}]}
 *        GET /audio/<id>     the file (Range requests, CORS open)        GET /art/<album_id>   a jpg or 404
 *        GET /similar/<id>   {id, similar:[[id, similarity], ...]}
 *      ?lib=off skips it. If it does not answer (the professor's copy), we fall back to...
 *   2. music/tracks.json, the demo list ([{title, artist, file, cover}]).
 * HOW IT PLAYS
 *   - one <audio crossOrigin="anonymous"> plays; the Web Audio AnalyserNode (an FFT) listens, so the visualiser keeps working
 *     with the library's files (that is why the server sends Access-Control-Allow-Origin).
 *   - a QUEUE (array of track objects) + a position. Shuffle and repeat are just rules for building and walking the queue.
 *   - state (track, time, playing, volume, shuffle, repeat, queue ids) is saved in localStorage so the song carries on across pages.
 */
(function () {
  'use strict';
  const A = { tracks: [], byId: new Map(), queue: [], pos: 0, shuffle: false, repeat: 'off', ready: false, blocked: false, mode: 'demo', base: '', listeners: {}, smooth: { bass: 0, mid: 0, treble: 0, level: 0 } };
  const KEY = 'aero.player.v2', DEFAULT_LIB = 'http://127.0.0.1:18475', KEYSTORE = 'aero.libkey';
  /* THE LIBRARY KEY. The library server answers 403 to any request without its secret key. The key arrives once as ?key=... in the address,
     is remembered in localStorage (aero.libkey) and is then REMOVED from the address bar, so it is not left in the URL or in history.
     Every request to the library carries it (?key= on /library.json, /audio/<id>, /art/<album>, /similar/<id>). A 403 means "locked": we fall back to the demo quietly. */
  (function consumeKey() {
    try {
      const u = new URL(location.href), k = u.searchParams.get('key');
      if (k) { localStorage.setItem(KEYSTORE, k); sessionStorage.removeItem('aero.lib.down'); u.searchParams.delete('key'); history.replaceState(null, '', u.pathname + (u.search || '') + u.hash); }
    } catch (e) {}
  })();
  const getKey = () => { try { return localStorage.getItem(KEYSTORE) || ''; } catch (e) { return ''; } };
  const withKey = url => { const k = getKey(); return k ? url + (url.indexOf('?') >= 0 ? '&' : '?') + 'key=' + encodeURIComponent(k) : url; };
  const audio = new Audio(); audio.preload = 'auto'; audio.crossOrigin = 'anonymous';
  A.audio = audio;
  let ctx = null, analyser = null, freq = null, wave = null, src = null;

  A.on = (ev, fn) => { (A.listeners[ev] = A.listeners[ev] || []).push(fn); };
  const emit = (ev, d) => (A.listeners[ev] || []).forEach(f => { try { f(d); } catch (e) { console.error(e); } });
  const ss = { get: k => { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) {} } };

  function save() {
    const t = A.current(); if (!t) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ mode: A.mode, id: t.id, time: audio.currentTime || 0, playing: !audio.paused, volume: audio.volume, shuffle: A.shuffle, repeat: A.repeat,
        queue: A.queue.slice(Math.max(0, A.pos - 5), A.pos + 295).map(x => x.id), at: Date.now() }));
    } catch (e) {}
  }
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }

  function graph() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    analyser = ctx.createAnalyser(); analyser.fftSize = 1024; analyser.smoothingTimeConstant = 0.72;
    freq = new Uint8Array(analyser.frequencyBinCount); wave = new Uint8Array(analyser.fftSize);
    src = ctx.createMediaElementSource(audio); src.connect(analyser); analyser.connect(ctx.destination);
  }
  const NONE = new Uint8Array(512), NONEW = new Uint8Array(1024).fill(128);
  A.freq = () => { if (!analyser) return NONE; analyser.getByteFrequencyData(freq); return freq; };
  A.waveform = () => { if (!analyser) return NONEW; analyser.getByteTimeDomainData(wave); return wave; };
  /* bass / mid / treble / level, each 0..1, eased. Bin width = sampleRate / fftSize (about 43 Hz). */
  A.level = function () {
    const s = A.smooth;
    if (!analyser || audio.paused) { for (const k in s) s[k] *= 0.92; return s; }
    const f = A.freq(), bw = ctx.sampleRate / analyser.fftSize;
    const band = (lo, hi) => { let a = Math.floor(lo / bw), b = Math.max(a + 1, Math.floor(hi / bw)), sum = 0; for (let i = a; i < b; i++) sum += f[i]; return sum / (b - a) / 255; };
    const bass = band(30, 170), mid = band(170, 2200), treble = band(2200, 9000), k = 0.35;
    s.bass += (Math.min(1, bass * 1.05) - s.bass) * k; s.mid += (Math.min(1, mid * 1.5) - s.mid) * k; s.treble += (Math.min(1, treble * 6) - s.treble) * k;
    s.level = s.bass * 0.5 + s.mid * 0.35 + s.treble * 0.15;
    return s;
  };

  /* ---------- the library ---------- */
  function normLib(base, j) {
    const out = [];
    for (const r of (j.tracks || [])) {
      out.push({ id: String(r.id), title: r.title || 'Untitled', artist: r.artist || '', albumArtist: r.album_artist || r.artist || '', album: r.album || '', album_id: r.album_id == null ? '' : String(r.album_id),
        year: r.year || '', genre: r.genre || '', duration: r.duration || 0, track: r.track || 0, disc: r.disc || 1, codec: r.codec || '', ext: r.ext || '',
        file: withKey(base + '/audio/' + encodeURIComponent(r.id)), art: r.art ? withKey(base + r.art) : '' });
    }
    return out;
  }
  async function fetchJSON(url, ms) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms || 2500);
    try { const r = await fetch(url, { signal: ctl.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(t); }
  }
  A.libraryBase = function () {
    const q = new URLSearchParams(location.search).get('lib');
    if (q) { ss.set('aero.lib', q); return q; }
    const remembered = ss.get('aero.lib'); if (remembered) return remembered;
    // an automated browser (tests, screenshots) never probes the DEFAULT address on its own: only an explicit ?lib=URL turns the library on there
    if (navigator.webdriver) return 'off';
    return DEFAULT_LIB;
  };
  A.artFor = t => (t && (t.art || t.cover)) || '';
  A.init = async function () {
    if (A.ready) return A;
    const base = A.libraryBase().replace(/\/+$/, '');
    const down = parseInt(ss.get('aero.lib.down') || '0', 10);
    if (base !== 'off' && !(down && Date.now() - down < 60000)) {
      try {
        const t0 = performance.now(); const j = await fetchJSON(withKey(base + '/library.json'), 15000);
        A.tracks = normLib(base, j); A.base = base; A.mode = 'library'; A.rootName = j.root_name || ''; A.count = j.count || A.tracks.length; A.loadMs = performance.now() - t0;
      } catch (e) { ss.set('aero.lib.down', String(Date.now())); A.libError = String(e); A.locked = /403/.test(String(e)); }   // 403 = locked: quietly use the demo
    }
    if (A.mode !== 'library') {
      try {
        const r = await fetch('music/tracks.json', { cache: 'no-cache' }); const list = r.ok ? await r.json() : [];
        A.tracks = (Array.isArray(list) ? list : list.tracks || []).filter(t => t && t.file).map((t, i) => ({ id: 'demo' + i, title: t.title || 'Untitled', artist: t.artist || '', albumArtist: t.artist || '', album: t.album || 'Demo', album_id: '', year: '', genre: '', duration: t.duration || 0, track: i + 1, disc: 1, file: t.file, art: '', cover: t.cover || '', demo: !!t.demo }));
      } catch (e) { A.tracks = []; A.error = String(e); }
      A.mode = 'demo';
    }
    A.byId = new Map(A.tracks.map(t => [t.id, t]));
    const st = load();
    audio.volume = st && typeof st.volume === 'number' ? st.volume : 0.8;
    if (A.tracks.length) {
      A.shuffle = !!(st && st.shuffle); A.repeat = (st && st.repeat) || 'off';
      let resumed = false;
      if (st && st.mode === A.mode && A.byId.has(String(st.id))) {
        const q = (st.queue || []).map(id => A.byId.get(String(id))).filter(Boolean);
        A.queue = q.length ? q : A.tracks.slice(0, 300); A.pos = Math.max(0, A.queue.findIndex(t => t.id === String(st.id)));
        resumed = true;
      } else { A.queue = A.mode === 'demo' ? A.tracks.slice() : A.tracks.slice(0, 300); A.pos = 0; }
      audio.src = A.current().file;
      audio.addEventListener('loadedmetadata', function once() { audio.removeEventListener('loadedmetadata', once); if (resumed && st.time && st.time < (audio.duration || 1e9) - 1) audio.currentTime = st.time; emit('track', A.current()); });
      if (resumed && st.playing && Date.now() - st.at < 20000) { try { graph(); await audio.play(); } catch (e) { A.blocked = true; emit('blocked', true); } }
    }
    A.ready = true; emit('ready', A); emit('queue', A);
    return A;
  };

  /* ---------- the queue ---------- */
  A.current = () => A.queue[A.pos] || null;
  function shuffled(list, first) {
    const a = list.filter(t => t !== first);
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return first ? [first].concat(a) : a;
  }
  /* play `list` from `start`. With shuffle on, the song you chose goes first and the rest are shuffled. */
  A.playList = async function (list, start) {
    if (!list || !list.length) return;
    const first = list[start || 0];
    A.queue = A.shuffle ? shuffled(list, first) : list.slice(); A.pos = A.shuffle ? 0 : (start || 0);
    emit('queue', A); await A.load(true);
  };
  A.load = async function (autoplay) {
    const t = A.current(); if (!t) return;
    audio.src = t.file; audio.currentTime = 0; emit('track', t); emit('queue', A);
    if (autoplay !== false) await A.play(); else save();
  };
  A.setShuffle = function (on) {
    A.shuffle = !!on; const t = A.current();
    if (A.shuffle) { A.queue = shuffled(A.queue, t); A.pos = 0; }
    emit('queue', A); emit('state', A); save();
  };
  A.setRepeat = function (m) { A.repeat = m; emit('state', A); save(); };
  A.cycleRepeat = () => A.setRepeat(A.repeat === 'off' ? 'all' : A.repeat === 'all' ? 'one' : 'off');
  A.playNext = function (t) { A.queue.splice(A.pos + 1, 0, t); emit('queue', A); };       // "play next"
  A.addToQueue = function (t) { A.queue.push(t); emit('queue', A); };
  A.jump = i => { A.pos = Math.max(0, Math.min(A.queue.length - 1, i)); return A.load(true); };
  A.next = function () {
    if (!A.queue.length) return Promise.resolve();
    if (A.pos + 1 < A.queue.length) { A.pos++; return A.load(true); }
    if (A.repeat === 'all') { if (A.shuffle) A.queue = shuffled(A.queue, null); A.pos = 0; return A.load(true); }
    audio.pause(); audio.currentTime = 0; save(); emit('state', A); return Promise.resolve();
  };
  A.prev = function () {
    if (audio.currentTime > 3 || A.pos === 0) { audio.currentTime = 0; return Promise.resolve(); }
    A.pos--; return A.load(true);
  };
  A.select = (i, auto) => { A.pos = Math.max(0, Math.min(A.queue.length - 1, i)); return A.load(auto); };   // kept for older pages

  A.play = async function () {
    if (!A.current()) return;
    graph(); if (ctx && ctx.state === 'suspended') await ctx.resume();
    try { await audio.play(); A.blocked = false; } catch (e) { A.blocked = true; emit('blocked', true); }
    save(); emit('state', A);
  };
  A.pause = function () { audio.pause(); save(); emit('state', A); };
  A.toggle = () => (audio.paused ? A.play() : (A.pause(), Promise.resolve()));
  A.seek = t => { audio.currentTime = Math.max(0, Math.min(audio.duration || 0, t)); save(); };
  A.setVolume = v => { audio.volume = Math.max(0, Math.min(1, v)); save(); };
  audio.addEventListener('ended', () => { if (A.repeat === 'one') { audio.currentTime = 0; audio.play(); } else A.next(); });
  audio.addEventListener('play', () => emit('state', A)); audio.addEventListener('pause', () => emit('state', A));
  audio.addEventListener('timeupdate', () => emit('time', audio.currentTime));
  audio.addEventListener('error', () => { if (A.current()) emit('error', A.current()); });
  setInterval(save, 1500); addEventListener('pagehide', save); addEventListener('beforeunload', save);

  /* "sounds like this": the server's 10 nearest songs (cached) */
  const simCache = new Map();
  A.similar = async function (t) {
    if (!t || A.mode !== 'library') return [];
    if (simCache.has(t.id)) return simCache.get(t.id);
    let out = [];
    try { const j = await fetchJSON(withKey(A.base + '/similar/' + encodeURIComponent(t.id)), 6000); out = (j.similar || []).map(([id, s]) => ({ t: A.byId.get(String(id)), s })).filter(x => x.t); } catch (e) {}
    simCache.set(t.id, out); return out;
  };
  A.fmt = s => { if (!isFinite(s)) return '0:00'; s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  window.AeroAudio = A;
})();
