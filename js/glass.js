/* glass.js : Liquid Glass for the browser.
 *
 * How the glass works (plain version):
 *   - CSS `backdrop-filter` blurs and saturates whatever is BEHIND a panel (that is the frosted part).
 *   - The LENS: real glass bends the picture most near its edge. We build a "displacement map", a small picture whose
 *     red and green values say "look this many pixels left/right and up/down", strongest at the edge, zero in the middle.
 *     An SVG filter (feDisplacementMap) reads that map and shoves the pixels behind the panel, and we run it three
 *     times with slightly different strengths for the red, green and blue channels so the edge gets a fine colour
 *     fringe, like a real lens. Chromium supports SVG filters inside backdrop-filter; Safari and Firefox do not, so
 *     there the panel falls back to blur + saturate + the same specular rim (a lit edge), which still looks like glass.
 *   - The SPECULAR RIM is a thin ring painted with a conic gradient whose bright side points at the light.
 *     The light is the pointer (or a slowly circling sun when you are idle); every frame we update each panel's CSS
 *     variables (--la angle, --gx/--gy glare position) so the highlight slides around the edge as the light moves.
 */
(function () {
  'use strict';
  const G = {};
  const NS = 'http://www.w3.org/2000/svg';
  const ua = navigator.userAgent;
  const chromium = !!(window.chrome) || /Chrom(e|ium)\//.test(ua) && !/Edg\/.*Safari\/.*Version/.test(ua);
  G.refraction = !/[?&]norefract=1/.test(location.search) && chromium && !!(window.CSS && CSS.supports && CSS.supports('backdrop-filter', 'url(#a)') );
  document.documentElement.classList.add(G.refraction ? 'has-refraction' : 'no-refraction');

  let defs = null;
  function svgDefs() {
    if (defs) return defs;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    defs = document.createElementNS(NS, 'defs'); svg.appendChild(defs); document.body.appendChild(svg);
    return defs;
  }

  /* signed distance from a point to a rounded rectangle (negative inside) and its outward normal */
  function sdf(px, py, cx, cy, hw, hh, r) {
    const dx = px - cx, dy = py - cy;
    const qx = Math.abs(dx) - (hw - r), qy = Math.abs(dy) - (hh - r);
    const ox = Math.max(qx, 0), oy = Math.max(qy, 0), len = Math.hypot(ox, oy);
    const d = len + Math.min(Math.max(qx, qy), 0) - r;
    let nx, ny;
    if (len > 1e-6) { nx = Math.sign(dx) * ox / len; ny = Math.sign(dy) * oy / len; }
    else if (qx > qy) { nx = Math.sign(dx) || 1; ny = 0; } else { nx = 0; ny = Math.sign(dy) || 1; }
    return [d, nx, ny];
  }

  /* the displacement map: 128 = no shift. Inside the edge band the pixels are told to look INWARD (towards the middle),
     more strongly the closer to the edge, along a convex lens profile (a quarter circle), so the rim shows a magnified,
     stretched slice of what is a little further inside. */
  function lensMap(w, h, radius, bezel, curve, scale, dome, pad) {
    pad = pad || 0;
    const W = w + 2 * pad, H = h + 2 * pad;                   // the map is a little larger than the panel so it can slide (the tilt)
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'), img = g.createImageData(W, H), d = img.data;
    const hw = w / 2, hh = h / 2, r = Math.min(radius, hw, hh), mx = W / 2, my = H / 2;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const [sd, nx, ny] = sdf(x + 0.5, y + 0.5, mx, my, hw, hh, r);
      const depth = -sd;                                   // 0 at the edge .. positive inside
      let vx = 0, vy = 0;
      if (dome) {                                          // gentle magnification across the whole face: sample a little nearer the centre
        const k = dome / (scale * 127 / 255);               // `dome` is pixels of shift at the very edge
        vx = -((x + 0.5 - mx) / hw) * k; vy = -((y + 0.5 - my) / hh) * k;
      }
      if (depth < bezel) {
        const u = 1 - Math.max(0, depth) / bezel;          // 1 at the edge .. 0 at the inner border of the bezel
        // convex lens: the surface slope is steep at the rim and flat inside: s = 1 - sqrt(1 - u^2) style, shaped by `curve`
        const s = Math.pow(u, curve);
        vx += -nx * s; vy += -ny * s;                      // inward
        vx = Math.max(-1, Math.min(1, vx)); vy = Math.max(-1, Math.min(1, vy));
      }
      const i = (y * W + x) * 4;
      d[i] = 128 + vx * 127; d[i + 1] = 128 + vy * 127; d[i + 2] = 128; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  }
  /* a piece of a map as its own small picture: each filter band only decodes the part it needs */
  function cropURL(c, x, y, w, h) { const t = document.createElement('canvas'); t.width = w; t.height = h; t.getContext('2d').drawImage(c, x, y, w, h, 0, 0, w, h); return t.toDataURL('image/png'); }

  let uid = 0; const lenses = new Map();
  G.q = { center: true, ring: true };                          // quality switches set by the quality controller (aero-stage.js): centre filter on/off, SVG refraction on/off
  const mapCache = new Map();
  /* One SVG filter = the three displacement passes (red, green, blue strengths differ slightly: the colour fringe) + a tiny blur. */
  function makeFilter(o, bw, bh) {
    const id = 'lgf' + (++uid), filter = document.createElementNS(NS, 'filter');
    filter.setAttribute('id', id); filter.setAttribute('filterUnits', 'userSpaceOnUse'); filter.setAttribute('primitiveUnits', 'userSpaceOnUse'); filter.setAttribute('color-interpolation-filters', 'sRGB');
    filter.setAttribute('x', 0); filter.setAttribute('y', 0); filter.setAttribute('width', bw); filter.setAttribute('height', bh);
    const mk = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); filter.appendChild(n); return n; };
    const feImg = mk('feImage', { result: 'map', preserveAspectRatio: 'none' });
    const disp = [];
    if (o.chroma > 0) {                              // three passes: red, green, blue displaced by slightly different amounts = the colour fringe
      const chans = [['R', 1 - o.chroma, '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0'], ['G', 1, '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0'], ['B', 1 + o.chroma, '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0']];
      for (const [n, k, mat] of chans) {
        const dm = mk('feDisplacementMap', { in: 'SourceGraphic', in2: 'map', xChannelSelector: 'R', yChannelSelector: 'G', result: 'd' + n }); disp.push([dm, k]);
        mk('feColorMatrix', { in: 'd' + n, type: 'matrix', values: mat, result: 'c' + n });
      }
      mk('feBlend', { in: 'cR', in2: 'cG', mode: 'screen', result: 'rg' }); mk('feBlend', { in: 'rg', in2: 'cB', mode: 'screen', result: 'merged' });
    } else {                                         // one pass: three times cheaper (used on big panels)
      const dm = mk('feDisplacementMap', { in: 'SourceGraphic', in2: 'map', xChannelSelector: 'R', yChannelSelector: 'G', result: 'merged' }); disp.push([dm, 1]);
    }
    const post = mk('feGaussianBlur', { in: 'merged', stdDeviation: o.post });   // softens the nearest-neighbour sampling of the displacement
    svgDefs().appendChild(filter);
    return { id, filter, feImg, disp, post };
  }
  /* give a panel a lens. opts: { radius, bezel, scale, chroma, blur, saturate, brightness, curve, like:'pill', ring:'auto'|true|false }
     SMALL panels (dock, bars, pill capsule) get the full lens over their whole face.
     BIG panels (the player, windows) get the SVG refraction ONLY in a bezel ring: four thin band elements, each with its own small filter region,
     and a cheap blur in the centre (the middle of a big window is covered by lists and cover art anyway). The filter cost is the area it runs over,
     and it re-runs every frame because the sea behind changes, so a ring is about 4x cheaper than the whole face. */
  G.lens = function (el, opts) {
    el.classList.add('has-lens');
    /* The filtered backdrop lives on its own child layer (.lg-fx), NOT on the panel itself, so a scrolling list inside the panel never forces the lens to re-render. */
    let fx = el.querySelector(':scope > .lg-fx');
    if (!fx) { fx = document.createElement('div'); fx.className = 'lg-fx'; fx.setAttribute('aria-hidden', 'true'); el.prepend(fx); }
    el.style.webkitBackdropFilter = 'none'; el.style.backdropFilter = 'none';
    if (!G.refraction) { const f = 'blur(5px) saturate(1.45) brightness(1.08)'; fx.style.webkitBackdropFilter = f; fx.style.backdropFilter = f; return null; }
    const o = Object.assign({ radius: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 30, post: 0.45, bezel: 34, scale: 70, chroma: 0.08, blur: 1.5, saturate: 1.25, brightness: 1.05, curve: 2.6, dome: 8, ring: 'auto' }, opts || {});
    const state = { el, fx, o, filters: [], nodes: [], w: 0, h: 0, pad: 18, tx: 0, ty: 0, ringMode: false, mapKey: '', mapUrl: '' };
    /* the tilt: slide the displacement map a few pixels so the lens centre follows the pointer a little (each band shows its own part of the map) */
    state.setTilt = function (tx, ty, force) {
      if (!force && Math.abs(tx - state.tx) < 0.03 && Math.abs(ty - state.ty) < 0.03) return;
      state.tx = tx; state.ty = ty;
      for (const f of state.filters) { f.feImg.setAttribute('x', (tx - state.pad).toFixed(2)); f.feImg.setAttribute('y', (ty - state.pad).toFixed(2)); }
    };
    lenses.set(el, state);
    const plain = (b) => 'blur(' + b + 'px) saturate(' + state.o.saturate + ') brightness(' + state.o.brightness + ')';
    state.applyFilters = function () {          // cheap: only style strings; called again when the quality controller changes G.q
      const refract = G.q.ring !== false;
      state.filters.forEach((f, i) => {
        const bf = refract ? 'blur(' + state.o.blur + 'px) url(#' + f.id + ') saturate(' + state.o.saturate + ') brightness(' + state.o.brightness + ')' : plain(2);
        f.node.style.webkitBackdropFilter = bf; f.node.style.backdropFilter = bf;
      });
      if (state.centerNode) { const c = G.q.center === false ? 'none' : plain(state.o.blur); state.centerNode.style.webkitBackdropFilter = c; state.centerNode.style.backdropFilter = c; }
    };
    function clearAll() { for (const f of state.filters) f.filter.remove(); state.filters = []; state.nodes.forEach(n => n.remove()); state.nodes = []; state.centerNode = null; fx.style.overflow = ''; fx.style.webkitBackdropFilter = ''; fx.style.backdropFilter = ''; }
    function rebuild() {
      const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
      if (!w || !h) return;
      state.w = w; state.h = h;
      const m = Math.min(w, h), pad = state.pad;
      state.ringMode = state.o.ring === true || (state.o.ring === 'auto' && m > 300 && w * h > 120000);
      const O = state.o;
      if (state.ringMode) {                        // the strength of a 360 px pill-lens, but only across a band
        const b = Math.max(34, Math.min(56, m * 0.15));
        O.bezel = b; O.scale = (O.k || 1.0) * 2.2 * b; O.dome = 0; O.curve = 2.5; O.chroma = 0; O.post = 0.4; state.band = b;
      } else if (O.like === 'pill') {              // the pill's and the orbs' lens, scaled to this panel
        const me = Math.min(m, 360);
        O.bezel = Math.min(m / 2 - 1, 0.32 * me); O.scale = (O.k || 0.70) * me; O.dome = 0.145 * me; O.curve = 2.5; O.chroma = m > 200 ? 0.055 : 0.085; if (O.postAuto !== false) O.post = m < 120 ? 0 : 0.4;
      } else if (O.auto) { O.bezel = Math.max(34, Math.min(66, m * 0.17)); O.dome = Math.max(10, Math.min(28, m * 0.06)); O.scale = O.scaleAuto || Math.max(80, Math.min(112, m * 0.30)); }
      clearAll();
      const key = [w, h, O.radius, O.bezel, O.curve, O.scale, O.dome, pad].join('|');
      if (key !== state.mapKey) { state.mapKey = key; state.mapCanvas = mapCache.get(key) || lensMap(w, h, O.radius, O.bezel, O.curve, O.scale, O.dome, pad); mapCache.set(key, state.mapCanvas); if (mapCache.size > 6) mapCache.delete(mapCache.keys().next().value); }
      const regions = [];
      if (state.ringMode) {
        const b = state.band;
        fx.style.overflow = 'hidden';
        const mkNode = (cls, x, y, ww, hh) => { const n = document.createElement('div'); n.className = cls; n.style.cssText = 'position:absolute;left:' + x + 'px;top:' + y + 'px;width:' + ww + 'px;height:' + hh + 'px'; fx.appendChild(n); state.nodes.push(n); return n; };
        state.centerNode = mkNode('fx-center', b, b, w - 2 * b, h - 2 * b); state.centerNode.style.borderRadius = Math.max(0, O.radius - b) + 'px';
        regions.push([mkNode('fx-band', 0, 0, w, b), 0, 0, w, b], [mkNode('fx-band', 0, h - b, w, b), 0, h - b, w, b], [mkNode('fx-band', 0, b, b, h - 2 * b), 0, b, b, h - 2 * b], [mkNode('fx-band', w - b, b, b, h - 2 * b), w - b, b, b, h - 2 * b]);
      } else { regions.push([fx, 0, 0, w, h]); }
      for (const [node, bx, by, bw, bh] of regions) {
        const f = makeFilter(O, bw, bh); f.node = node; f.bx = bx; f.by = by;
        const url = cropURL(state.mapCanvas, bx, by, bw + 2 * pad, bh + 2 * pad);          // only this band's piece of the map
        f.feImg.setAttribute('width', bw + 2 * pad); f.feImg.setAttribute('height', bh + 2 * pad);
        f.feImg.setAttribute('href', url); f.feImg.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', url);
        for (const [dm, k] of f.disp) dm.setAttribute('scale', (O.scale * k).toFixed(2));
        state.filters.push(f);
      }
      state.setTilt(state.tx, state.ty, true);
      state.applyFilters();
    }
    state.update = function (patch) { Object.assign(state.o, patch || {}); state.mapKey = ''; rebuild(); };
    let t = 0;
    new ResizeObserver(() => { clearTimeout(t); t = setTimeout(rebuild, 60); }).observe(el);
    rebuild();
    return state;
  };
  /* the quality controller (aero-stage.js) tells the glass how much it may spend */
  G.setQuality = function (q) { Object.assign(G.q, q); for (const st of lenses.values()) if (st.applyFilters) st.applyFilters(); };
  addEventListener('aero-quality', e => G.setQuality(e.detail && e.detail.glass ? e.detail.glass : {}));

  /* make a panel draggable by itself or by a handle */
  G.draggable = function (el, handle, onMove) {
    const h = handle ? el.querySelector(handle) || el : el;
    let sx, sy, ox, oy, on = false;
    const pos = () => ({ x: parseFloat(el.style.getPropertyValue('--x')) || 0, y: parseFloat(el.style.getPropertyValue('--y')) || 0 });
    h.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('button,input,a,select,[data-nodrag]')) return;
      on = true; const p = pos(); sx = e.clientX; sy = e.clientY; ox = p.x; oy = p.y;
      el.classList.add('dragging'); h.setPointerCapture(e.pointerId);
      G.raise(el); e.preventDefault();
    });
    h.addEventListener('pointermove', e => {
      if (!on) return;
      const nx = ox + (e.clientX - sx), ny = oy + (e.clientY - sy);
      el.style.setProperty('--x', Math.max(-el.offsetWidth * 0.6, Math.min(innerWidth - el.offsetWidth * 0.4, nx)) + 'px');
      el.style.setProperty('--y', Math.max(26, Math.min(innerHeight - 40, ny)) + 'px');
      if (onMove) onMove(el);
    });
    const end = e => { if (!on) return; on = false; el.classList.remove('dragging'); try { h.releasePointerCapture(e.pointerId); } catch (_) {} };
    h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
  };
  let z = 10;
  G.raise = el => { el.style.zIndex = ++z; };
  G.place = (el, x, y) => { el.style.setProperty('--x', x + 'px'); el.style.setProperty('--y', y + 'px'); };

  /* The light is FIXED (a distant light from the upper left, with a few degrees of very slow sway). Nothing is drawn at or around the cursor.
     The POINTER does one physical thing: it tilts the glass. Each lens panel slides its displacement map a few pixels towards the pointer
     (eased), so the way it bends what is behind it shifts a little as you move; the rim highlight turns a few degrees with the same tilt. */
  G.light = { angle: 322 };
  const ptr = { x: innerWidth / 2, y: innerHeight / 2, seen: false };
  addEventListener('pointermove', e => { ptr.x = e.clientX; ptr.y = e.clientY; ptr.seen = true; }, { passive: true });
  function tickLight(now) {
    const sway = Math.sin(now / 1000 * 0.12) * 7;
    for (const el of document.querySelectorAll('.lg')) {
      const r = el.getBoundingClientRect(); if (!r.width) continue;
      let nx = 0, ny = 0;
      if (ptr.seen) { nx = Math.max(-1, Math.min(1, (ptr.x - (r.left + r.width / 2)) / (innerWidth * 0.45))); ny = Math.max(-1, Math.min(1, (ptr.y - (r.top + r.height / 2)) / (innerHeight * 0.45))); }
      const st = lenses.get(el);
      if (st) st.setTilt(st.tx + (nx * st.pad * 0.9 - st.tx) * 0.12, st.ty + (ny * st.pad * 0.9 - st.ty) * 0.12);
      const ang = G.light.angle + sway + nx * 8 + ny * 4, rad = ang * Math.PI / 180;
      el.style.setProperty('--la', ang.toFixed(1) + 'deg');
      el.style.setProperty('--gx', (50 + 46 * Math.sin(rad)).toFixed(1) + '%'); el.style.setProperty('--gy', (50 - 46 * Math.cos(rad)).toFixed(1) + '%');
    }
    requestAnimationFrame(tickLight);
  }
  requestAnimationFrame(tickLight);

  /* menu-bar clock */
  G.clock = function (sel) {
    const el = document.querySelector(sel); if (!el) return;
    const f = () => { const d = new Date(); el.textContent = d.toLocaleDateString([], { weekday: 'short' }) + ' ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
    f(); setInterval(f, 15000);
  };
  window.AeroGlass = G;
})();
