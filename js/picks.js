/* picks.js : every image slot in the site reads from assets/picked/picks.json.
 *
 * The owner chooses his own cut-outs and backgrounds with a picking tool; the tool writes the files into
 * assets/picked/ and describes them in assets/picked/picks.json  (file, source, licence, credit, ...).
 * Until that file exists (or has nothing for a slot) the site falls back to assets/placeholder/, a few clearly
 * temporary pictures, so every page still works.
 *
 * Accepted shapes of picks.json (all read tolerantly):
 *   [ {file, source, licence, credit, role?, facing?} , ... ]
 *   { "items" | "picks" | "images": [ ... ] }
 * role (also read from kind / type / category / slot / group; or guessed from the file name or folder):
 *   fish        a cut-out fish for swimming                      (facing: "left" | "right" if the tool knows it)
 *   background  a wallpaper / backdrop photo (sky, water)
 *   cutout      any other cut-out for collage, dock icons, album covers
 */
(function () {
  'use strict';
  const P = {};
  const base = 'assets/picked/';
  const ROLE = { fish: 'fish', fishes: 'fish', swim: 'fish', swimmer: 'fish',
    background: 'background', backgrounds: 'background', bg: 'background', backdrop: 'background', wallpaper: 'background', sky: 'background', water: 'background', underwater: 'background',
    cutout: 'cutout', cutouts: 'cutout', collage: 'cutout', object: 'cutout', objects: 'cutout', sticker: 'cutout', element: 'cutout' };

  function roleOf(it) {
    for (const k of ['role', 'kind', 'type', 'category', 'slot', 'group', 'use']) {
      const v = String(it[k] || '').toLowerCase().trim();
      if (ROLE[v]) return ROLE[v];
      for (const w of Object.keys(ROLE)) if (v && v.indexOf(w) >= 0) return ROLE[w];
    }
    const f = String(it.file || it.path || it.url || '').toLowerCase();
    if (/(^|\/)(fish|swim)/.test(f) || /fish/.test(f.split('/').pop())) return 'fish';
    if (/(^|\/)(bg|back|wall|sky|water|under)/.test(f) || /(bg_|background|wallpaper)/.test(f)) return 'background';
    return 'cutout';
  }
  function urlOf(it) {
    const f = String(it.file || it.path || it.url || it.src || '');
    if (!f) return '';
    return /^(\.\/|\/|https?:|data:|assets\/)/.test(f) ? f.replace(/^\.\//, '') : base + f;
  }
  function norm(list, placeholder) {
    return list.map((it, i) => ({
      id: it.id || (it.file || it.path || 'item' + i).split('/').pop().replace(/\.[a-z0-9]+$/i, ''),
      url: urlOf(it), role: roleOf(it), facing: (it.facing || it.faces || '').toString().toLowerCase().indexOf('left') === 0 ? 'left' : (it.facing || it.faces || '').toString().toLowerCase().indexOf('right') === 0 ? 'right' : null,
      upsideDown: !!(it.upside_down || it.upsideDown || it.flip === 'v' || it.flip === 'vertical'),
      title: it.title || it.name || it.caption || '', source: it.page_url || it.source_url || (/^https?:/.test(it.source || '') ? it.source : ''), sourceName: /^https?:/.test(it.source || '') ? '' : (it.source || ''), date: it.date || '', licence: it.licence || it.license || '',
      credit: it.credit || it.attribution || '', maker: it.artist || it.maker || it.author || '', placeholder: !!placeholder, raw: it,
    })).filter(x => x.url);
  }
  async function getJSON(url) {
    try { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) return null; return await r.json(); } catch (e) { return null; }
  }
  /* P.load() -> { fish:[], background:[], cutout:[], all:[], usingPlaceholders:{fish:bool,...} } */
  P.load = async function () {
    if (P._p) return P._p;
    P._p = (async () => {
      const picked = await getJSON(base + 'picks.json');
      const ph = await getJSON('assets/placeholder/placeholder.json');
      const arr = x => Array.isArray(x) ? x : (x && (x.items || x.picks || x.images || x.files)) || [];
      const mine = norm(arr(picked), false), temp = norm(arr(ph), true);
      const out = { fish: [], background: [], cutout: [], all: [], usingPlaceholders: {} };
      for (const role of ['fish', 'background', 'cutout']) {
        let a = mine.filter(x => x.role === role);
        out.usingPlaceholders[role] = a.length === 0;
        if (!a.length) a = temp.filter(x => x.role === role);
        out[role] = a;
      }
      out.all = mine.concat(temp);
      out.pickedCount = mine.length;
      return out;
    })();
    return P._p;
  };
  window.AeroPicks = P;
})();
