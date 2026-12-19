/* page-index.js : THE DESKTOP (the branch). The dock and the welcome window each lead to a different page. */
(async function () {
  'use strict';
  const G = AeroGlass, C = AeroChrome, $ = s => document.querySelector(s);
  const picks = await AeroPicks.load();
  const stageP = AeroStage.start({
    mode: 'desktop', fishCount: 16, audio: true, pointerMode: 'curious',
    onClick(x, y, scene) { if (!scene.popAt(x, y)) { scene.spawnBubbles(x, y, 5, 26, 0.8); scene.school.scare(x, y, 0.25); } },
  });
  const win = $('#welcome');

  C.menubar({
    app: 'Aero Desktop',
    appMenu: C.menus.app('Aero Desktop'),
    menus: [
      { label: 'File', items: [{ label: 'Open Music…', href: 'music.html', key: '⌘O' }, { label: 'Open Aquarium…', href: 'aquarium.html' }, { sep: 1 }, { label: 'Empty Trash…', href: 'trash.html' }] },
      { label: 'View', items: [{ label: 'Next Wallpaper', key: '⌘]', action: () => stageP.then(s => s.nextBackground(1)) }, { label: 'Previous Wallpaper', key: '⌘[', action: () => stageP.then(s => s.nextBackground(-1)) }] },
      { label: 'Go', items: C.menus.go('desktop') },
      { label: 'Window', items: [{ label: 'Show Welcome', action: () => win.classList.remove('closed') }] },
      { label: 'Help', items: [{ label: 'About This Mac', href: 'about.html' }] },
    ],
  });

  const img = C.dockImages(picks);
  const glyph = d => '<svg class="di" viewBox="0 0 24 24"><path fill="#fff" d="' + d + '"/></svg>';
  const dock = C.dock([
    { label: 'Aquarium', href: 'aquarium.html', hue: 188, img: img.aquarium, svg: glyph('M2 12c3-5 8-6 12-3l4-3v12l-4-3c-4 3-9 2-12-3z') },
    { label: 'Music', href: 'music.html', hue: 214, img: img.music, svg: glyph('M9 3v11.3A3.5 3.5 0 107 17.5V8l9-2v6.3a3.5 3.5 0 102 3.2V3z') },
    { label: 'About This Mac', href: 'about.html', hue: 122, img: img.about, svg: glyph('M12 2a10 10 0 100 20 10 10 0 000-20zm1 15h-2v-6h2zm0-8h-2V7h2z') },
    { sep: 1 },
    { label: 'Trash', href: 'trash.html', hue: 205, img: img.trash, svg: glyph('M6 7h12l-1 13H7zM9 3h6l1 2h4v2H4V5h4z') },
  ], picks);
  G.lens(dock, { like: 'pill', blur: 0.9, saturate: 1.25, brightness: 1.05 });

  // the welcome window: draggable glass with a lens
  const place = () => G.place(win, Math.max(16, innerWidth - win.offsetWidth - 56), Math.max(44, Math.min(70, innerHeight * 0.08)));
  place(); addEventListener('resize', place);
  G.draggable(win, '.win-bar');
  G.lens(win, { like: 'pill', blur: 0.9, saturate: 1.25, brightness: 1.05 });
  $('#wclose').addEventListener('click', () => win.classList.add('closed'));
  C.pill().then(p => p && G.lens(p, { like: 'pill', blur: 0.9, saturate: 1.25, brightness: 1.05 }));
  const scene = await stageP; window.__aero = { scene, stats: AeroStage.stats, quality: AeroStage.quality };
})();
