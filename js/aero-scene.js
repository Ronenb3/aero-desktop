/* aero-scene.js : the living underwater picture that sits behind every page.
 *
 * One class, AeroScene, draws the layers back to front onto a canvas (p5 gives us the canvas and the frame loop):
 *   1 backdrop photo (from picks.json, "background")   slowly drifting, with a little parallax from the pointer
 *   2 colour grade  a vertical aqua gradient so ANY chosen photo feels like the same water
 *   3 sunlight      a bright surface band, a sun glow and god rays that sway
 *   4 caustics      the wobbling net of light on the sea floor, made from a tiling pattern drawn twice, moving in different directions
 *   5 collage       the cut-out objects the owner picked, placed in layers (far ones blurred and blue), floating gently
 *   6 fish          real cut-out fish swimming (see aero-fish.js)
 *   7 particles and glossy bubbles, then a soft vignette
 * Music: set scene.audio = {bass, mid, treble, level} each frame (see aero-audio.js) and the bubbles burst on the beat, the
 * light rays breathe with the loudness, the caustics sparkle with the treble and the fish tails beat faster.
 */
(function () {
  'use strict';
  const AF = window.AeroFish, TAU = Math.PI * 2;
  const clamp = AF.clamp;
  function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

  /* a tileable caustic pattern: warped ridged waves; periodic in x and y so it repeats without seams */
  function causticTile(N) {
    const c = mk(N, N), g = c.getContext('2d'), img = g.createImageData(N, N), d = img.data;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N * TAU, v = y / N * TAU;
      let sum = 0;
      for (let o = 0; o < 3; o++) {
        const f = 1 + o, ph = o * 1.7;
        const wu = u * f + 1.25 * Math.sin(v * (f + 1) + ph) + 0.6 * Math.sin(u * (f + 2) - v + ph);
        const wv = v * f + 1.25 * Math.sin(u * (f + 1) - ph) + 0.6 * Math.cos(v * (f + 2) + u + ph);
        const r = 1 - Math.abs(Math.sin(wu + wv));
        sum += Math.pow(r, 9) * (1.05 - o * 0.22);
      }
      const a = clamp(sum, 0, 1), i = (y * N + x) * 4;
      d[i] = 215; d[i + 1] = 245; d[i + 2] = 255; d[i + 3] = a * 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  class AeroScene {
    constructor(o) {
      o = o || {};
      this.mode = o.mode || 'desktop';
      this.fishCount = o.fishCount || (this.mode === 'aquarium' ? 30 : 16);
      this.w = 1; this.h = 1; this.t = 0;
      this.audio = { bass: 0, mid: 0, treble: 0, level: 0 };
      this.pointer = { x: -999, y: -999, active: false, mode: o.pointerMode || 'curious' };
      this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.bgImgs = []; this.bgIndex = 0; this.objects = []; this.placed = [];
      this.bubbles = []; this.pops = []; this.snow = []; this.bspr = [];
      this.school = new AF.School();
      this.beat = { last: 0, prev: 0 };
      this.dim = o.dim || 0;            // 0..1 darkening (trash page)
      this.quality = o.quality || 1;
    }
    async init(w, h, picks) {
      this.resize(w, h);
      this.bspr = [34, 64, 112].map(AF.bubbleSprite);
      this.tile = causticTile(256);
      this.cpat = null;
      const bgs = picks.background.slice(0, 6);
      this.bgInfo = bgs;
      this.bgImgs = (await Promise.all(bgs.map(b => AF.loadImage(b.url).catch(() => null)))).filter(Boolean);
      try { const k = parseInt(localStorage.getItem('aero.bg') || '0', 10); this.bgIndex = this.bgImgs.length ? ((k % this.bgImgs.length) + this.bgImgs.length) % this.bgImgs.length : 0; } catch (e) {}
      const objs = await Promise.all(picks.cutout.slice(0, 14).map(c => AF.makeObject(c.url, { name: c.id }).catch(() => null)));
      this.objects = objs.filter(Boolean);
      const fish = await Promise.all(picks.fish.slice(0, 30).map(f => AF.makeSprite(f.url, { facing: f.facing, upsideDown: f.upsideDown, name: f.id }).catch(() => null)));
      this.sprites = fish.filter(Boolean);
      this.school.populate(this.sprites, this.fishCount, w, h);
      this.school.onEat = (x, y) => this.spawnBubbles(x, y, 3, 14, 0.6);
      for (let i = 0; i < 34; i++) this.bubbles.push(this.newBubble(true));
      for (let i = 0; i < 90; i++) this.snow.push({ x: Math.random() * w, y: Math.random() * h, r: 0.6 + Math.random() * 1.8, s: 3 + Math.random() * 10, p: Math.random() * TAU, z: Math.random() });
      this.layout();
    }
    resize(w, h) { this.w = w; this.h = h; this.caus = mk(Math.ceil(w / 2), Math.ceil(h / 2)); if (this.placed.length) this.layout(); }
    nextBackground(d) {
      if (!this.bgImgs.length) return;
      this.bgIndex = (this.bgIndex + (d || 1) + this.bgImgs.length) % this.bgImgs.length;
      try { localStorage.setItem('aero.bg', String(this.bgIndex)); } catch (e) {}
      this.bgFade = 1;
    }
    /* collage: a seeded layout, so the picture is the same every visit; nearer layers are larger and sharper */
    layout() {
      const r = rng(this.mode === 'aquarium' ? 11 : this.mode === 'nowplaying' ? 29 : 5), w = this.w, h = this.h;
      this.placed = [];
      const n = this.objects.length; if (!n) return;
      const count = Math.min(this.mode === 'nowplaying' ? 5 : 9, Math.max(4, n * 2));
      for (let i = 0; i < count; i++) {
        const o = this.objects[i % n], layer = i % 3;                       // 0 far, 1 mid, 2 near
        const height = h * [0.11, 0.18, 0.27][layer] * (0.85 + r() * 0.4);
        const wd = Math.min(height * o.aspect, w * 0.3), hh = wd / o.aspect;
        const floor = layer === 2 || this.mode === 'aquarium';
        this.placed.push({ o, layer, w: wd, h: hh, x: r() * w, y: floor ? h - hh * (0.25 + r() * 0.25) : h * (0.22 + r() * 0.5),
          rot: (r() - 0.5) * 0.7, bob: r() * TAU, floor, flip: r() < 0.3 });
      }
      this.placed.sort((a, b) => a.layer - b.layer);
    }
    newBubble(anywhere) {
      const r = 6 + Math.pow(Math.random(), 2.4) * 46;
      return { x: Math.random() * this.w, y: anywhere ? Math.random() * this.h : this.h + 60, r, s: 16 + Math.random() * 36 + (70 - r) * 0.2, w: Math.random() * TAU, a: 0.35 + Math.random() * 0.5 };
    }
    spawnBubbles(x, y, n, spread, scale) {
      for (let i = 0; i < n; i++) { const b = this.newBubble(false); b.x = x + (Math.random() - 0.5) * (spread || 40); b.y = y + (Math.random() - 0.5) * 12; b.r = (4 + Math.pow(Math.random(), 2) * 26) * (scale || 1); b.s *= 1.2; this.bubbles.push(b); }
      if (this.bubbles.length > 160) this.bubbles.splice(0, this.bubbles.length - 160);
    }
    popAt(x, y) {
      let best = null, bd = 1e9;
      for (const b of this.bubbles) { const d = Math.hypot(b.x - x, b.y - y); if (d < b.r + 12 && d < bd) { bd = d; best = b; } }
      if (!best) return false;
      this.bubbles.splice(this.bubbles.indexOf(best), 1);
      this.pops.push({ x: best.x, y: best.y, r: best.r, t: 0 });
      return true;
    }
    update(dt) {
      if (this.reduced) dt *= 0.25;
      this.t += dt;
      const A = this.audio;
      // beat: a quick rise in the bass makes a burst of bubbles
      if (A.bass > 0.5 && A.bass > this.beat.prev + 0.04 && this.t - this.beat.last > 0.28) { this.beat.last = this.t; this.spawnBubbles(Math.random() * this.w, this.h + 10, 3 + Math.floor(A.bass * 6), 220, 0.9 + A.bass * 0.8); this.beatPulse = 1; }
      this.beat.prev = A.bass; this.beatPulse = (this.beatPulse || 0) * Math.pow(0.02, dt);
      this.school.update(dt, { l: 0, r: this.w, t: this.h * 0.1, b: this.h * 0.92 }, { pointer: this.pointer, audio: A.mid * 0.8 + A.level * 0.4 });
      for (const b of this.bubbles) { b.y -= b.s * dt; b.w += dt * 1.5; b.x += Math.sin(b.w) * 12 * dt; }
      this.bubbles = this.bubbles.filter(b => b.y > -90);
      while (this.bubbles.length < 30) this.bubbles.push(this.newBubble(false));
      for (const p of this.pops) p.t += dt; this.pops = this.pops.filter(p => p.t < 0.45);
      for (const s of this.snow) { s.y += s.s * dt * (0.4 + s.z); s.x += Math.sin(this.t * 0.5 + s.p) * 6 * dt; if (s.y > this.h + 4) { s.y = -4; s.x = Math.random() * this.w; } }
      if (this.bgFade) this.bgFade = Math.max(0, this.bgFade - dt * 1.6);
    }
    /* ---------------- drawing ---------------- */
    drawBackdrop(ctx) {
      const w = this.w, h = this.h, img = this.bgImgs[this.bgIndex];
      const px = (this.pointer.active ? (this.pointer.x / w - 0.5) : 0) * -24, py = (this.pointer.active ? (this.pointer.y / h - 0.5) : 0) * -16;
      if (img) {
        const sc = Math.max(w / img.width, h / img.height) * 1.14;
        const dw = img.width * sc, dh = img.height * sc;
        const dx = (w - dw) / 2 + px + Math.sin(this.t * 0.05) * 18, dy = (h - dh) / 2 + py + Math.cos(this.t * 0.04) * 10;
        ctx.drawImage(img, dx, dy, dw, dh);
      } else {
        const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#6fd6ff'); g.addColorStop(0.5, '#1c8fe0'); g.addColorStop(1, '#06407f');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }
    }
    drawGrade(ctx) {
      const w = this.w, h = this.h, A = this.audio;
      let g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(170,235,255,0.42)'); g.addColorStop(0.35, 'rgba(60,170,235,0.14)'); g.addColorStop(1, 'rgba(2,60,125,0.46)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      // sun glow + god rays (additive)
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const sx = w * (0.64 + Math.sin(this.t * 0.07) * 0.06), sy = -h * 0.06;
      g = ctx.createRadialGradient(sx, sy, 0, sx, sy, h * 0.9);
      g.addColorStop(0, 'rgba(255,255,235,0.8)'); g.addColorStop(0.12, 'rgba(255,255,225,0.38)'); g.addColorStop(0.45, 'rgba(160,230,255,0.12)'); g.addColorStop(1, 'rgba(100,200,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      const pulse = 1 + A.level * 1.4 + (this.beatPulse || 0) * 0.5;
      for (let i = 0; i < 9; i++) {
        const a0 = 1.18 + (i - 4) * 0.16 + Math.sin(this.t * 0.12 + i * 1.3) * 0.05, wid = 70 + (i * 53 % 140);
        const len = h * 1.5, ex = sx + Math.cos(a0) * len, ey = sy + Math.sin(a0) * len, nx = -Math.sin(a0) * wid, ny = Math.cos(a0) * wid;
        const gg = ctx.createLinearGradient(sx, sy, ex, ey);
        const al = (0.07 + 0.05 * Math.sin(this.t * 0.4 + i * 2.1)) * pulse;
        gg.addColorStop(0, 'rgba(235,250,255,' + al.toFixed(3) + ')'); gg.addColorStop(1, 'rgba(235,250,255,0)');
        ctx.fillStyle = gg; ctx.beginPath(); ctx.moveTo(sx - 10, sy); ctx.lineTo(ex + nx, ey + ny); ctx.lineTo(ex - nx, ey - ny); ctx.lineTo(sx + 10, sy); ctx.fill();
      }
      ctx.restore();
      // the surface: a thin shimmering band at the very top
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const sh = ctx.createLinearGradient(0, 0, 0, 70); sh.addColorStop(0, 'rgba(255,255,255,0.45)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sh; ctx.beginPath(); ctx.moveTo(0, 0);
      for (let x = 0; x <= w; x += 24) ctx.lineTo(x, 16 + Math.sin(x * 0.012 + this.t * 0.9) * 6 + Math.sin(x * 0.03 - this.t * 1.4) * 3);
      ctx.lineTo(w, 0); ctx.fill(); ctx.restore();
    }
    drawCaustics(ctx) {
      const w = this.w, h = this.h, c = this.caus, g = c.getContext('2d'), A = this.audio;
      g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, c.width, c.height);
      if (!this.cpat) this.cpat = g.createPattern(this.tile, 'repeat');
      const layer = (scale, vx, vy, alpha) => {
        g.save(); g.globalAlpha = alpha; g.translate((this.t * vx) % (256 * scale), (this.t * vy) % (256 * scale)); g.scale(scale, scale);
        g.fillStyle = this.cpat; g.fillRect(-256, -256, c.width / scale + 512, c.height / scale + 512); g.restore();
      };
      const k = 0.5 + A.treble * 0.9;
      layer(1.15, 9, 5, 0.9 * k); layer(1.9, -7, 4, 0.7 * k);
      g.globalCompositeOperation = 'destination-in';
      const m = g.createLinearGradient(0, 0, 0, c.height); m.addColorStop(0, 'rgba(0,0,0,0.25)'); m.addColorStop(0.35, 'rgba(0,0,0,0.9)'); m.addColorStop(1, 'rgba(0,0,0,0.55)');
      g.fillStyle = m; g.fillRect(0, 0, c.width, c.height);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.36; ctx.drawImage(c, 0, 0, w, h); ctx.restore();
    }
    drawCollage(ctx, layerMax) {
      const px = this.pointer.active ? (this.pointer.x / this.w - 0.5) : 0;
      for (const p of this.placed) {
        if (p.layer > layerMax || (layerMax === 0 && p.layer !== 0)) continue;
        const par = [8, 18, 34][p.layer] * -px;
        const bob = Math.sin(this.t * 0.35 + p.bob) * (p.floor ? 2 : 9);
        const img = p.layer === 0 ? p.o.far : p.o.wet;
        ctx.save(); ctx.translate(p.x + par, p.y + bob); ctx.rotate(p.rot + Math.sin(this.t * 0.2 + p.bob) * 0.03);
        if (p.flip) ctx.scale(-1, 1);
        if (p.layer > 0) { ctx.shadowColor = 'rgba(0,40,90,0.45)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 12; }
        ctx.globalAlpha = p.layer === 0 ? 0.7 : 1;
        ctx.drawImage(img, -p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
      }
    }
    drawBubbles(ctx) {
      for (const b of this.bubbles) {
        const sp = b.r < 20 ? this.bspr[0] : b.r < 38 ? this.bspr[1] : this.bspr[2];
        ctx.globalAlpha = b.a; ctx.drawImage(sp, b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
      }
      ctx.globalAlpha = 1;
      for (const p of this.pops) {                                       // a pop: a ring that grows and fades, with a few droplets
        const k = p.t / 0.45; ctx.strokeStyle = 'rgba(255,255,255,' + (0.8 * (1 - k)).toFixed(3) + ')'; ctx.lineWidth = 2 * (1 - k) + 0.5;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1 + k * 0.7), 0, TAU); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,' + (0.7 * (1 - k)).toFixed(3) + ')';
        for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + p.x; ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * p.r * (0.9 + k * 1.6), p.y + Math.sin(a) * p.r * (0.9 + k * 1.6), 1.6 * (1 - k), 0, TAU); ctx.fill(); }
      }
    }
    draw(ctx) {
      const w = this.w, h = this.h;
      ctx.clearRect(0, 0, w, h);
      this.drawBackdrop(ctx);
      this.drawGrade(ctx);
      this.drawCaustics(ctx);
      this.drawCollage(ctx, 0);
      this.school.draw(ctx, 0.62, 1.01);
      this.drawCollage(ctx, 1);
      this.school.draw(ctx, 0.3, 0.62);
      this.drawCollage(ctx, 2);
      this.school.draw(ctx, -1, 0.3);
      this.school.drawFood(ctx);
      ctx.fillStyle = 'rgba(235,250,255,0.55)';
      for (const s of this.snow) { ctx.globalAlpha = 0.18 + s.z * 0.35; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill(); }
      ctx.globalAlpha = 1;
      this.drawBubbles(ctx);
      const v = ctx.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.45, w / 2, h * 0.5, Math.max(w, h) * 0.85);
      v.addColorStop(0, 'rgba(0,30,70,0)'); v.addColorStop(1, 'rgba(0,25,60,' + (0.42 + this.dim * 0.3).toFixed(2) + ')');
      ctx.fillStyle = v; ctx.fillRect(0, 0, w, h);
      if (this.dim) { ctx.fillStyle = 'rgba(0,20,50,' + (this.dim * 0.45).toFixed(2) + ')'; ctx.fillRect(0, 0, w, h); }
    }
  }
  window.AeroScene = AeroScene;
})();
