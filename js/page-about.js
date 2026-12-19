/* page-about.js : ABOUT THIS MAC. Lists every picture in the site with its maker, source and licence, read from
 * assets/picked/picks.json (the owner's own picks) and assets/placeholder/placeholder.json (temporary ones, marked). Red button: back to the desktop. */
(async function () {
  'use strict';
  const G = AeroGlass, C = AeroChrome, $ = s => document.querySelector(s);
  const stageP = AeroStage.start({ mode: 'desktop', fishCount: 10, audio: true, pointerMode: 'curious', bigWindow: true });
  C.menubar({ app: 'About This Mac', appMenu: C.menus.app('About'), menus: [{ label: 'File', items: [{ label: 'Close', href: 'index.html', key: '⌘W' }] }, { label: 'Go', items: C.menus.go('about') }] });
  const win = $('#about');
  const place = () => G.place(win, Math.max(8, (innerWidth - win.offsetWidth) / 2), Math.max(34, (innerHeight - win.offsetHeight) / 2 + 14));
  place(); addEventListener('resize', place); G.draggable(win, '.win-bar');
  G.lens(win, { like: 'pill', blur: 0.9, saturate: 1.25, brightness: 1.05 });
  const picks = await AeroPicks.load();
  const img = C.dockImages(picks).about; if (img) $('#aimg').src = img; else $('#aimg').remove();
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const mine = picks.all.filter(p => !p.placeholder), tmp = picks.all.filter(p => p.placeholder);
  const usedTemp = tmp.filter(p => picks.usingPlaceholders[p.role]);
  const list = mine.concat(usedTemp);
  $('#npics').textContent = list.length + ' pictures credited below' + (usedTemp.length ? ' (' + usedTemp.length + ' are temporary placeholders until the final picks are in)' : '') + '. Cut-outs, collages and album covers are made from them in the page.';
  const rows = list.map(p => '<li class="credit"><img alt="" loading="lazy" src="' + esc(p.role === 'background' ? p.url : p.url) + '"><div><b>' + esc(p.title || p.id) + (p.placeholder ? '<span class="tmp">placeholder</span>' : '') + '</b>' +
    (p.credit ? esc(p.credit) : (p.maker ? esc(p.maker) + (p.date ? ', ' + esc(p.date) : '') + ' · ' : '') + esc(p.sourceName || '')) + (p.credit && p.licence && p.credit.toLowerCase().indexOf(String(p.licence).toLowerCase()) >= 0 ? '' : ' · <strong>' + esc(p.licence || 'licence: see source') + '</strong>') +
    (/^https?:/.test(p.source) ? '<br><a href="' + esc(p.source) + '" target="_blank" rel="noopener noreferrer">' + esc(p.source) + '</a>' : '') + '</div></li>');
  rows.push('<li class="credit"><div style="grid-column:1/3"><b>p5.js 1.9.4</b>The Processing Foundation, LGPL 2.1, <a href="js/p5.min.js">js/p5.min.js</a>, loaded from this folder.</div></li>');
  $('#credits').innerHTML = rows.join('');
  const scene = await stageP; window.__aero = { scene, stats: AeroStage.stats, quality: AeroStage.quality };
})();
