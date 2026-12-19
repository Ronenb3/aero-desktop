/* lab.js : glasslab.html. Places the panels, gives them lenses and dragging, and runs a small p5 sketch behind them
 * (swimming cut-out fish, glossy bubbles, a sun that is also the light the glass edges reflect) so the refraction has
 * something moving to bend. */
(function () {
  'use strict';
  const G = AeroGlass;
  const $ = s => document.querySelector(s);
  G.clock('#clock');

  /* ---- layout ---- */
  let mode = 'cmp';
  function layout() {
    const vw = innerWidth, vh = innerHeight, all = mode === 'all';
    for (const id of ['pA', 'pB', 'pC']) $('#' + id).style.display = all ? '' : 'none';
    const row = all ? ['pA', 'pB', 'pC', 'pD', 'pD2'] : ['pD', 'pD2'];
    const els = row.map(id => $('#' + id)), gap = 34;
    const total = els.reduce((s, e) => s + e.offsetWidth, 0) + gap * (els.length - 1);
    let x = Math.max(12, (vw - total) / 2);
    els.forEach(el => { G.place(el, x, 92); x += el.offsetWidth + gap; });
    const y2 = Math.min(vh - 300, 92 + 430 + 62);
    G.place($('#insp'), 14, 96);
    G.place($('#pill'), (vw - 470) / 2 + 60, y2 + 60);
    G.place($('#orb'), Math.min(vw - 400, vw * 0.74), y2 + 30);
    G.place($('#orb2'), Math.min(vw - 220, vw * 0.74 + 210), y2 + 96);
  }

  /* ---- glass ---- */
  const lenses = {};
  function setup() {
    layout();
    for (const id of ['pA', 'pB', 'pD', 'pD2', 'pill', 'orb', 'orb2']) G.draggable($('#' + id));
    G.draggable($('#pC'), '.aqua-title'); G.draggable($('#insp'), '.aqua-title');
    lenses.B = G.lens($('#pB'), { bezel: 38, scale: 84, chroma: 0.08, blur: 1.2, curve: 2.5, dome: 14, post: 0 });
    lenses.pill = G.lens($('#pill'), { bezel: 32, scale: 76, chroma: 0.08, blur: 1.0, dome: 12, post: 0 });
    lenses.orb = G.lens($('#orb'), { bezel: 46, scale: 90, chroma: 0.09, blur: 0.8, curve: 2.4, dome: 26, post: 0 });
    lenses.orb2 = G.lens($('#orb2'), { bezel: 30, scale: 80, chroma: 0.09, blur: 0.6, curve: 2.4, dome: 20, post: 0 });
    lenses.D = G.lens($('#pD'), { bezel: 26, scale: 46, chroma: 0.07, blur: 12, saturate: 1.4, brightness: 1.08, curve: 2.6, dome: 0 });
    document.querySelectorAll('.seg button[data-bg]').forEach(b => b.addEventListener('click', () => { document.querySelectorAll('.seg button[data-bg]').forEach(x => x.classList.remove('on')); b.classList.add('on'); $('#bgimg').src = b.dataset.bg; document.body.classList.toggle('bright', b.dataset.bright === '1'); }));
    $('#vCmp').onclick = () => { mode = 'cmp'; $('#vCmp').classList.add('on'); $('#vAll').classList.remove('on'); layout(); };
    $('#vAll').onclick = () => { mode = 'all'; $('#vAll').classList.add('on'); $('#vCmp').classList.remove('on'); layout(); };
    const rows = [['r1', 'scale'], ['r2', 'bezel'], ['r3', 'curve'], ['r4', 'blur'], ['r5', 'chroma']];
    for (const [id, key] of rows) {
      const inp = $('#' + id), out = inp.nextElementSibling;
      inp.addEventListener('input', () => {
        out.textContent = inp.value;
        const patch = {}; patch[key] = parseFloat(inp.value);
        for (const k of ['B', 'pill', 'orb', 'orb2']) if (lenses[k]) lenses[k].update(patch);
      });
    }
    $('#support').textContent = G.refraction ? 'Edge refraction: ON (this browser supports SVG filters in backdrop-filter).' : 'Edge refraction: OFF here (Safari/Firefox). Panels fall back to frost + specular rim.';
    // tiny life: the play buttons toggle, the scrubbers creep
    document.querySelectorAll('.rb.play, .gel.big').forEach(b => b.addEventListener('click', () => {
      const playing = b.dataset.p !== '1'; b.dataset.p = playing ? '1' : '0';
      b.querySelector('path').setAttribute('d', playing ? 'M6 5h4v14H6zM14 5h4v14h-4z' : 'M8 5v14l11-7z');
    }));
    let p = 0.38;
    setInterval(() => {
      p = (p + 0.0018) % 1;
      document.querySelectorAll('.scrub i, .aqua-bar i').forEach(i => i.style.setProperty('--p', p.toFixed(4)));
      const left = Math.round((1 - p) * 232), done = 232 - left;
      const f = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
      document.querySelectorAll('.t1').forEach(t => t.textContent = f(done));
      document.querySelectorAll('.t2').forEach(t => t.textContent = '-' + f(left));
    }, 120);
  }
  addEventListener('resize', () => { if (!window._dragged) layout(); });

  /* ---- the sea behind (p5) ---- */
  const sketch = p => {
    let fishes = [], bubbles = [], bspr = [], last = 0, ready = false;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    p.setup = async () => {
      const cnv = p.createCanvas(innerWidth, innerHeight); cnv.parent('sea');
      p.pixelDensity(Math.min(2, window.devicePixelRatio || 1));
      AeroFish.setPixelScale(p.pixelDensity());
      p.frameRate(60);
      bspr = [40, 72, 120].map(AeroFish.bubbleSprite);
      const picks = await AeroPicks.load();
      const list = picks.fish.slice(0, 14);
      const sprs = await Promise.all(list.map(f => AeroFish.makeSprite(f.url, { facing: f.facing, upsideDown: f.upsideDown, name: f.id }).catch(() => null)));
      const good = sprs.filter(Boolean);
      const n = Math.min(16, Math.max(good.length, 1) * 2);
      for (let i = 0; i < n && good.length; i++) {
        const f = new AeroFish.Fish(good[i % good.length], { x: Math.random() * innerWidth, y: 120 + Math.random() * (innerHeight - 200), z: Math.random(), size: 150 + Math.random() * 70, speed: 38 + Math.random() * 40 });
        fishes.push(f);
      }
      fishes.sort((a, b) => b.z - a.z);
      for (let i = 0; i < 26; i++) bubbles.push(newBubble(true));
      const cv = picks.fish[0]; if (cv) document.querySelectorAll('img.cv').forEach(i => { i.src = cv.url; });
      ready = true;
    };
    p.windowResized = () => p.resizeCanvas(innerWidth, innerHeight);
    function newBubble(anywhere) {
      return { x: Math.random() * innerWidth, y: anywhere ? Math.random() * innerHeight : innerHeight + 60, r: 8 + Math.pow(Math.random(), 2.2) * 46, s: 14 + Math.random() * 34, w: Math.random() * 6.28, a: 0.4 + Math.random() * 0.5 };
    }
    p.draw = () => {
      const ctx = p.drawingContext, now = performance.now() / 1000, dt = Math.min(0.05, now - (last || now)); last = now;
      p.clear();
      // nothing is drawn at the cursor; no rays, no glow.
      if (ready) {
        for (const f of fishes) { if (!reduce) f.update(dt, { l: 0, r: innerWidth, t: 60, b: innerHeight }); f.draw(ctx, 1); }
        // bubbles on top, rising with a wobble
        for (const b of bubbles) {
          if (!reduce) { b.y -= b.s * dt; b.w += dt * 1.6; b.x += Math.sin(b.w) * 14 * dt; if (b.y < -80) Object.assign(b, newBubble(false)); }
          const sp = b.r < 22 ? bspr[0] : b.r < 40 ? bspr[1] : bspr[2];
          ctx.globalAlpha = b.a; ctx.drawImage(sp, b.x - b.r, b.y - b.r, b.r * 2, b.r * 2); ctx.globalAlpha = 1;
        }
      }
    };
  };
  setup();
  window.__p5 = new p5(sketch);
})();
