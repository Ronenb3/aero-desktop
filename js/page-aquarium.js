/* page-aquarium.js : THE TANK. A school of fish that follows three small rules (boids), food, bubbles, a shy/curious pointer. */
(async function () {
  'use strict';
  const G = AeroGlass, C = AeroChrome, $ = s => document.querySelector(s);
  let tool = 'food';
  const stageP = AeroStage.start({
    mode: 'aquarium', fishCount: 30, audio: true, pointerMode: 'curious',
    onClick(x, y, scene) {
      $('#hint').style.opacity = 0;
      if (tool === 'food') { for (let i = 0; i < 7; i++) scene.school.drop(x + (Math.random() - 0.5) * 50, y + Math.random() * 14); }
      else { scene.spawnBubbles(x, y, 9, 40, 1.1); scene.school.scare(x, y, 0.8); }
    },
  });
  C.menubar({
    app: 'Aquarium', appMenu: C.menus.app('Aquarium'),
    menus: [
      { label: 'File', items: [{ label: 'Close Tank', href: 'index.html', key: '⌘W' }] },
      { label: 'Tank', items: [{ label: 'Feed', action: () => setTool('food') }, { label: 'Blow bubbles', action: () => setTool('bubbles') }, { sep: 1 }, { label: 'Next background', action: () => stageP.then(s => s.nextBackground(1)) }] },
      { label: 'Go', items: C.menus.go('aquarium') },
    ],
  });
  const bar = $('#toolbar'); G.lens(bar, { like: 'pill', blur: 0.9, saturate: 1.25, brightness: 1.05 });
  C.pill().then(p => p && G.lens(p, { like: 'pill', blur: 0.9, saturate: 1.25, brightness: 1.05 }));
  function setTool(t) { tool = t; $('#tFood').classList.toggle('on', t === 'food'); $('#tBub').classList.toggle('on', t === 'bubbles'); }
  $('#tFood').onclick = () => setTool('food'); $('#tBub').onclick = () => setTool('bubbles');
  $('#hide').onclick = () => { $('#hint').style.opacity = 0; };
  const scene = await stageP;
  setTimeout(() => { $('#hint').style.opacity = 0; }, 9000);
  const count = $('#count'); count.textContent = scene.school.fish.length;
  function setCount(n) {
    n = Math.max(6, Math.min(60, n)); const F = scene.school.fish;
    while (F.length > n) F.splice(Math.floor(Math.random() * F.length), 1);
    if (F.length < n && scene.sprites.length) {
      const have = F.length; scene.school.populate(scene.sprites, n, innerWidth, innerHeight);
    }
    count.textContent = scene.school.fish.length;
  }
  $('#less').onclick = () => setCount(scene.school.fish.length - 4); $('#more').onclick = () => setCount(scene.school.fish.length + 4);
  window.__aero = { scene, stats: AeroStage.stats, quality: AeroStage.quality };
})();
