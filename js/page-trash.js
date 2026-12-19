/* page-trash.js : THE DEAD END. Every button on this page only moves things around; none of them go anywhere.
 * The menu bar is greyed out. The only way out is the browser's Back button. */
(async function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const stageP = AeroStage.start({ mode: 'desktop', fishCount: 12, dim: 0.55, pointerMode: 'shy' });
  const nav = AeroChrome.menubar({ app: 'Trash', appMenu: [{ label: 'Trash has quit', disabled: true }], menus: [{ label: 'File', items: [] }, { label: 'Edit', items: [] }, { label: 'View', items: [] }] });
  nav.classList.add('dead'); nav.querySelector('.mb-logo-link').removeAttribute('href');
  const picks = await AeroPicks.load(), img = AeroChrome.dockImages(picks).trash;
  if (img) $('#trashimg').src = img; else $('#trashimg').remove();
  const alertEl = $('#alert'), ico = $('#ico');
  const shake = () => { alertEl.classList.remove('shake'); void alertEl.offsetWidth; alertEl.classList.add('shake'); };
  $('#ignore').addEventListener('click', shake);
  $('#report').addEventListener('click', e => { alertEl.classList.toggle('report'); e.target.textContent = alertEl.classList.contains('report') ? 'Hide report' : 'Report…'; });
  $('#reopen').addEventListener('click', () => {
    ico.classList.remove('hop'); void ico.offsetWidth; ico.classList.add('hop');
    const b = $('#reopen'); b.textContent = 'Reopening…';
    setTimeout(() => { alertEl.classList.add('gone'); }, 700);
    setTimeout(() => { alertEl.classList.remove('gone'); b.textContent = 'Reopen'; shake(); }, 1500);       // it quits again, straight away
  });
  const scene = await stageP; window.__aero = { scene, stats: AeroStage.stats, quality: AeroStage.quality };
})();
