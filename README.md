# Aero Desktop

A Frutiger Aero / Mac OS X Aqua desktop under the sea, with today's "Liquid Glass" on top.
Real cut-out fish swim in it, collage is made from real pictures, and a music player makes the bubbles dance.
Made for **Intro to Computation (CTC-2101), Week 7: Labyrinth of Objects**. Sources are credited in `CREDITS.md` and on the About page.

## Run it

```bash
cd aero-desktop
python3 -m http.server 8000
# then open  http://localhost:8000
```

Everything the site needs is inside this folder. It makes **no network requests** (p5 is `js/p5.min.js`, not a CDN) and uses only relative paths, so it also works on GitHub Pages.
Chrome/Edge/Brave show the full glass refraction. Safari and Firefox show frosted glass with the same lit rim (their browsers cannot run SVG filters inside `backdrop-filter`). Open any page with `?norefract=1` to see the fallback in Chrome.

**Pointer note:** the glass reacts to the pointer by tilting (see "The glass"); the system cursor is never changed or drawn over.

## The labyrinth (6 pages)

```
                 index.html  (THE DESKTOP, the BRANCH: dock + welcome window)
                 /        |            |             \
        music.html   aquarium.html   about.html    trash.html (THE DEAD END)
         |      ^          |              |
  (green)|      |(red)     |(red)         |(red / Back button)
         v      |          v              v
   nowplaying.html     back to index.html  back to index.html
         |
         +--(red)--> music.html      music.html (red) --> index.html      aquarium.html <-> music.html (Music chip)
```

| what | where | how |
|---|---|---|
| **BRANCH** (4 choices) | `index.html` | The dock and the Welcome window lead to **Aquarium, Music, About This Mac, Trash**. The menu bar's Go menu lists every page too. |
| **LOOP** | `music.html` → `index.html` | The red Aqua button closes the player back to the desktop. |
| **LOOP** | `music.html` ⇄ `nowplaying.html` | The green button opens the full-screen visualiser; its red button returns to the player. |
| **LOOP** | `aquarium.html`, `about.html` → `index.html` | Red button / "Back to Desktop". The aquarium also links to Music. |
| **DEAD END** | `trash.html` | An Aqua alert: *The application "Trash" unexpectedly quit.* **Ignore** shakes it, **Report…** shows a fake crash log, **Reopen** bounces the icon and it quits again. No link on the page goes anywhere and the menu bar is greyed out. The only way out is the browser's Back button. |
| **Animated / time-based** | every page | Swimming fish, bubbles, light, caustics, a spinning disc, the barber-pole progress bar, the clock. |
| **Clickable navigation** | every page | Dock icons, traffic-light buttons, menu bar, text links, the playlist. |

`glasslab.html` is not part of the labyrinth. It is a workbench for the glass (frost / lens / Aqua gel / the player), with a live lens inspector. Link to it from nowhere; open it by URL.

## Where the pictures come from (important)

The owner picks his own cut-outs and backgrounds with a separate picking tool. Every image slot in the site reads **`assets/picked/picks.json`**:

```json
{ "items": [
  { "file": "fish_goldfish.png",  "role": "fish",       "facing": "left",
    "title": "…", "artist": "…", "source": "https://…", "licence": "CC0", "credit": "…" },
  { "file": "bg_reef.jpg",        "role": "background", "title": "…", "source": "…", "licence": "…", "credit": "…" },
  { "file": "shell.png",          "role": "cutout",     "dock": "music", "title": "…", "source": "…", "licence": "…", "credit": "…" }
] }
```

- `file` is relative to `assets/picked/` (or a full relative path such as `assets/picked/x.png`).
- `role` is `fish` (swims), `background` (the water/sky photo behind everything), or `cutout` (any other object for the collage, album covers and dock icons). If `role` is missing it is guessed from the file name or folder (`fish…`, `bg…`).
- `facing` (`left`/`right`) is optional. Without it the site finds the head by looking at where the fish's alpha (its own cut-out edge) has most weight.
- `dock` (optional) = `aquarium | music | about | trash` to choose which picture is that dock icon. Otherwise the first fish and the first three cut-outs are used.
- The fish engine works on **any PNG/WebP cut-out with transparency**: it measures the picture's own alpha bounds, rotates a slanted cut-out level (principal axis of its alpha), guesses which end is the head (the tail end has a narrow waist, a head end just swells) and builds the swimming strips from that. No metadata about the fish is needed; `facing` only overrides the guess.
- Until a slot has a pick, `assets/placeholder/` (Met Allen & Ginter fish, NASA photos, Cleveland museum objects, all marked "placeholder" on the About page) is used. Delete that folder when the picks are in, then run `python3 tools/make_credits.py` to rebuild `CREDITS.md`.

## Add your songs

Put audio files in `music/` and list them in **`music/tracks.json`**:

```json
[ { "title": "Song name", "artist": "Artist", "file": "music/my-song.mp3", "cover": "" } ]
```

Leave `cover` empty and a collage cover is made from the picks (same song, same cover every time). With no tracks, the player shows a friendly empty state. `music/demo/slow-water-demo.mp3` is a 48 s ambient tone synthesised for testing (flagged *demo*).

## The music library (optional; the demo still works without it)

The player can stream a whole library (about 10,000 songs) from a small local server, never copying a song into the site.
- On load it tries the library server (default `http://127.0.0.1:18475`, or `?lib=URL`; `?lib=off` skips it). If it answers, the player shows **Songs / Artists / Albums**, search (title, artist, album), a virtualised list (only the ~20 visible rows exist in the page, so 10,000 stay smooth), double-click or Enter to play, an **Up Next** queue, shuffle, repeat, **Sounds like this** (from `/similar/<id>`), and the album art from `/art/<album_id>` fills the cover slot (a collage is made when there is none).
- If it does not answer (the professor's copy), or answers 403, the player quietly uses `music/tracks.json`, the demo, in the same window.
- **The key.** The server refuses every request without its secret key. The key arrives once as `?key=...`, is remembered in `localStorage` (`aero.libkey`), and is removed from the address bar straight away (`history.replaceState`). Every request to the library carries it (`?key=` on `/library.json`, `/audio/<id>` (the audio element's src), `/art/<album_id>`, `/similar/<id>`). The key is never written into the site, a track list or a screenshot.
- Automated browsers (`navigator.webdriver`: tests, screenshots) never try the default address on their own; only an explicit `?lib=` turns the library on there.
- The audio element has `crossOrigin="anonymous"`, so the Web Audio visualiser keeps working with the library's files (the server sends `Access-Control-Allow-Origin: *`).
- **Test it without the real library:** `tools/fake_library_server.py PORT WORKDIR [N]` is a fake server with the identical API (10,000 invented songs, tones as audio, generated album art, a made-up key) and `tools/test_library.py PORT` drives it with Playwright (search speed, scrolling frame time, play / seek / next / shuffle / repeat, similar, the visualiser, art, the key path, locked fallback). Results: `docs/test_library_results.json`, screenshots `docs/shots/lib_*.jpg`.

## Performance (smooth on a Retina screen)

The glass bends the sea behind it with SVG filters, and the sea changes every frame, so the browser re-computes those filters every frame; on a Retina screen that is the expensive part. What keeps it smooth (all in `js/aero-stage.js` and `js/glass.js`):
- **The sea is drawn smaller than the screen** (device-pixel density 1 or less, stretched by the browser) and, when a big window covers it (the player, About), at **30 frames a second**, so the filters run 30 times a second, not 60.
- **Refraction only in a ring.** Small panels (dock, bars, capsules) get the full lens. A big panel gets the SVG refraction only in four thin band elements around its edge, each with its own small filter region and its own small piece of the displacement map, in a single pass; the middle of the window is not filtered (it is covered by lists and cover art). The map for the whole window is made once and cached.
- **The lens lives on its own layer** (`.lg-fx`), so a list scrolling inside a window never re-renders it, and **the sea is held still while a list scrolls** (`AeroStage.hold`), so nothing behind the glass changes and nothing is recomputed.
- **A hidden tab draws nothing.**
- **An automatic quality controller** watches the frame rate. If frames are slower than ~20 ms for about a second (after the page has loaded) it steps down one level: 4 `high` (full-resolution sea, centre filter on) / 3 `good` / 2 `mid` / 1 `lite` / 0 `low` (no SVG refraction, plain blur). When things are calm for a few seconds it steps back up (waiting longer after each step down). Pages start at `good`, the player at `mid`.
- `?quality=auto|high|good|mid|lite|low` picks the mode (remembered for the tab); `window.__aero.quality()` shows where it is.
- Measure it: `tools/perf.py LABEL` runs GPU-accelerated *headless* Chromium (the installed headless shell, Retina scale, no window shown) against the fake library; results in `docs/perf_before.json` and `docs/perf_after.json`.

## How it works (to explain it in class)

**The big picture.** Each page is its own `.html` file. Links are ordinary `<a href>` links (a short fade is added in `js/chrome.js`). The pretty part is split in three layers:
1. **a p5 canvas** behind everything draws the sea (photo, light, fish, bubbles),
2. **HTML/CSS** on top draws the glass windows, buttons and text,
3. **a little JS** connects them (clicks, dragging, music).

**What p5 does where.** p5 gives us two functions: `setup()` runs once (make the canvas) and `draw()` runs about 60 times a second (draw one frame). `js/aero-stage.js` starts p5 and calls `scene.update(dt)` then `scene.draw(ctx)` every frame. All the drawing code is plain canvas drawing in `js/aero-scene.js`.

**The sea, layer by layer** (`js/aero-scene.js`): ① the backdrop photo, slowly drifting; ② an aqua colour gradient so any photo feels like the same water; ③ a sun glow and light shafts that sway; ④ caustics, the net of light on the sea floor: one tiny tileable pattern, drawn twice, moving in different directions; ⑤ the collage objects, in three depth layers, far ones blurred and blue; ⑥ the fish; ⑦ marine snow, glossy bubbles, a vignette.

**How the fish swim** (`js/aero-fish.js`). A fish is a cut-out picture. To make it swim we slice it into thin vertical strips and move each strip up or down along a sine wave that travels from the head to the tail (small at the head, big at the tail). Each strip is *sheared* so that it meets its neighbours exactly, so the body bends instead of breaking. To turn around, the fish squeezes to zero width and widens on the other side, like a real fish turning. Faster fish beat their tails faster. Depth is faked with size, blue tint and blur (three prepared versions of each fish).
**How they school** (`School` in the same file): every fish follows three small rules about its neighbours (don't bump, swim the same way, stay close), plus "swim to food" and "run from a splash". That is all a *boids* school is.

**The glass** (`css/glass.css`, `js/glass.js`). One glass for every window, dock and bar, modelled on the glass-lab "orbs" and "pill".
- *Clear, not frosted*: CSS `backdrop-filter` with under 1 px of blur and almost no tint, so you see what is behind.
- *Lens*: real glass bends the picture. `glass.js` draws a hidden picture per panel size (a *displacement map*) whose red and green values mean "look this many pixels left/right and up/down". It is built from the distance to the panel's rounded edge: a strong bend across a wide bezel, plus a gentle magnification of the whole face (the "dome"), all in proportion to the panel's short side (`G.lens(el, {like:'pill'})`). An SVG filter (`feDisplacementMap`) pushes the pixels behind the panel using that map, three times with slightly different strengths for red, green and blue, which gives the fine colour fringe a lens has; a tiny `feGaussianBlur` smooths the stepping. Chromium only: Safari and Firefox fall back to a light blur.
- *The pointer tilts the glass*: the displacement map is a little larger than the panel and each frame it slides a few pixels toward the pointer (eased). So the way the glass bends what is behind it shifts as you move. Nothing is drawn at or near the cursor.
- *Rim*: a thin ring painted with a `conic-gradient`, bright on the side facing a fixed light (upper left, with a few degrees of slow sway; it turns a few degrees with the same tilt).
- *Aqua*: the 2003 look is pure CSS gradients: gel buttons (a glossy highlight over a blue gradient), pinstripes, the red/yellow/green traffic lights.

**The music and the visualiser** (`js/aero-audio.js`). One `<audio>` plays the file. The Web Audio API's `AnalyserNode` listens to it and does an FFT, which turns the sound into a list of loudness numbers, one per pitch band. We squeeze those into **bass, mid, treble** (0 to 1). Bass → a burst of bubbles on every beat; mid → the fish beat their tails faster; treble → the caustics sparkle; overall loudness → the light shafts breathe. The player's spectrum strip and the Now Playing ring of bubbles read the same numbers. The song's place is saved in `localStorage`, so it carries on when you move between pages (a browser may ask for one click first).

## Files

```
index.html  music.html  nowplaying.html  aquarium.html  trash.html  about.html  glasslab.html
css/   glass.css (glass + Aqua)   site.css (page layouts)
js/    p5.min.js   picks.js (reads picks.json)   page-music.js (library browser, virtual list)   aero-fish.js (fish, school, bubbles)   aero-scene.js (the sea)   aero-stage.js (p5 glue)
       aero-audio.js (player + FFT)   aero-collage.js (album covers)   glass.js (lenses, light, dragging)   chrome.js (menu bar, dock, fades)   page-*.js (one per page)
assets/picked/      the owner's picks + picks.json        assets/placeholder/   temporary pictures
music/tracks.json   music/demo/                            docs/shots/           screenshots       docs/test_results.json
tools/              build scripts (cut-outs, placeholder list, credits, tests). Not needed to run the site.
```

## Tests

`tools/test_site.py` (Playwright, headless Chromium, server on port 18473) clicks every link, checks the branch, loops and dead end, and records console errors, external requests and frame times in `docs/test_results.json`.

## Known limits

- With the temporary placeholders, the pictures are museum illustrations and objects; the real look arrives with the owner's picks.
- Edge refraction needs a Chromium browser; elsewhere it is frosted glass with the lit rim.
- Browsers can block sound on a new page until the first click; then a "resume" button/pill appears.
