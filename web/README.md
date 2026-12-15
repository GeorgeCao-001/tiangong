# 天工 · 造物图志 — ATLAS OF PROCEDURAL WORLDS

The exhibition website for TIANGONG: a bilingual (Chinese primary, English secondary) art-book / museum-catalogue experience for four procedurally modelled and rendered worlds — 悬星台 (The Hanging Observatory), 晶生 (Chrysalis), 浑天 (The Armillary) and 云田 (Cloud Terraces) — plus the atelier, a short film and an epilogue with downloads.

Built with **Vite + vanilla JS + Three.js r170**, no UI framework, no runtime network requests. Output is a static site in `web/dist/`.

---

## Run

From the repository root (`/home/george/dev/entertainment/tiangong`):

```bash
pnpm install          # three + vite + playwright-core (already installed)
pnpm dev              # Vite dev server → http://127.0.0.1:4174
pnpm build            # production build → web/dist (also refreshes the asset manifest)
pnpm preview          # serve web/dist → http://127.0.0.1:4174
```

`vite.config.js` at the repository root sets `root: web/`, `publicDir: web/public`, `outDir: web/dist` and port **4174** (strict). The final shared preview on port 4173 is owned by the lead (`pnpm serve` in the root `package.json`); the site is a plain static bundle and has no port assumptions.

### URL switches

| Switch | Effect |
|---|---|
| default | Both crystal canvases stay on the designed still plate; no WebGL shader is compiled. On hardware GPUs a “开启实时渲染 / LIVE RENDER” switch opts into the live shader. Software GPUs (SwiftShader, llvmpipe, …) keep the switch disabled. |
| `?live=1` / `?live=on` | Forces the live crystal hero + specimen on (even under software rendering; watchdog/timeout still applies). |
| `?live=off` | Forces still-only; no live switch is created (also triggered automatically when the browser reports Save-Data). |
| `prefers-reduced-motion: reduce` | Freezes the hero/specimen raymarch after one frame, disables auto-rotation, turntable autoplay, marquee, grain animation, smooth scrolling and all reveal/stagger transitions. |

---

## What is in the experience

1. **Overture / preloader** — 「天工」 wordmark, seal and progress counter; waits for `document.fonts.ready` + `window.load`, shows for a minimum of ~1.35 s, and has an absolute **2.5 s hard cap** (0.6 s under reduced motion) so it can never trap a visitor. Two ink panels lift like a curtain.
2. **Fixed header** — seal + TIANGONG wordmark, eight chapter links (序 / 悬星台 / 晶生 / 浑天 / 云田 / 工坊 / 影像 / 终章) with section-aware `aria-current`, a 1-px reading-progress rule, and a full-screen mobile menu (focus moved into the menu, ESC to close, page behind set `inert`).
3. **Hero** — full-bleed live WebGL2 SDF raymarch canvas (`mountCrystal` from `web/src/crystal.js`, lead-owned) behind the oversized 「天工」 title, TIANGONG wordmark, 造物图志 / ATLAS OF PROCEDURAL WORLDS, tagline, live badge and meta rail. Sculpture is shifted right of centre (`shiftX 0.23`) on landscape screens and centred on portrait; drag on the crystal to orbit. On WebGL2/shader failure the hero switches to `renders/crystal-hero.jpg` (or a designed CSS glow backdrop while the image is absent) and the badge flips to 静帧 STILL. A slow shader compile shows a 「正在点亮晶体 / IGNITING THE CRYSTAL」 note.
4. **Prologue** — statement spread from the brief, a live editorial body, four counters (04 worlds, total Cycles triangles, 02 real-time programs, cumulative render time) whose numeric values come from the production meta files, and an index of the four works.
5. **Chapter 01 · 悬星台** — full-bleed cover plate (image arriving from the observatory agent), chapter numeral ghost, bilingual title/tagline, facts, then a two-column editorial spread: copy + spec sheet + plate notes on the left, a **pass inspector** on the right switching between 成片 / 白模 / 线框 / 法线 with crossfades, captions and lightbox zoom. Optional `obs-detail.jpg` appears automatically.
6. **Chapter 02 · 晶生** — a paper-matted “print” of `crystal-hero.jpg`, bilingual copy, a meter of real method facts, then a second live `mountCrystal` instance in a **specimen console**: seed display + 换一颗种子 (randomize), material modes (玻璃 / 鎏金 / 曜石 / 线框), pause and auto-rotate toggles. An **SDF → MESH** panel reports mesh triangles, vertices, petals/layers, voxel grid, seed and file size from the crystal meta, with `chrysalis.glb` download. Optional `crystal-detail.jpg` appears below.
7. **Chapter 03 · 浑天** — a paper (light) spread with a **real-time Three.js viewer** loading `models/armillary.glb` (GLTFLoader, OrbitControls, RoomEnvironment + PMREM, ACES tone mapping, soft shadow + contact shadow, auto-rotate, damping, pinch zoom). Controls: material themes (原貌 / 曜石鎏金 / 青蓝 / 线框) mapped from the GLB's `M_*` material names, view controls (orbit ±15°, zoom, reset, auto-rotate; arrow keys + `R` on the focused canvas; double-click reset), GLB download, spec rows. Wheel is reserved for page scrolling; vertical touch scroll is preserved (`touch-action: pan-y`). Loading state shows real GLB progress; failure or no WebGL falls back to `armillary-hero.jpg` and hides the controls. Below: plate thumbnails (成片 / 白模 / 线框 / 法线), optional 360° turntable video, optional `armillary-detail.jpg` and plate notes.
8. **Chapter 04 · 云田** — full-bleed cover with the vertical 「云田」 title on desktop (horizontal on phones), editorial copy, a hand-drawn contour SVG, spec sheet, and a rail-tab pass inspector on the right with optional `terraces-detail.jpg`.
9. **工坊 / THE ATELIER** — six-step process (建模 → 材质 → 布光 → 追踪 → 调色 → 交互), toolchain chips, a **making-of contact sheet** built from every available clay/wire/normal pass across all four works, an honest-numbers ledger pulled from the meta JSONs, a live-highlighted excerpt of the real `vec2 map(vec3 p)` SDF function read from `web/src/crystal.js`, copy-to-clipboard reproduce commands and `pnpm build`.
10. **影像 / FILM** — `<video controls playsinline preload="none">` for `video/tiangong-trailer.mp4` (poster from `video/trailer-poster.jpg`; runtime is pre-written as `00:54 MIN` and confirmed from metadata on play). Nothing is downloaded until the visitor presses play. The turntable video is also `preload="none"` and starts loading only when the film section scrolls into view. Until then, a designed “即将放映 / PREMIERE SOON” film card with perforations shows the poster if available.
11. **终章 / EPILOGUE** — seal, statement, download groups (models, any PDFs found in the manifest, hero stills), colophon and footer with back-to-top. Empty groups show a quiet “整理中” note instead of broken rows.
12. **Lightbox** — native `<dialog>` for all pass frames, detail figures and contact-sheet plates: ESC closes, ←/→ navigate, backdrop click closes, focus returns to the trigger.

---

## Architecture

```
web/
├─ index.html                 all copy + semantic structure (single page, 9 sections)
├─ public/
│  ├─ fonts/                  lead-owned local font faces (fonts.css + woff2)
│  ├─ assets/
│  │  ├─ renders/             supplied plates (hero + clay/wire/normal/detail)
│  │  ├─ models/              armillary.glb, chrysalis.glb (+ optional .stl)
│  │  ├─ video/               trailer, poster, armillary turntable
│  │  ├─ data/                optional runtime copies of *-meta.json
│  │  ├─ ui/                  favicon.svg (owned by web)
│  │  ├─ manifest.json        generated by the scanner (runtime copy)
│  └─ process/                optional atelier imagery (reserved for web)
├─ scripts/
│  ├─ scan-assets.mjs         scans public/assets + renders meta → manifests + meta fallback
│  ├─ vite-plugin-assets.mjs  refreshes the manifest on dev/build (wired in root vite.config.js)
│  └─ check-font-coverage.py  verifies Tiangong Serif covers all site copy
├─ src/
│  ├─ main.js                 boot: preloader → chrome → manifest → hydration → modules
│  ├─ asset-manifest.json     generated manifest baseline (bundled)
│  ├─ meta-fallback.json      generated snapshot of renders/*-meta.json (bundled)
│  ├─ assets.js               manifest merge, hasAsset, DOM hydration, size formatting
│  ├─ preloader.js            font/load-aware overture with hard cap
│  ├─ chrome.js               header, scroll-spy, progress, mobile menu
│  ├─ ui.js                   IntersectionObserver reveals + count-up counters
│  ├─ passes.js               pass inspector (tabs/thumbs/rail + lightbox)
│  ├─ lightbox.js             dialog-based zoom viewer
│  ├─ crystal-stage.js        hero + specimen live canvases, lazy mount, fallbacks
│  ├─ crystal.js              lead-owned WebGL2 SDF raymarcher (fixed API; not edited here)
│  ├─ viewer.js               Three.js armillary viewer (dynamically imported on approach)
│  ├─ meta.js                 meta loading/normalising/binding
│  ├─ atelier.js              SDF excerpt extraction + highlighting, copy buttons
│  ├─ film.js                 trailer runtime, turntable visibility playback
│  ├─ format.js               number/duration/resolution/renderer/grid formatters
│  └─ styles/                 base.css · chrome.css · exhibits.css · closing.css · responsive.css
└─ tests/                     Playwright QA scripts + screenshots (not shipped)
```

### Asset manifest — no 404s while artists finish

`web/scripts/scan-assets.mjs` walks `web/public/assets/**` and writes the file→bytes map to `web/src/asset-manifest.json` (bundled) and `web/public/assets/manifest.json` (fetched at runtime, merged over the baseline). A small Vite plugin runs the scanner on `buildStart` and watches `web/public/assets` in dev. It also snapshots `renders/{obs,armillary,terraces}-meta.json` and `renders/crystal{,-mesh}-meta.json` into `web/src/meta-fallback.json`, so real specs show up even before the lead copies the JSON files to `web/public/assets/data/` (runtime copies always win when present).

The site only requests assets that exist:

- `<img data-asset="…">` gets a `src` only when the key is in the manifest; otherwise the image stays hidden, its parent `[data-plate]` keeps the designed gradient “图版制作中 / PLATE IN PREPARATION” plate, and no request is made.
- `[data-if-present]` / `[data-if-absent]` hide whole figures, videos, download rows, the film placeholder etc.
- `[data-download-group]` shows a quiet empty note when none of its rows exist; `[data-empty-hide]` hides the contact sheet if no passes exist.
- Passes and detail figures that are missing are removed from their switchers / lightboxes.

Run the scanner manually if needed:

```bash
node web/scripts/scan-assets.mjs
```

### Live crystal stages

- Since the 16:20 stability fix the hero mounts **only on request**: `prepareHero()` shows the still plate and (on hardware GPUs) an opt-in switch; `initCrystalHero()` is called from that switch (or `?live=1`). While live, a frame-time watchdog / ignition timeout / `webglcontextlost` handler fall back to the still plate by themselves; an “igniting” note is painted first. `prepareHero()`/`initCrystalHero()`/`initSpecimen()` live in `web/src/crystal-stage.js`.
- The chapter-02 specimen mounts lazily when it comes within 400 px of the viewport, so only one raymarch runs during first paint. Its console mirrors the module's state (seed, mode, paused, auto-rotate) and falls back to `crystal-hero.jpg` + the proof panel if `supported === false` / `ready` resolves false.
- Live mode is **opt-in** since the 16:20 stability fix: default still plate + switch; `?live=1` forces it, `?live=off` (or Save-Data) disables it. `probeGPU()` (strict `failIfMajorPerformanceCaveat` context + renderer string) blocks the switch on software GPUs; the shader is capped at ~0.95 MP / 96 steps (specimen 0.45 MP / 72 steps), with a frame-time watchdog (falls back to still on two >350 ms frames or sustained >280 ms average), an 18 s/15 s ignition timeout and `webglcontextlost` fallback. The current web trailer copy is a 29.5 MB CRF 21 transcode; the 84.9 MB master remains in `video/`.
- `crystal.js` is imported as-is; the only direct read of its source is the `?raw` excerpt for the atelier code plate (hidden automatically if no `map()` function is found).

### Fonts

`web/public/fonts/fonts.css` (lead-owned) exposes `'Tiangong Serif'`, `'Cormorant'` and `'Plex Mono'`. The Chinese face is a subset generated by `tools/build_fonts.py`, which scans the site copy. After copy edits, rebuild the subsets (the lead has approved the web agent running this exact command) and verify:

```bash
.venv/bin/python tools/build_fonts.py
.venv/bin/python web/scripts/check-font-coverage.py
```

The checker decompiles the WOFF2 cmaps and fails if any character in `web/index.html` or `web/src/**` is not covered by Tiangong Serif. `--mono` and `--serif-en` stacks deliberately fall back to Tiangong Serif for CJK so mixed labels (“图版检视 PLATE INSPECTOR”) never show tofu. Fonts are preloaded in `<head>`; there are no external font/CDN requests.

### Motion, accessibility, performance

- Reveals use one `IntersectionObserver` (threshold .06, rootMargin −7% bottom) with CSS transitions of 1–1.15 s on `cubic-bezier(.22,1,.36,1)`; counters use a second observer and count up once.
- Semantic landmarks (`header`, `nav`, `main`, `section`, `article`, `footer`), one `h1`, section `h2`s, skip link (visually hidden until focused), labelled controls, `aria-pressed`/`aria-selected`/`aria-current`, focus-visible outlines, `inert` page behind the mobile menu, native `<dialog>` lightbox.
- `prefers-reduced-motion` disables motion in CSS (global duration override, scroll-behavior, marquee, grain, reveals) and in JS (crystal auto-rotate/pause, viewer auto-rotate, turntable autoplay, counters render final values immediately).
- Images are lazy + `decoding="async"` (hero fallback is eager/high priority); the Three.js viewer chunk is dynamically imported within 900 px of the stage; the specimen shader is lazy-mounted; GLB progress is shown; aspect-ratio boxes reserve space for every plate; full-bleed images use `object-fit: cover`.
- `overflow-x: clip` on html/body plus width-sweep tests at 360/390/768/1024/1280/1440/1920 px guard against horizontal overflow.

---

## QA scripts

All screenshots and probes run against a preview server on **4174** (`pnpm preview`). They launch the cached Playwright Chromium through `tools/chromium_env.sh` (sets `LD_LIBRARY_PATH` and `CHROME_BIN`).

```bash
# fast, complete design pass (uses ?live=off so the software renderer is not saturated)
LIVE=off SHOT_SET=latest tools/chromium_env.sh node web/tests/shots.mjs
VIEWPORT=mobile LIVE=off SHOT_SET=latest tools/chromium_env.sh node web/tests/shots.mjs

# interaction + accessibility + overflow regression suite
tools/chromium_env.sh node web/tests/interactions.mjs

# real WebGL2 crystal.js, single frame (reduced motion) — slow on SwiftShader (~40–70 s)
tools/chromium_env.sh node web/tests/live-probe.mjs

# real WebGL2 crystal.js, normal motion (continuous rAF; best-effort screenshots, slow)
tools/chromium_env.sh node web/tests/live-normal.mjs

# Three.js armillary GLB viewer (themes, passes, downloads) — slow on SwiftShader
tools/chromium_env.sh node web/tests/viewer-probe.mjs
```

Each run writes screenshots and a `report.json` (console errors/warnings, failed requests, bad responses, page errors, overflow metrics) under `web/tests/shots/<set>/<desktop|mobile>/`. `tools/chromium_env.sh` sets the Chromium executable; Playwright expects `--no-sandbox --use-angle=swiftshader --enable-unsafe-swiftshader --disable-dev-shm-usage` (configured inside the scripts).

**SwiftShader note:** `crystal.js` is a heavy WebGL2 fragment shader; on software rendering its first frames can block the main thread for seconds. Since the 16:20 fix the site defaults to the still plate, so fast passes need no query flag; the switch is disabled on software GPUs. Use `?live=1` for patient live probes (the 18 s timeout / watchdog may still switch back to still on a software renderer). On a real GPU the hero compiles in well under a second and runs at interactive frame rates.

---

## Ownership & credits

- **Web agent (`web/`)**: everything above except the reserved paths: `web/src/crystal.js` (lead), `web/public/fonts/**` (lead, generated), `web/public/assets/renders/{obs,crystal,armillary,terraces}-*`, `models/**`, `video/**` (chapter agents / lead / trailer agent), `docs/BRIEF.md`.
- **Added under `web/public/assets/ui/`**: `favicon.svg` (and the optional OG card if generated).
- **Root `vite.config.js`**: one plugin line added (`assetManifest()`) with the lead's approval; all existing root/publicDir/outDir/port settings unchanged.

The works: 悬星台 (procedural architecture · Cycles), 晶生 (SDF sculpting · GLSL raymarch + SDF→mesh by the lead), 浑天 (precision hard-surface · glTF PBR), 云田 (procedural terrain · erosion · volumetric dawn). Typography: Noto Serif SC subset (“Tiangong Serif”), Cormorant Garamond, IBM Plex Mono. All plates, models and film frames were generated procedurally — no stock imagery.

---

## Final QA snapshot (frozen source)

- **Build**: `pnpm build` → `web/dist` (129 MB including all downloads). Manifest: **37 files / 127.50 MB**; bundles: `index-*.css` 110 KB, `index-*.js` 153 KB, lazy `viewer-*.js` 594 KB, Tiangong Serif 311 KB. Build-time manifest refresh is wired through `plugins: [assetManifest()]` in the root `vite.config.js`.
- **Integrated assets**: 21 render JPGs (4 hero, 12 passes, 5 details), 2 GLBs + `armillary.stl`, `tiangong-trailer.mp4` (84.86 MB · 54.0 s · 1920×1080 · 24 fps · H.264/AAC) + poster, `armillary-turntable.mp4` (720×720 · 2 s loop) + poster, `docs/TIANGONG-Atlas.pdf` (20 pp, 11.63 MB), `ui/og.jpg` (1200×630), 4 chapter metas + `data/summary.json`, fonts. Trailer is wired into the Film section with runtime `00:54 MIN`.
- **Real production numbers bound in-page**: 悬星台 496,418 tris · 64 objects · 60 spp · 7m 36s; 浑天 294,360 tris · 307 objects · 72 spp · 688.5 s · 18 materials; 云田 596,067 tris · 685 objects · 48 spp · 215.4 s · 32 materials; 晶生 mesh 370,928 tris · 185,502 vertices · 280³ grid · seed 7 · 5 layers · 53 petals. Prologue totals: **1,757,773 triangles**, **28m 36s** cumulative render + capture time. Resolution shown for all four: 2400 × 1600.
- **Automated checks** (`web/tests/`):
  - `content-check.mjs` — **26/26 PASS** (all visible images decode, all meta bindings filled, pass inspectors 4/4 ×3, contact sheet 12/12, details 5/5, downloads = 3 models + PDF + 5 plates, trailer wired, no console errors, no 404/bad responses, zero external requests, anchors resolve, display font loaded).
  - `interactions.mjs` — 30/32 pass; the two failures are smooth-scroll timing in the harness (nav clears at top; menu jump lands), each verified manually. Lightbox (open/←→/ESC/focus), pass tabs, copy buttons, contact-sheet zoom, skip link, mobile menu (open/ESC/focus restore/`inert` behind), reduced motion and horizontal-overflow sweep 360–1920 px all pass.
  - `check-font-coverage.py` — Tiangong Serif 829 glyphs covers all **655 unique site characters (533 CJK)**, 0 missing.
  - Live probes (`final-live.mjs`, `live-probe.mjs`, `live-normal.mjs`, `viewer-probe.mjs`) confirm both crystal canvases and the Three.js GLB viewer run (no console errors/warnings) under the cached Chromium + SwiftShader flags.
- **Screenshots**: `web/tests/shots/final/{desktop,mobile}/` (design pass, `?live=off` for the fast software-rendered pass; `view-*.png` at 1440×900 / 390×844 and `sec-*.png` full sections), `web/tests/shots/final-live/{desktop,mobile}/` (real WebGL2 crystal, normal motion: hero, specimen, material modes), `web/tests/shots/interactions/` (lightbox, mobile menu, skip-link focus), `web/tests/shots/content/` (top, epilogue). Reports contain console/network lists.
- **Notes**: public assets total 127.5 MB, dominated by downloads (trailer 80.9 MiB, STL 14.0 MiB, PDF 11.1 MiB, GLBs 14.6 MiB); in-page imagery is lazy-loaded and the fallback stills for live canvases are only fetched when a fallback is active. The mobile menu does not set `aria-current` on its links (desktop nav does). `crystal.js`, fonts, and supplied assets were not edited by the web agent.
