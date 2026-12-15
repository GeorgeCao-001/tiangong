# tools/catalogue — build & QA toolchain for the TIANGONG Atlas

All scripts are idempotent and run from the repository root. They never modify `renders/`, `web/` or
`web/public/fonts/`; outputs are confined to `docs/catalogue/`, `docs/TIANGONG-Atlas.pdf`, `docs/social/`.

| Script | Runtime | Purpose |
|---|---|---|
| `make_graphics.py` | `.venv/bin/python` (Pillow, qrcode) | Generates vector marks: `cover-seed.svg`, `armillary-ornament.svg`, `contour-ornament.svg`, `qr.svg` |
| `prep_assets.py` | `.venv/bin/python` (Pillow) | Converts final masters from `renders/` into print JPEGs in `docs/catalogue/assets/` + `manifest.json`; writes ink placeholders for missing masters so layout work can proceed |
| `check_glyphs.py` | `.venv/bin/python` (fontTools) | Tofu guard: verifies every CJK glyph exists in the bundled Tiangong Serif subset and non-ASCII glyphs in some bundled face |
| `build.mjs` | `node` (playwright-core + Chromium) | Serves repo on a local port, injects normalized metadata, fills `[data-meta]` tokens, swaps detail fallbacks, hides missing optional passes, audits text overflow/overlap, prints `docs/TIANGONG-Atlas.pdf` with `page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true })` |
| `qa.py` | `.venv/bin/python` (PyMuPDF) | Rasterizes every page to `docs/catalogue/preview/page-NN.png`, lists embedded fonts, computes effective PPI per image, extracts text canaries, writes `qa-report.json`, adds PDF metadata + bookmarks |
| `contact.py` | `.venv/bin/python` (Pillow) | Assembles previews into 2×5 contact sheets for quick visual review (`preview/contact-NN.jpg`) |
| `social.mjs` | `node` (playwright-core) | Screenshots each card in `docs/social/social.html` to `docs/social/*.png` (+ JPEG OG card) |

## Metadata normalization (`build.mjs`)

`renders/{obs,armillary,terraces}-meta.json` have chapter-specific key names; `build.mjs` flattens them and
normalizes: `triangles`, `objects`, `samples`, `seconds` (`render_seconds_hero`, `raw_render_seconds`,
`render_seconds`), `resolution` (`resolution` / `resolution_master`), `renderer`, plus
`counts.{obs,armillary,terraces}` (e.g. armillary `procedural_counts.ticks.total_armillary_ticks`).
For 晶生 the build reads `renders/crystal-meta.json` + `renders/crystal-mesh-meta.json`.

Injected keys used by the layout:

```
obs.{triangles,objects,samples,seconds,resolution,renderer}
crystal.{seed,petals,layers,triangles,vertices}
armillary.{triangles,objects,materials,samples,seconds,resolution,renderer}
terraces.{triangles,objects,samples,seconds,resolution,renderer}
totals.{worlds,cyclesTriangles,allTriangles,renderSeconds}
counts.armillary.{rings,ticks,zodiac,gears,gear_teeth,stars,ruby_facets,constellation_lines}
```

`assets` (from `docs/catalogue/assets/manifest.json`) is injected too, so the page can hide optional pass slots,
fall back from missing detail masters to hero crops, and hide count strips whose metadata has not landed.

## Environment

Chromium is launched from `~/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome` with
`LD_LIBRARY_PATH=/home/george/dev/entertainment/tiangong/.tools/sysroot/usr/lib/x86_64-linux-gnu`, args
`--no-sandbox --disable-dev-shm-usage --font-render-hinting=none --force-color-profile=srgb`
(the same pattern as `tools/chromium_env.sh`). Python deps used: `pillow`, `pymupdf`, `qrcode`, `fonttools`
(all inside `.venv`).
