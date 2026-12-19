/* aero-stage.js : starts p5, hands its canvas to an AeroScene, and keeps the whole page smooth.
 * p5 supplies setup() (once) and draw() (every frame, ideally 60 times a second). All the drawing is in aero-scene.js.
 * usage: AeroStage.start({ mode:'desktop', fishCount:16, audio:true, pointerMode:'curious', bigWindow:false, onClick(x,y,scene){}, onFrame(scene,dt){} }) -> Promise<scene>
 *
 * WHY THIS FILE ALSO DOES "QUALITY". The glass panels bend the sea behind them with SVG filters. The sea changes every frame, so the browser has to
 * recompute those filters every frame, which is the expensive part on a Retina screen. So:
 *   - the sea is drawn at a lower resolution than the screen (the browser stretches it; it is soft water anyway),
 *   - when a big window covers the sea it is drawn at 30 frames a second (the filters then run 30 times a second, not 60),
 *   - while a list is scrolling the sea is held still (nothing changes behind the glass, so nothing is recomputed),
 *   - it stops completely when the tab is hidden,
 *   - and an automatic QUALITY CONTROLLER watches the frame rate: if frames are slower than ~20 ms for about a second it steps down one level
 *     (sea resolution, then frame rate, then centre glass filter, then refraction); when things are calm for a few seconds it steps back up.
 * ?quality=high|auto|low picks the mode (remembered for the tab). */
(function () {
  'use strict';
  const S = { frames: [], scene: null, level: 3, mode: 'auto', holdUntil: 0 };
  /* level 0 .. 4. glass = what the glass may spend (see glass.js setQuality) */
  const LEVELS = [
    { name: 'low',  density: 0.5,  fps: 20, glass: { center: false, ring: false } },    // no SVG refraction at all, plain blur
    { name: 'lite', density: 0.5,  fps: 30, glass: { center: false, ring: true } },
    { name: 'mid',  density: 0.75, fps: 30, glass: { center: false, ring: true } },     // where a big window (the player) starts
    { name: 'good', density: 1,    fps: 60, glass: { center: false, ring: true } },     // where the other pages start (capped to 30 when a big window covers the sea)
    { name: 'high', density: 1.5,  fps: 60, glass: { center: true,  ring: true } },     // + a blur/saturate filter over the whole middle of big panels
  ];
  const qs = new URLSearchParams(location.search).get('quality');
  try { if (qs) sessionStorage.setItem('aero.quality', qs); } catch (e) {}
  const modeStr = qs || (function () { try { return sessionStorage.getItem('aero.quality'); } catch (e) { return null; } })() || 'auto';
  const names = LEVELS.map(l => l.name);
  S.mode = modeStr === 'auto' || names.includes(modeStr) ? modeStr : 'auto';       // 'auto', or a fixed level by name: low | lite | mid | good | high
  S.stats = function () {
    const a = S.frames.slice(-300).slice().sort((x, y) => x - y);
    if (!a.length) return null;
    const avg = a.reduce((s, v) => s + v, 0) / a.length;
    return { frames: S.frames.length, avgMs: +avg.toFixed(2), medianMs: +a[a.length >> 1].toFixed(2), p95Ms: +a[Math.floor(a.length * 0.95)].toFixed(2), maxMs: +a[a.length - 1].toFixed(2), fpsAvg: +(1000 / avg).toFixed(1) };
  };
  S.hold = ms => { S.holdUntil = performance.now() + (ms || 200); };       // freeze the sea for a moment (a list is scrolling)
  S.quality = () => ({ level: S.level, name: LEVELS[S.level].name, mode: S.mode, density: S.density, fps: S.fps, bigWindow: !!S.big });
  S.start = function (opts) {
    opts = opts || {};
    S.big = !!opts.bigWindow;
    return new Promise(resolve => {
      new p5(p => {
        let scene = null, lastRaf = 0, lastDraw = 0, ready = false, readyAt = 0, lastChange = 0;
        const jank = { bad: 0, good: 0, wait: 4000, lastDown: -1e9 };
        function apply(level) {
          level = Math.max(0, Math.min(4, level)); S.level = level;
          const L = LEVELS[level], dpr = window.devicePixelRatio || 1;
          const density = Math.min(L.density, dpr);
          S.fps = S.big ? Math.min(30, L.fps) : L.fps;
          if (S.density !== density) { S.density = density; p.pixelDensity(density); AeroFish.setPixelScale(density); }
          lastChange = performance.now();
          window.dispatchEvent(new CustomEvent('aero-quality', { detail: { level, name: L.name, density, fps: S.fps, glass: L.glass } }));
        }
        p.setup = async () => {
          const c = p.createCanvas(innerWidth, innerHeight); c.parent(opts.parent || 'stage');
          p.frameRate(60);
          apply(S.mode === 'auto' ? (S.big ? 2 : 3) : names.indexOf(S.mode));
          scene = new AeroScene({ mode: opts.mode, fishCount: opts.fishCount, pointerMode: opts.pointerMode, dim: opts.dim });
          S.scene = scene;
          const picks = await AeroPicks.load();
          await scene.init(innerWidth, innerHeight, picks);
          scene.picks = picks;
          ready = true; readyAt = performance.now(); resolve(scene);
        };
        p.windowResized = () => { p.resizeCanvas(innerWidth, innerHeight); if (scene) scene.resize(innerWidth, innerHeight); };
        document.addEventListener('visibilitychange', () => { if (document.hidden) p.noLoop(); else { lastRaf = lastDraw = 0; p.loop(); } });   // a hidden tab draws nothing
        p.draw = () => {
          if (!ready || document.hidden) return;
          const now = performance.now(), raw = lastRaf ? now - lastRaf : 16.7; lastRaf = now;
          if (raw < 400) { S.frames.push(raw); if (S.frames.length > 2000) S.frames.splice(0, 1000); }
          // ---- the quality controller (auto mode): watch how late frames arrive
          if (S.mode === 'auto' && raw < 400 && now > S.holdUntil + 300 && now - readyAt > 3500 && now - lastChange > 1800) {   // not while loading, and settle after each change
            if (raw > 20) jank.bad += Math.min(raw, 50); else jank.bad = Math.max(0, jank.bad - raw * 0.5);
            if (raw < 18.5) jank.good += raw; else jank.good = 0;
            if (jank.bad > 1000 && S.level > 0) { apply(S.level - 1); jank.bad = 0; jank.good = 0; jank.lastDown = now; jank.wait = Math.min(40000, jank.wait * 2); }
            else if (jank.good > jank.wait && S.level < 3 && now - jank.lastDown > jank.wait) { apply(S.level + 1); jank.good = 0; }
          }
          if (now < S.holdUntil) return;                                          // the sea is held still while a list scrolls
          const gap = 1000 / (S.fps || 60);
          if (lastDraw && now - lastDraw < gap - 3) return;                       // frame-rate cap
          const dt = Math.min(0.08, lastDraw ? (now - lastDraw) / 1000 : 0.0167); lastDraw = now;
          if (opts.audio && window.AeroAudio) scene.audio = AeroAudio.level();
          scene.update(dt);
          scene.draw(p.drawingContext);
          if (opts.onFrame) opts.onFrame(scene, dt);
        };
      });
      addEventListener('pointermove', e => { if (!S.scene) return; const p = S.scene.pointer; p.x = e.clientX; p.y = e.clientY; p.active = true; });
      document.addEventListener('pointerleave', () => { if (S.scene) S.scene.pointer.active = false; });
      addEventListener('pointerdown', e => {
        if (!S.scene || e.target.closest('.lg,.aqua-window,.dock,.menubar,button,a,input,.pill-ui,.alert')) return;
        if (opts.onClick) opts.onClick(e.clientX, e.clientY, S.scene, e);
      });
    });
  };
  window.AeroStage = S;
})();
