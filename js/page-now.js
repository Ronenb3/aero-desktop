/* page-now.js : NOW PLAYING, the full-screen visualiser. The red button returns to the player (a loop). Bubbles ring the album disc and swell with the sound. */
(async function () {
  'use strict';
  const G = AeroGlass, C = AeroChrome, A = AeroAudio, $ = s => document.querySelector(s);
  const stageP = AeroStage.start({ mode: 'nowplaying', fishCount: 14, audio: true, pointerMode: 'curious', onClick(x, y, s) { if (!s.popAt(x, y)) s.spawnBubbles(x, y, 4, 24, 0.9); } });
  C.menubar({ app: 'Now Playing', appMenu: C.menus.app('Now Playing'), menus: [
    { label: 'File', items: [{ label: 'Close', href: 'music.html', key: '⌘W' }] },
    { label: 'Controls', items: [{ label: 'Play / Pause', action: () => A.toggle() }, { label: 'Next', action: () => A.next() }, { label: 'Previous', action: () => A.prev() }] },
    { label: 'Go', items: C.menus.go('nowplaying') }] });
  document.querySelectorAll('.lg').forEach(el => G.lens(el, { like: 'pill', blur: 0.9, saturate: 1.25, brightness: 1.05 }));
  const picks = await AeroPicks.load(); await A.init();
  const wrap = $('#coverwrap'), playBtn = $('#play'), path = playBtn.querySelector('path');
  if (!A.tracks.length) { $('#ttl').textContent = 'No songs yet'; $('#art').textContent = 'Add files to music/ and list them in music/tracks.json'; await AeroCollage.render($('#cover'), 7, picks, 800); return; }
  if (A.mode === 'library') $('#art').textContent = '';
  async function show() {
    const t = A.current(); $('#ttl').textContent = t.title || 'Untitled'; $('#art').textContent = t.artist || '';
    await AeroCollage.cover($('#cover'), $('#coverimg'), t, picks, 800, A);
  }
  const sync = () => { path.setAttribute('d', A.audio.paused ? 'M8 5v14l11-7z' : 'M6 5h4v14H6zM14 5h4v14h-4z'); wrap.style.animationPlayState = A.audio.paused ? 'paused' : 'running'; };
  playBtn.onclick = () => A.toggle(); $('#next').onclick = () => A.next(); $('#prev').onclick = () => A.prev();
  A.on('state', sync); A.on('track', show); show(); sync();
  A.on('time', t => { const d = A.audio.duration || 0; $('#t1').textContent = A.fmt(t); $('#t2').textContent = d ? '-' + A.fmt(d - t) : '0:00'; $('#seek').style.setProperty('--p', d ? (t / d).toFixed(4) : 0); });
  const seek = $('#seek'); let drag = false;
  const at = e => { const r = seek.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
  seek.addEventListener('pointerdown', e => { drag = true; seek.setPointerCapture(e.pointerId); if (A.audio.duration) A.seek(at(e) * A.audio.duration); });
  seek.addEventListener('pointermove', e => { if (drag && A.audio.duration) A.seek(at(e) * A.audio.duration); }); seek.addEventListener('pointerup', () => { drag = false; });
  addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); A.toggle(); } if (e.key === 'Escape') C.go('music.html'); if (e.key === 'ArrowRight') A.next(); if (e.key === 'ArrowLeft') A.prev(); });
  if (A.blocked) { const b = document.createElement('button'); b.className = 'aqua-btn resume'; b.textContent = 'Tap to resume the music'; b.onclick = () => { A.play(); b.remove(); }; document.body.appendChild(b); A.on('state', () => { if (!A.audio.paused) b.remove(); }); }

  /* the ring: 72 bubbles around the disc, sized by the loudness of their frequency band */
  const ring = $('#ring'), g = ring.getContext('2d'), spr = AeroFish.bubbleSprite(96);
  function fit() { const d = Math.min(devicePixelRatio || 1, 1.5); ring.width = innerWidth * d; ring.height = innerHeight * d; ring.style.width = innerWidth + 'px'; ring.style.height = innerHeight + 'px'; g.setTransform(d, 0, 0, d, 0, 0); }
  fit(); addEventListener('resize', fit);
  const N = 72, smooth = new Float32Array(N); let rot = 0;
  (function loop(now) {
    const w = innerWidth, h = innerHeight; g.clearRect(0, 0, w, h);
    const f = A.freq(), lv = A.level(), cx = w / 2, cy = h / 2 + 12, R0 = Math.min(w, h) * 0.46 * 0.5 * 1.2;
    rot += 0.0004;
    g.save(); g.globalCompositeOperation = 'lighter';
    const halo = g.createRadialGradient(cx, cy, R0 * 0.8, cx, cy, R0 * (1.5 + lv.bass * 0.5)); halo.addColorStop(0, 'rgba(180,240,255,' + (0.16 + lv.bass * 0.3) + ')'); halo.addColorStop(1, 'rgba(120,200,255,0)'); g.fillStyle = halo; g.beginPath(); g.arc(cx, cy, R0 * 2, 0, 6.3); g.fill(); g.restore();
    for (let i = 0; i < N; i++) {
      // bass at the bottom, treble at the top, the same on the left and the right: a symmetrical spectrum ring
      const u = (i / N) * 2 - 1, m = Math.abs(u) * (N / 2);
      const bin = Math.floor(Math.pow(m / (N / 2), 1.5) * 120) + 1; let s = 0; for (let k = 0; k < 3; k++) s += f[bin + k] || 0; s = Math.sqrt(s / 3 / 255);
      smooth[i] += (s - smooth[i]) * 0.4;
      const a = Math.PI / 2 + u * Math.PI + rot, rr = R0 + smooth[i] * 70, r = 13 + smooth[i] * 32;
      g.globalAlpha = 0.7 + smooth[i] * 0.3; g.drawImage(spr, cx + Math.cos(a) * rr - r, cy + Math.sin(a) * rr - r, r * 2, r * 2);
    }
    g.globalAlpha = 1; requestAnimationFrame(loop);
  })();
  const scene = await stageP; window.__aero = { scene, stats: AeroStage.stats, quality: AeroStage.quality };
})();
