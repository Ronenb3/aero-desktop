/* aero-fish.js : real cut-out fish that SWIM.
 *
 * Works on ANY PNG/WebP cut-out with an alpha channel (a fish with a transparent background).
 *   1. makeSprite()  reads the picture's own alpha channel, finds where the fish really is (its alpha bounds), trims to
 *                    that box, works out which way it faces (or uses the facing you give it) and mirrors it so every
 *                    sprite faces right. It also bakes a wet gloss on the body and makes a mid-water and a far-water
 *                    version (bluer; the far one blurred) for depth.
 *   2. drawFish()    slices the sprite into thin vertical strips. A sine wave travels down the body (small at the head,
 *                    big at the tail) and each strip is sheared up or down to follow it, so the strips always meet and the
 *                    body bends like a real swimming fish instead of sliding.
 *   3. Fish          is a small steering object: it wanders, turns by narrowing its width to zero and widening on the
 *                    other side (like a real turn seen from the side), tilts with its climb, and beats its tail faster
 *                    when it goes faster.
 * No library needed; p5 just supplies the canvas and the frame loop.
 */
(function () {
  'use strict';
  const AF = {};
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  AF.clamp = clamp; AF.lerp = lerp;

  AF.loadImage = function (url) {
    return new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => rej(new Error('could not load ' + url));
      im.src = url;
    });
  };

  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

  const nw = im => im.naturalWidth || im.width, nh = im => im.naturalHeight || im.height;
  /* the long axis of the cut-out (principal axis of its alpha), so a fish cut out on a slant still swims level */
  function axisAngle(img) {
    const sc = Math.min(1, 200 / Math.max(nw(img), nh(img)));
    const w = Math.max(1, Math.round(nw(img) * sc)), h = Math.max(1, Math.round(nh(img) * sc));
    const c = mk(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data; let m = 0, mx = 0, my = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = d[(y * w + x) * 4 + 3] / 255; m += a; mx += a * x; my += a * y; }
    if (!m) return 0; mx /= m; my /= m;
    let cxx = 0, cyy = 0, cxy = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = d[(y * w + x) * 4 + 3] / 255; cxx += a * (x - mx) * (x - mx); cyy += a * (y - my) * (y - my); cxy += a * (x - mx) * (y - my); }
    return 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  }
  /* measure the alpha channel: bounding box, mass centre, and where the body is thickest */
  function measure(img) {
    const sc = Math.min(1, 320 / Math.max(nw(img), nh(img)));
    const w = Math.max(1, Math.round(nw(img) * sc)), h = Math.max(1, Math.round(nh(img) * sc));
    const c = mk(w, h), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1, sum = 0, sx = 0;
    const col = new Float32Array(w);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = d[(y * w + x) * 4 + 3];
      if (a > 24) {
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        sum += a; sx += a * x; col[x] += a;
      }
    }
    if (x1 < 0) return { x0: 0, y0: 0, x1: nw(img), y1: nh(img), cx: 0.5, scale: 1 };
    // thickness of the first and last quarter of the body: the head end carries more weight (eye, gill, deep body)
    const bw = x1 - x0 + 1, q = Math.max(1, Math.floor(bw * 0.3));
    let left = 0, right = 0;
    for (let x = x0; x < x0 + q; x++) left += col[x];
    for (let x = x1 - q + 1; x <= x1; x++) right += col[x];
    // which end is the tail? a tail end has a narrow 'waist' (the peduncle) before it fans out; a head end just swells from the snout.
    const prof = i => { const out = []; for (let k = 0; k < 14; k++) { const xx = x0 + Math.round(i * (k / 13) * bw * 0.45); out.push(col[clamp(xx, 0, w - 1)]); } return out; };
    const dip = a => { let best = 0; for (let k = 1; k < a.length - 1; k++) { const before = Math.max(...a.slice(0, k)), after = Math.max(...a.slice(k + 1)); const depth = 1 - a[k] / Math.max(1, Math.min(before, after)); if (before > a[k] && after > a[k] && depth > best) best = depth; } return best; };
    const lp = prof(1), rp = (() => { const out = []; for (let k = 0; k < 14; k++) { const xx = x1 - Math.round((k / 13) * bw * 0.45); out.push(col[clamp(xx, 0, w - 1)]); } return out; })();
    const dl = dip(lp), dr = dip(rp);
    return {
      x0: x0 / sc, y0: y0 / sc, x1: (x1 + 1) / sc, y1: (y1 + 1) / sc,
      cx: (sx / sum - x0) / bw,            // 0..1 along the body, mass centre
      tailLeft: Math.abs(dl - dr) > 0.12 ? dl > dr : null,       // null = the waist test cannot tell; fall back to the mass centre
    };
  }

  /* make the three depth versions of a sprite */
  AF.makeSprite = async function (src, meta) {
    meta = meta || {};
    let img = typeof src === 'string' ? await AF.loadImage(src) : src;
    const ang = axisAngle(img);
    if (meta.level !== false && Math.abs(ang) > 0.14 && Math.abs(ang) < 1.45) {          // slanted cut-out: rotate it level first
      const W = nw(img), H = nh(img), c = Math.abs(Math.cos(ang)), s2 = Math.abs(Math.sin(ang));
      const rw = Math.ceil(W * c + H * s2), rh = Math.ceil(W * s2 + H * c), rc = mk(rw, rh), rg = rc.getContext('2d');
      rg.translate(rw / 2, rh / 2); rg.rotate(-ang); rg.drawImage(img, -W / 2, -H / 2); img = rc;
    }
    if (meta.upsideDown) {                                  // the owner marked it belly-up after levelling: flip it top to bottom
      const W = nw(img), H = nh(img), fc = mk(W, H), fg = fc.getContext('2d');
      fg.translate(0, H); fg.scale(1, -1); fg.drawImage(img, 0, 0); img = fc;
    }
    const m = measure(img);
    const sw = m.x1 - m.x0, sh = m.y1 - m.y0;
    const maxW = meta.maxWidth || 560;
    const k = Math.min(1, maxW / sw);
    const w = Math.max(2, Math.round(sw * k)), h = Math.max(2, Math.round(sh * k));
    const base = mk(w, h), g = base.getContext('2d');
    g.imageSmoothingQuality = 'high';
    const facing = meta.facing || (m.tailLeft === true ? 'right' : m.tailLeft === false ? 'left' : (m.cx > 0.5 ? 'right' : 'left'));   // tail at the left means it faces right; else the mass centre sits towards the head
    if (facing === 'left') { g.translate(w, 0); g.scale(-1, 1); }
    g.drawImage(img, m.x0, m.y0, sw, sh, 0, 0, w, h);
    g.setTransform(1, 0, 0, 1, 0, 0);
    // wet gloss: a soft white sheen along the top of the body, only where the fish is (source-atop keeps the alpha)
    g.globalCompositeOperation = 'source-atop';
    let gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(255,255,255,0.34)'); gr.addColorStop(0.32, 'rgba(255,255,255,0.08)'); gr.addColorStop(0.62, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,40,90,0.14)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    gr = g.createRadialGradient(w * 0.7, h * 0.22, 0, w * 0.7, h * 0.22, w * 0.3);
    gr.addColorStop(0, 'rgba(255,255,255,0.28)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'source-over';

    const tinted = (alpha, blur, scale) => {
      const tw = Math.max(2, Math.round(w * scale)), th = Math.max(2, Math.round(h * scale));
      let c = mk(tw, th), cg = c.getContext('2d'); cg.imageSmoothingQuality = 'high';
      cg.drawImage(base, 0, 0, tw, th);
      if (blur > 1) {                       // cheap blur that works in every browser: shrink, then stretch back
        const sw2 = Math.max(2, Math.round(tw / blur)), sh2 = Math.max(2, Math.round(th / blur));
        const s = mk(sw2, sh2); s.getContext('2d').drawImage(c, 0, 0, sw2, sh2);
        const c2 = mk(tw, th), g2 = c2.getContext('2d'); g2.imageSmoothingQuality = 'high'; g2.drawImage(s, 0, 0, tw, th); c = c2; cg = g2;
      }
      cg.globalCompositeOperation = 'source-atop';
      cg.fillStyle = 'rgba(28,140,205,' + alpha + ')'; cg.fillRect(0, 0, tw, th);
      cg.globalCompositeOperation = 'source-over';
      return c;
    };
    return {
      w, h, aspect: w / h, name: meta.name || '', facing,
      near: base, mid: tinted(0.20, 1, 0.8), far: tinted(0.46, 3, 0.5),
      // where along the body (0 tail .. 1 head) the fish is thickest, used to shape the undulation envelope
      bodyCx: facing === 'left' ? 1 - m.cx : m.cx,
    };
  };

  /* draw one swimming fish.
   *  cx,cy : centre on screen      size: width on screen in CSS px      dir: +1 swims right, -1 swims left (or in between while turning)
   *  t     : tail phase (radians)  amp: undulation amplitude as a fraction of body height      tilt: radians      depth: 0 near .. 1 far */
  AF.drawFish = function (ctx, spr, cx, cy, size, dir, t, amp, tilt, depth, alpha) {
    const variant = depth > 0.62 ? spr.far : depth > 0.28 ? spr.mid : spr.near;
    const W = size, H = size / spr.aspect;
    const N = clamp(Math.round(W / 7), 10, 34);
    const sw = variant.width / N, dw = W / N;
    // base matrix: translate(cx,cy) * rotate(tilt*dir) * scale(dir,1)
    const ca = Math.cos(tilt), sa = Math.sin(tilt);
    const A = ca * dir, B = sa * dir, C = -sa, D = ca;
    const ex = cx, ey = cy;
    // travelling wave: y(u) for u = 0 (tail) .. 1 (head); small at the head, big at the tail
    const ys = new Array(N + 1);
    const wl = 1.15;                                   // wavelengths along the body
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const env = 0.08 + 0.92 * Math.pow(1 - u, 1.7);
      ys[i] = Math.sin(u * TAU * wl - t) * env * amp * H;
    }
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    for (let i = 0; i < N; i++) {
      const lx = -W / 2 + i * dw, ly = -H / 2 + ys[i];
      const slope = (ys[i + 1] - ys[i]) / dw;
      // slice matrix = base * [1 slope 0 1 lx ly]  (the shear makes each strip meet its neighbours exactly)
      // (shear is applied in the slice's own x direction: y' = y + slope*x)
      const m11 = A + C * slope, m12 = B + D * slope, m21 = C, m22 = D;
      const e = ex + A * lx + C * ly, f = ey + B * lx + D * ly;
      ctx.setTransform(m11 * DPR_SCALE.v, m12 * DPR_SCALE.v, m21 * DPR_SCALE.v, m22 * DPR_SCALE.v, e * DPR_SCALE.v, f * DPR_SCALE.v);
      ctx.drawImage(variant, i * sw, 0, sw + 1.2, variant.height, 0, 0, dw + 0.8, H);
    }
    ctx.setTransform(DPR_SCALE.v, 0, 0, DPR_SCALE.v, 0, 0);
    ctx.globalAlpha = 1;
  };
  const DPR_SCALE = { v: 1 };
  AF.setPixelScale = function (v) { DPR_SCALE.v = v; };

  /* A steering fish: wander, turn, tilt, swim. */
  class Fish {
    constructor(spr, o) {
      o = o || {};
      this.spr = spr;
      this.x = o.x || 0; this.y = o.y || 0;
      this.z = o.z == null ? Math.random() : o.z;                 // 0 near .. 1 far
      this.size = o.size || 160;                                  // on-screen width at z = 0
      this.speed = o.speed || 60;
      const a = Math.random() * TAU;
      this.vx = Math.cos(a) * this.speed; this.vy = Math.sin(a) * this.speed * 0.3;
      this.dir = this.vx >= 0 ? 1 : -1; this.turn = this.dir;     // turn: animated width flip
      this.phase = Math.random() * TAU; this.tilt = 0;
      this.wanderA = Math.random() * 1000;
      this.amp = o.amp || 0.105;
    }
    get scale() { return lerp(1.1, 0.36, this.z); }
    get width() { return this.size * this.scale; }
    steer(ax, ay, dt) { this.vx += ax * dt; this.vy += ay * dt; }
    update(dt, bounds, extra) {
      this.wanderA += dt * (0.25 + 0.3 * this.z);
      // gentle wander: a slowly drifting sideways steer, plus a vertical bob
      const n = Math.sin(this.wanderA * 1.7) + Math.sin(this.wanderA * 0.73 + 2);
      this.steer(0, n * 12, dt);
      // keep cruising speed
      const sp = Math.hypot(this.vx, this.vy) || 1;
      const target = this.speed * (0.55 + 0.45 * (1 - this.z));
      const k = 1 + (target / sp - 1) * Math.min(1, dt * 1.2);
      this.vx *= k; this.vy *= k;
      this.vy *= 1 - Math.min(1, dt * 0.8);                        // fish prefer to swim level
      if (extra) extra(this, dt);
      this.x += this.vx * dt; this.y += this.vy * dt;
      // soft walls: turn around instead of leaving
      const pad = this.width * 0.55;
      if (this.x < bounds.l + pad) this.vx += 160 * dt; else if (this.x > bounds.r - pad) this.vx -= 160 * dt;
      if (this.y < bounds.t + pad * 0.5) this.vy += 120 * dt; else if (this.y > bounds.b - pad * 0.5) this.vy -= 120 * dt;
      // turning: flip direction when the horizontal velocity changes sign for real
      if (Math.abs(this.vx) > 8) this.dir = this.vx > 0 ? 1 : -1;
      this.turn += (this.dir - this.turn) * Math.min(1, dt * 4.2);
      const targetTilt = clamp(Math.atan2(this.vy, Math.max(30, Math.abs(this.vx))) * 0.7, -0.55, 0.55);
      this.tilt += (targetTilt - this.tilt) * Math.min(1, dt * 3);
      const spd = Math.hypot(this.vx, this.vy);
      this.phase += dt * (3.2 + spd * 0.045);
    }
    draw(ctx, alpha) {
      const sx = Math.abs(this.turn) < 0.04 ? 0.04 * Math.sign(this.turn || 1) : this.turn;   // never fully zero width
      AF.drawFish(ctx, this.spr, this.x, this.y, this.width, sx, this.phase, this.amp, this.tilt * (this.dir), this.z, alpha);
    }
  }
  AF.Fish = Fish;

  /* a cached glossy Aero bubble: clear in the middle, bright rim, white window highlight, a bounce of blue light underneath */
  AF.bubbleSprite = function (px) {
    const c = mk(px, px), g = c.getContext('2d'), r = px / 2;
    let gr = g.createRadialGradient(r, r, r * 0.55, r, r, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.00)'); gr.addColorStop(0.78, 'rgba(190,235,255,0.10)'); gr.addColorStop(0.93, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0.00)');
    g.fillStyle = gr; g.beginPath(); g.arc(r, r, r - 0.5, 0, TAU); g.fill();
    gr = g.createRadialGradient(r, r * 1.5, 0, r, r * 1.5, r * 0.7);               // blue light bouncing at the bottom
    gr.addColorStop(0, 'rgba(120,220,255,0.35)'); gr.addColorStop(1, 'rgba(120,220,255,0)');
    g.save(); g.beginPath(); g.arc(r, r, r - 1, 0, TAU); g.clip(); g.fillStyle = gr; g.fillRect(0, 0, px, px); g.restore();
    g.save(); g.translate(r * 0.62, r * 0.4); g.rotate(-0.6);                       // the specular window
    gr = g.createLinearGradient(0, -r * 0.18, 0, r * 0.18);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(1, 'rgba(255,255,255,0.1)');
    g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, r * 0.3, r * 0.14, 0, 0, TAU); g.fill(); g.restore();
    g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.arc(r * 1.35, r * 1.4, r * 0.06, 0, TAU); g.fill();
    return c;
  };

  /* any other cut-out (a shell, a bowl, a coral): trim it to its own alpha bounds, then make an "in the water" version
     (bluer, with a wet top-light) and a far version (blurred) so collage objects sit in the scene. */
  AF.makeObject = async function (src, meta) {
    meta = meta || {};
    const img = typeof src === 'string' ? await AF.loadImage(src) : src;
    const m = measure(img);
    const sw = m.x1 - m.x0, sh = m.y1 - m.y0, k = Math.min(1, (meta.maxWidth || 520) / Math.max(sw, sh * 0.8));
    const w = Math.max(2, Math.round(sw * k)), h = Math.max(2, Math.round(sh * k));
    const base = mk(w, h), g = base.getContext('2d'); g.imageSmoothingQuality = 'high';
    g.drawImage(img, m.x0, m.y0, sw, sh, 0, 0, w, h);
    const wet = mk(w, h), wg = wet.getContext('2d'); wg.drawImage(base, 0, 0);
    wg.globalCompositeOperation = 'source-atop';
    let gr = wg.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(255,255,255,0.30)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.04)'); gr.addColorStop(1, 'rgba(0,70,130,0.30)');
    wg.fillStyle = gr; wg.fillRect(0, 0, w, h);
    wg.fillStyle = 'rgba(40,150,210,0.14)'; wg.fillRect(0, 0, w, h);
    const far = mk(w * 0.5, h * 0.5), fg = far.getContext('2d'); fg.drawImage(wet, 0, 0, far.width, far.height);
    const fs = mk(far.width / 2.5, far.height / 2.5); fs.getContext('2d').drawImage(far, 0, 0, fs.width, fs.height);
    fg.clearRect(0, 0, far.width, far.height); fg.drawImage(fs, 0, 0, far.width, far.height);
    fg.globalCompositeOperation = 'source-atop'; fg.fillStyle = 'rgba(30,140,205,0.4)'; fg.fillRect(0, 0, far.width, far.height);
    return { w, h, aspect: w / h, base, wet, far, name: meta.name || '' };
  };

  /* A school: boids (separation, alignment, cohesion) plus food, fright and the pointer.
   *  Each fish steers by three little rules about its neighbours in the same group, then by what is going on in the tank:
   *    separation  do not bump into anyone         alignment   swim the way the group swims         cohesion   stay with the group
   *    food        swim to the nearest flake and eat it           fright   a splash or a click makes everyone near it dash away */
  class School {
    constructor() { this.fish = []; this.food = []; this.scares = []; this.onEat = null; this.time = 0; }
    populate(sprites, count, w, h, o) {
      o = o || {};
      const n = sprites.length; if (!n) return;
      // groups: a few shoals of small fish of one kind, and some loners that are bigger and nearer
      let g = 0;
      while (this.fish.length < count) {
        const spr = sprites[g % n];
        const shoal = (g % 3 !== 2);                         // two of every three groups are shoals
        const members = shoal ? 4 + Math.floor(Math.random() * 4) : 1;
        const z0 = shoal ? 0.35 + Math.random() * 0.55 : Math.random() * 0.35;
        const cx = Math.random() * w, cy = h * 0.2 + Math.random() * h * 0.6;
        for (let k = 0; k < members && this.fish.length < count; k++) {
          const f = new Fish(spr, { x: cx + (Math.random() - 0.5) * 120, y: cy + (Math.random() - 0.5) * 90, z: clamp(z0 + (Math.random() - 0.5) * 0.12, 0, 1),
            size: (shoal ? 125 : 230 + Math.random() * 110) * (o.sizeScale || 1) * (0.9 + Math.random() * 0.25), speed: shoal ? 50 + Math.random() * 18 : 34 + Math.random() * 30 });
          f.group = g; this.fish.push(f);
        }
        g++;
      }
    }
    drop(x, y) { this.food.push({ x, y, vy: 18 + Math.random() * 10, vx: (Math.random() - 0.5) * 8, life: 22, r: 2.2 + Math.random() * 1.6 }); }
    scare(x, y, power) { this.scares.push({ x, y, t: 0, power: power || 1 }); }
    update(dt, b, input) {
      input = input || {}; this.time += dt;
      const F = this.fish;
      for (const f of this.food) { f.vy += 0.5 * dt; f.x += (f.vx + Math.sin(this.time * 2 + f.y * 0.02) * 6) * dt; f.y += f.vy * dt; f.vy *= 1 - 0.1 * dt; f.life -= dt; }
      this.food = this.food.filter(f => f.life > 0 && f.y < b.b + 20);
      for (const s of this.scares) s.t += dt;
      this.scares = this.scares.filter(s => s.t < 1.6);
      const audio = input.audio || 0;                          // 0..1 loudness: the fish swim a little livelier
      for (const f of F) {
        f.update(dt, b, (me, d) => {
          let ax = 0, ay = 0, n = 0, avx = 0, avy = 0, cx = 0, cy = 0;
          for (const o of F) {
            if (o === me) continue;
            const dx = o.x - me.x, dy = o.y - me.y, dist = Math.hypot(dx, dy) || 1;
            if (Math.abs(o.z - me.z) > 0.28) continue;
            const sepR = (me.width + o.width) * 0.32;
            if (dist < sepR) { const k = (sepR - dist) / sepR; ax -= dx / dist * k * 170; ay -= dy / dist * k * 170; }
            if (o.group === me.group && dist < 280) { n++; avx += o.vx; avy += o.vy; cx += o.x; cy += o.y; }
          }
          if (n) {
            ax += (avx / n - me.vx) * 1.1; ay += (avy / n - me.vy) * 1.1;
            ax += (cx / n - me.x) * 0.55; ay += (cy / n - me.y) * 0.55;
          }
          // food: go for the nearest flake that is close enough, eat it when the mouth reaches it
          let best = null, bd = 460;
          for (const fl of this.food) { const dd = Math.hypot(fl.x - me.x, fl.y - me.y); if (dd < bd) { bd = dd; best = fl; } }
          me.seeking = !!best;
          if (best) {
            const hx = me.x + me.dir * me.width * 0.4, hy = me.y;
            const dx = best.x - hx, dy = best.y - hy, dist = Math.hypot(dx, dy) || 1;
            ax += dx / dist * 260; ay += dy / dist * 260;
            if (dist < Math.max(14, me.width * 0.16)) { best.life = 0; if (this.onEat) this.onEat(hx, hy, me); me.phase += 1.5; }
          }
          // the pointer: curious (swim to it) or shy (swim away), as the page decides
          if (input.pointer && input.pointer.active) {
            const dx = input.pointer.x - me.x, dy = input.pointer.y - me.y, dist = Math.hypot(dx, dy) || 1;
            if (input.pointer.mode === 'shy' && dist < 220) { const k = (220 - dist) / 220; ax -= dx / dist * k * 420; ay -= dy / dist * k * 300; }
            else if (input.pointer.mode === 'curious' && dist < 520 && dist > 90 && me.z < 0.6) { ax += dx / dist * 70; ay += dy / dist * 50; }
          }
          for (const s of this.scares) {
            const dx = me.x - s.x, dy = me.y - s.y, dist = Math.hypot(dx, dy) || 1;
            if (dist < 380) { const k = (1 - dist / 380) * (1 - s.t / 1.6) * s.power; ax += dx / dist * k * 900; ay += dy / dist * k * 500; }
          }
          me.steer(ax, ay, d);
          if (me.seeking) me.vy *= 1 + Math.min(1, d * 0.8);   // do not flatten the dive while chasing food
          me.phase += d * audio * 6;
        });
      }
      F.sort((a, b2) => b2.z - a.z);
    }
    draw(ctx, zMin, zMax) {
      for (const f of this.fish) if (f.z >= zMin && f.z <= zMax) f.draw(ctx, 1);
    }
    drawFood(ctx) {
      ctx.save();
      for (const f of this.food) {
        const g = ctx.createRadialGradient(f.x - 0.5, f.y - 0.5, 0, f.x, f.y, f.r * 1.6);
        g.addColorStop(0, 'rgba(255,240,190,1)'); g.addColorStop(0.6, 'rgba(240,170,70,0.95)'); g.addColorStop(1, 'rgba(200,110,30,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * 1.6, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
  }
  AF.School = School;

  window.AeroFish = AF;
})();
