#!/usr/bin/env node
// TIANGONG · 造物图志 — catalogue builder.
// Serves the repository over a local HTTP server, injects real production metadata
// (renders/*-meta.json) into the page, waits for fonts + images, then prints
// docs/TIANGONG-Atlas.pdf with Playwright Chromium using the CSS @page size.
//
// Usage:  node tools/catalogue/build.mjs [--out docs/TIANGONG-Atlas.pdf] [--debug]
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = '/home/george/dev/entertainment/tiangong';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
};
const PDF_OUT = path.resolve(ROOT, arg('--out', 'docs/TIANGONG-Atlas.pdf'));
const DEBUG = argv.includes('--debug');
const CHROME = process.env.CHROME_BIN || '/home/george/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
process.env.LD_LIBRARY_PATH = '/home/george/dev/entertainment/tiangong/.tools/sysroot/usr/lib/x86_64-linux-gnu' + (process.env.LD_LIBRARY_PATH ? ':' + process.env.LD_LIBRARY_PATH : '');

// ---------------------------------------------------------------- metadata ---
function readJson(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } }
function flattenShallow(raw) {
  const out = {};
  let level = [raw];
  for (let depth = 0; depth < 5 && level.length; depth++) {
    const next = [];
    for (const obj of level) {
      if (!obj || typeof obj !== 'object') continue;
      for (const [k, v] of Object.entries(obj)) {
        const lower = k.toLowerCase();
        const compact = lower.replace(/[^a-z0-9]/g, '');
        if (!(lower in out)) out[lower] = v;
        if (compact && !(compact in out)) out[compact] = v;
        if (v && typeof v === 'object' && !Array.isArray(v)) next.push(v);
      }
    }
    level = next;
  }
  return out;
}
function toNum(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const s = v.trim().replace(/,/g, '');
    if (/^-?\d+(\.\d+)?$/.test(s)) return parseFloat(s);
  }
  return undefined;
}
function toSeconds(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase().replace(/,/g, '');
    if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s);
    const hm = s.match(/(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+(?:\.\d+)?)\s*m(?!s))?\s*(?:(\d+(?:\.\d+)?)\s*s)?/);
    if (hm && (hm[1] || hm[2] || hm[3])) return (parseFloat(hm[1] || 0) * 3600) + (parseFloat(hm[2] || 0) * 60) + parseFloat(hm[3] || 0);
  }
  return undefined;
}
function normalizeMeta(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const flat = flattenShallow(raw);
  const pick = (...names) => { for (const n of names) { const v = flat[n]; if (v !== undefined && v !== null && v !== '') return v; } return undefined; };
  const triangles = toNum(pick('triangles', 'tricount', 'trianglecount', 'tris', 'polycount', 'polys', 'polygons', 'totaltriangles', 'meshtriangles', 'scenetriangles', 'geometrytriangles'));
  const objects = toNum(pick('objectcount', 'objects_count', 'objects', 'objects_total', 'objecttotal', 'numobjects', 'num_objects', 'sceneobjects'));
  const samples = toNum(pick('samples', 'spp', 'samplecount', 'sample_count', 'numsamples', 'num_samples', 'rendersamples', 'cyclessamples', 'maxsamples', 'max_samples'));
  const seconds = toSeconds(pick('render_seconds_hero', 'raw_render_seconds', 'renderseconds', 'render_seconds', 'rendertime_seconds', 'rendertimeseconds', 'render_seconds_total', 'render_time', 'rendertime', 'timeseconds', 'time_seconds', 'seconds', 'duration_seconds', 'durationseconds'));
  let resolution = pick('master_resolution', 'resolution', 'resolution_master', 'res', 'renderresolution', 'render_resolution', 'imageresolution', 'image_resolution', 'outputresolution', 'output_resolution');
  if (resolution && typeof resolution === 'object' && Array.isArray(resolution)) {
    resolution = resolution.length >= 2 ? [resolution[0], resolution[1]] : undefined;
  } else if (resolution && typeof resolution === 'object') {
    const w = toNum(resolution.width ?? resolution.w ?? resolution.x);
    const h = toNum(resolution.height ?? resolution.h ?? resolution.y);
    resolution = (w && h) ? [w, h] : undefined;
  }
  if (!resolution) {
    const w = toNum(pick('width', 'resx', 'res_x', 'resolutionx', 'resolution_x'));
    const h = toNum(pick('height', 'resy', 'res_y', 'resolutiony', 'resolution_y'));
    if (w && h) resolution = [w, h];
  }
  let renderer = pick('renderer', 'rendername', 'render_name', 'renderengine', 'render_engine', 'engine', 'engine_name');
  if (renderer && typeof renderer === 'object') {
    const parts = [];
    for (const k of ['name', 'engine', 'renderer', 'version', 'device', 'backend', 'mode']) {
      const val = renderer[k];
      if (val !== undefined && val !== null && typeof val !== 'object' && String(val).trim()) parts.push(String(val).trim());
    }
    renderer = [...new Set(parts)].join(' · ');
  }
  if (renderer && typeof renderer === 'object') renderer = undefined;
  const materials = toNum(pick('material_count', 'materialcount', 'materials'));
  const vertices = toNum(pick('vertices', 'verts', 'vertexcount', 'vertex_count'));
  return { triangles, objects, samples, seconds, resolution, renderer, materials, vertices, raw };
}

const meta = {};
for (const chap of ['obs', 'crystal', 'armillary', 'terraces']) {
  meta[chap] = normalizeMeta(readJson(path.join(ROOT, `renders/${chap}-meta.json`)));
}
// crystal specifics (mesh + SDF counts) — crystal-meta has its own schema
const crystalRaw = readJson(path.join(ROOT, 'renders/crystal-meta.json')) || {};
const crystalMesh = readJson(path.join(ROOT, 'renders/crystal-mesh-meta.json')) || {};
const crystal = {
  triangles: crystalMesh?.print_mesh?.triangles ?? crystalRaw?.mesh?.triangles ?? null,
  vertices: crystalMesh?.print_mesh?.vertices ?? crystalRaw?.mesh?.vertices ?? null,
  petals: crystalRaw?.sdf?.petal_blades ?? null,
  layers: crystalRaw?.sdf?.petal_layers ?? null,
  seed: crystalRaw?.hero?.seed ?? null,
  grid: crystalMesh?.grid ? crystalMesh.grid.join('×') + '³' : null,
  steps: 150,
  refractionSteps: 42,
  captureRes: crystalRaw?.hero?.source_capture || null,
  renderer: crystalRaw?.renderer || null,
  resolution: crystalRaw?.hero?.resolution || null,
  watertight: crystalMesh?.print_mesh?.watertight ?? crystalRaw?.mesh?.watertight ?? null,
  description_cn: crystalRaw?.description_cn || '',
  description_en: crystalRaw?.description_en || '',
  statement_cn: crystalRaw?.statement_cn || '',
  statement_en: crystalRaw?.statement_en || '',
};
// armillary / terraces procedural counts (best effort; shown only when present)
const armRaw = readJson(path.join(ROOT, 'renders/armillary-meta.json')) || {};
const terRaw = readJson(path.join(ROOT, 'renders/terraces-meta.json')) || {};
const obsRaw = readJson(path.join(ROOT, 'renders/obs-meta.json')) || {};
const flatArm = flattenShallow(armRaw);
const flatTer = flattenShallow(terRaw);
const flatObs = flattenShallow(obsRaw);
const count = (flat, ...names) => { for (const n of names) { const v = toNum(flat[n]); if (v !== undefined) return v; } return null; };

const totals = {
  worlds: 4,
  cyclesTriangles: ['obs', 'armillary', 'terraces'].reduce((s, c) => s + (meta[c]?.triangles || 0), 0) || null,
  allTriangles: ['obs', 'armillary', 'terraces'].reduce((s, c) => s + (meta[c]?.triangles || 0), 0) + (crystal.triangles || 0) || null,
  renderSeconds: ['obs', 'crystal', 'armillary', 'terraces'].reduce((s, c) => s + (meta[c]?.seconds || 0), 0) || null,
};
const armPc = armRaw.procedural_counts || {};
const armTicks = armPc.ticks || {};
const armFlatPc = flattenShallow(armRaw);
const data = {
  meta,
  crystal,
  totals,
  counts: {
    obs: {
      arches: count(flatObs, 'arches'),
      windows: count(flatObs, 'windows'),
      lanterns: count(flatObs, 'lanterns'),
      trees: count(flatObs, 'trees'),
      cloud_puffs: count(flatObs, 'cloud_puffs'),
      rotunda_columns: count(flatObs, 'rotunda_columns'),
      belvedere_columns: count(flatObs, 'belvedere_columns'),
      armillary_rings: count(flatObs, 'armillary_rings'),
    },
    armillary: {
      rings: count(flatArm, 'rings_total', 'rings'),
      ticks: toNum(armTicks.total_armillary_ticks) ?? count(flatArm, 'total_armillary_ticks', 'engraved_ticks', 'ticks'),
      zodiac: count(flatArm, 'zodiac_medallions_horizon', 'zodiac_medallions', 'zodiac_glyphs_ecliptic', 'sigils'),
      gears: count(flatArm, 'gears', 'gear_count'),
      gear_teeth: count(flatArm, 'gear_teeth_total', 'gear_teeth'),
      stars: count(flatArm, 'stars'),
      ruby_facets: count(flatArm, 'ruby_facets'),
      constellation_lines: count(flatArm, 'constellation_lines'),
      finials: count(flatArm, 'finials'),
      dial_ticks: count(flatArm, 'dial_ticks'),
      tassel_strands: count(flatArm, 'tassel_strands'),
      dust_motes: count(flatArm, 'dust_motes'),
    },
    terraces: {
      rings: count(flatTer, 'terrace_rings_planned', 'terrace_rings', 'terraces'),
      pines: count(flatTer, 'pines_and_cypresses', 'pines', 'pine_trees'),
      birds: count(flatTer, 'birds'),
      pagoda_tiers: count(flatTer, 'pagoda_tiers'),
      stone_lanterns: count(flatTer, 'stone_lanterns'),
      arched_bridges: count(flatTer, 'arched_bridges'),
      distant_ridges: count(flatTer, 'distant_ridge_layers'),
      angular_segments: count(flatTer, 'terrace_angular_segments'),
      terrain_triangles: count(flatTer, 'terrain_triangles'),
      cloud_clusters: flatTer['cloud_clusters'] ?? null,
    },
  },
};
// expose chapter metas at the top level for the page's [data-meta="obs.triangles"] tokens
data.obs = meta.obs;
data.armillary = meta.armillary;
data.terraces = meta.terraces;
data.crystalMeta = meta.crystal;
if (DEBUG) console.log(JSON.stringify(data, (k, v) => (k === 'raw' ? undefined : v), 2));

const assetsManifest = readJson(path.join(ROOT, 'docs/catalogue/assets/manifest.json')) || { assets: {} };
data.assets = assetsManifest.assets || {};
const placeholders = Object.values(assetsManifest.assets || {}).filter((a) => a.placeholder).map((a) => a.name);

// ------------------------------------------------------------------ server ---
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
};
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/docs/catalogue/index.html';
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const url = `http://127.0.0.1:${port}/docs/catalogue/index.html`;

// ---------------------------------------------------------------- browser ----
const t0 = Date.now();
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--force-color-profile=srgb'],
});
const context = await browser.newContext({ viewport: { width: 1000, height: 1400 }, deviceScaleFactor: 1 });
await context.addInitScript((d) => { window.__META__ = d; }, data);
const page = await context.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
page.on('requestfailed', (r) => errors.push(`[requestfailed] ${r.url()} ${r.failure()?.errorText || ''}`));
await page.goto(url, { waitUntil: 'load', timeout: 120000 });
await page.emulateMedia({ media: 'print' });
await page.evaluate(async () => {
  await document.fonts.ready;
  await Promise.all(Array.from(document.images).map((img) => img.complete && img.naturalWidth ? Promise.resolve() : new Promise((resolve) => { img.addEventListener('load', resolve, { once: true }); img.addEventListener('error', resolve, { once: true }); setTimeout(resolve, 8000); })));
  if (window.__fillMeta) window.__fillMeta(window.__META__);
  if (document.fonts.ready) await document.fonts.ready;
});
await page.waitForTimeout(500);

const info = await page.evaluate(() => {
  const pages = Array.from(document.querySelectorAll('.page'));
  const broken = Array.from(document.images).filter((i) => !i.complete || !i.naturalWidth).map((i) => i.getAttribute('src'));
  return {
    title: document.title,
    pages: pages.length,
    pageLabels: pages.map((p) => p.getAttribute('data-page') || ''),
    images: document.images.length,
    broken,
    fonts: Array.from(document.fonts).map((f) => `${f.family}:${f.weight}:${f.style}:${f.status}`),
    overflow: pages.filter((p) => p.scrollHeight > p.clientHeight + 2 || p.scrollWidth > p.clientWidth + 2).map((p) => p.getAttribute('data-page') || p.id),
    textOutside: (() => {
      const out = [];
      pages.forEach((p, idx) => {
        const pr = p.getBoundingClientRect();
        p.querySelectorAll('p, h1, h2, h3, h4, dt, dd, li, span, em, b, i, strong, figcaption, div.eyebrow').forEach((el) => {
          if (el.closest('.ghost, .scrim-tl, .scrim-b, .frame, .bleed, .back__mark, .cover__seed, .fig')) return;
          if (!(el.textContent || '').trim()) return;
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height) return;
          const tol = 1.5;
          if (r.right > pr.right + tol || r.bottom > pr.bottom + tol || r.left < pr.left - tol || r.top < pr.top - tol) {
            out.push({ page: p.getAttribute('data-page') || String(idx + 1), cls: String(el.className).slice(0, 32), text: (el.textContent || '').trim().slice(0, 28), box: [Math.round(r.left - pr.left), Math.round(r.top - pr.top), Math.round(r.right - pr.left), Math.round(r.bottom - pr.top)] });
          }
        });
      });
      return out.slice(0, 30);
    })(),
    textOverlaps: (() => {
      const out = [];
      pages.forEach((p, idx) => {
        const pr = p.getBoundingClientRect();
        const els = Array.from(p.querySelectorAll('p, h1, h2, h3, h4, dt, dd, figcaption, .eyebrow, .step .tool')).filter((el) => {
          if (el.closest('.ghost, .scrim-tl, .scrim-b, .fig, .frame, .back__mark, .cover__seed, [data-optional-asset]')) return false;
          if (!(el.textContent || '').trim()) return false;
          const cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
          return true;
        });
        const rects = els.map((el) => ({ el, r: el.getBoundingClientRect() }));
        for (let i = 0; i < rects.length; i++) {
          for (let j = i + 1; j < rects.length; j++) {
            const a = rects[i], b = rects[j];
            if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
            const ix = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
            const iy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
            if (ix > 3 && iy > 3) {
              out.push({ page: p.getAttribute('data-page') || String(idx + 1), a: (a.el.textContent || '').trim().slice(0, 22), b: (b.el.textContent || '').trim().slice(0, 22), overlap: [Math.round(ix), Math.round(iy)] });
            }
          }
        }
      });
      return out.slice(0, 40);
    })(),
    pdfMode: !!window.__META__,
  };
});

let pdfBytes = 0;
if (!argv.includes('--no-pdf')) {
  fs.mkdirSync(path.dirname(PDF_OUT), { recursive: true });
  await page.pdf({
    path: PDF_OUT,
    format: 'A4',
    printBackground: true,
    preferCSSPageSize: true,
    margin: { top: '0', right: '0', bottom: '0', left: '0' },
    tagged: false,
    outline: false,
  });
  pdfBytes = fs.statSync(PDF_OUT).size;
  if (DEBUG) console.log('[build] wrote', PDF_OUT);
}
const secs = ((Date.now() - t0) / 1000).toFixed(1);
console.log(JSON.stringify({
  pdf: argv.includes('--no-pdf') ? null : path.relative(ROOT, PDF_OUT),
  pdfMB: +(pdfBytes / 1048576).toFixed(2),
  seconds: secs,
  pages: info.pages,
  pageLabels: info.pageLabels,
  images: info.images,
  brokenImages: info.broken,
  overflowingPages: info.overflow,
  textOutside: info.textOutside,
  textOverlaps: info.textOverlaps,
  placeholders,
  errors: errors.slice(0, 12),
  meta: { totals, triangles: Object.fromEntries(Object.entries(meta).map(([k, v]) => [k, v?.triangles ?? null])) },
}, null, 2));
await browser.close();
server.close();
process.exit(info.broken.length || errors.some((e) => e.startsWith('[pageerror]')) ? 1 : 0);
