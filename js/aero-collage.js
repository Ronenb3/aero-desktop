/* aero-collage.js : album covers (and any square collage) made on the fly from the owner's picks.
 *   AeroCollage.render(canvas, seed, picks)   draws a layered collage: a crop of a backdrop photo, tinted; big cut-out objects with
 *   shadows; fish crossing; glossy bubbles; a wet highlight. The same seed always gives the same picture, so every song keeps its cover.
 * If a track in tracks.json has a real "cover" image file it is used instead; this is what shows when it has none. */
(function () {
  'use strict';
  const AF = window.AeroFish, TAU = Math.PI * 2;
  const cache = new Map();
  const load = (url, kind) => { const k = kind + url; if (!cache.has(k)) cache.set(k, (kind === 'fish' ? AF.makeSprite(url) : kind === 'obj' ? AF.makeObject(url, { maxWidth: 700 }) : AF.loadImage(url)).catch(() => null)); return cache.get(k); };
  function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const AeroCollage = { hash(str) { let h = 2166136261; for (const c of String(str)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; } };
  AeroCollage.render = async function (canvas, seed, picks, size) {
    const S = size || 600; canvas.width = S; canvas.height = S;
    const g = canvas.getContext('2d'), r = rng(seed);
    const hue = [195, 210, 175, 225, 150, 200][seed % 6];
    let gr = g.createLinearGradient(0, 0, S * 0.3, S); gr.addColorStop(0, 'hsl(' + hue + ',90%,78%)'); gr.addColorStop(0.55, 'hsl(' + hue + ',85%,48%)'); gr.addColorStop(1, 'hsl(' + (hue + 20) + ',90%,22%)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    // 1. backdrop photo crop
    const bgs = picks.background; if (bgs.length) {
      const img = await load(bgs[Math.floor(r() * bgs.length)].url, 'img');
      if (img) { const cw = img.width * (0.45 + r() * 0.35), ch = cw * (img.height / img.width) * 0; const side = Math.min(img.width, img.height) * (0.5 + r() * 0.4);
        g.globalAlpha = 0.92; g.drawImage(img, r() * (img.width - side), r() * (img.height - side), side, side, 0, 0, S, S); g.globalAlpha = 1; }
    }
    // 2. tint: multiply the hue in, then lift the top with light
    g.globalCompositeOperation = 'soft-light'; g.fillStyle = 'hsl(' + hue + ',95%,55%)'; g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'source-over';
    gr = g.createRadialGradient(S * (0.25 + r() * 0.5), -S * 0.1, 0, S * 0.5, -S * 0.1, S * 1.1); gr.addColorStop(0, 'rgba(255,255,240,0.65)'); gr.addColorStop(0.5, 'rgba(180,235,255,0.18)'); gr.addColorStop(1, 'rgba(0,50,120,0.3)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    // 3. god rays
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) { const x0 = S * (0.1 + r() * 0.8), w0 = S * (0.04 + r() * 0.09), x1 = x0 + (r() - 0.3) * S * 0.5;
      const lg = g.createLinearGradient(0, 0, 0, S); lg.addColorStop(0, 'rgba(240,252,255,0.15)'); lg.addColorStop(1, 'rgba(240,252,255,0)'); g.fillStyle = lg;
      g.beginPath(); g.moveTo(x0 - w0 / 2, 0); g.lineTo(x0 + w0 / 2, 0); g.lineTo(x1 + w0 * 2, S); g.lineTo(x1 - w0 * 2, S); g.fill(); }
    g.restore();
    // 4. big cut-out objects
    const objs = picks.cutout; const nObj = Math.min(objs.length, 2 + (r() < 0.5 ? 1 : 0));
    const order = objs.slice().sort(() => r() - 0.5).slice(0, nObj);
    for (let i = 0; i < order.length; i++) {
      const o = await load(order[i].url, 'obj'); if (!o) continue;
      const hh = S * (i === 0 ? 0.66 : 0.4) * (0.85 + r() * 0.25), ww = Math.min(hh * o.aspect, S * (i === 0 ? 0.75 : 0.5)), h2 = ww / o.aspect;
      g.save(); g.translate(S * (i === 0 ? 0.3 + r() * 0.4 : 0.15 + r() * 0.7), S * (i === 0 ? 0.5 + r() * 0.2 : 0.62 + r() * 0.2)); g.rotate((r() - 0.5) * (i === 0 ? 0.5 : 0.9));
      g.shadowColor = 'rgba(0,30,80,0.55)'; g.shadowBlur = S * 0.05; g.shadowOffsetY = S * 0.03;
      g.drawImage(o.wet, -ww / 2, -h2 / 2, ww, h2); g.restore();
    }
    // 5. fish
    const fish = picks.fish.slice().sort(() => r() - 0.5).slice(0, 3);
    for (let i = 0; i < fish.length; i++) {
      const f = await load(fish[i].url, 'fish'); if (!f) continue;
      const fw = S * (i === 0 ? 0.52 : 0.28) * (0.85 + r() * 0.3), fh = fw / f.aspect, flip = r() < 0.5;
      g.save(); g.translate(S * (0.2 + r() * 0.6), S * (0.2 + r() * 0.55)); g.rotate((r() - 0.5) * 0.5); if (flip) g.scale(-1, 1);
      g.shadowColor = 'rgba(0,30,80,0.45)'; g.shadowBlur = S * 0.03; g.shadowOffsetY = S * 0.02;
      g.drawImage(i === 0 ? f.near : f.mid, -fw / 2, -fh / 2, fw, fh); g.restore();
    }
    // 6. bubbles
    const bs = [AF.bubbleSprite(64), AF.bubbleSprite(128)];
    for (let i = 0; i < 18; i++) { const rr = S * (0.012 + Math.pow(r(), 2.5) * 0.09); g.globalAlpha = 0.5 + r() * 0.45; g.drawImage(rr > S * 0.05 ? bs[1] : bs[0], S * r() - rr, S * r() - rr, rr * 2, rr * 2); }
    g.globalAlpha = 1;
    // 7. wet gloss
    gr = g.createLinearGradient(0, 0, 0, S * 0.5); gr.addColorStop(0, 'rgba(255,255,255,0.28)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr;
    g.beginPath(); g.ellipse(S / 2, -S * 0.34, S * 0.95, S * 0.78, 0, 0, TAU); g.fill();
    return canvas;
  };
  /* the cover slot: the track's own art (library /art, or "cover" in tracks.json) when there is one, else a collage made from the picks */
  AeroCollage.cover = async function (canvas, img, track, picks, size, A) {
    const url = (A && A.artFor ? A.artFor(track) : (track && (track.art || track.cover))) || '';
    const collage = async () => { img.hidden = true; canvas.hidden = false; await AeroCollage.render(canvas, AeroCollage.hash((track.album_id || '') + track.album + track.title), picks, size); };
    if (!url) return collage();
    await new Promise(res => { img.onload = () => { img.hidden = false; canvas.hidden = true; res(); }; img.onerror = () => { collage().then(res); }; img.src = url; });
  };
  window.AeroCollage = AeroCollage;
})();
