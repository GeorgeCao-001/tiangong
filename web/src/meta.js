// TIANGONG — production metadata loader.
// Reads /assets/data/<chap>-meta.json when present, normalises the numbers, binds
// them to [data-meta="chap.field"] nodes and returns totals for the prologue.
import { hasAsset, assetUrl } from './assets.js';
import { fmtInt, fmtSpp, fmtDuration, fmtRes, fmtRenderer, fmtCount, fmtGrid } from './format.js';
import metaFallback from './meta-fallback.json';

const CHAPTERS = ['obs', 'armillary', 'terraces', 'crystal'];
const FORMATTERS = {
  int: (v) => fmtInt(v),
  spp: (v) => fmtSpp(v),
  duration: (v) => fmtDuration(v),
  res: (v) => fmtRes(v),
  count: (v) => fmtCount(v),
  renderer: (v) => fmtRenderer(v),
  grid: (v) => fmtGrid(v),
};

export async function loadMetas() {
  const out = {};
  await Promise.all(CHAPTERS.map(async (chap) => {
    out[chap] = await loadChapterMeta(chap);
  }));
  return out;
}

let summaryPromise = null;
function loadSummary() {
  if (summaryPromise) return summaryPromise;
  summaryPromise = (async () => {
    const key = 'data/summary.json';
    if (!hasAsset(key)) return null;
    try {
      const res = await fetch(assetUrl(key));
      if (!res.ok) return null;
      const data = await res.json();
      return data && typeof data === 'object' ? data : null;
    } catch (_) {
      return null;
    }
  })();
  return summaryPromise;
}

async function loadChapterMeta(chap) {
  const keys = chap === 'crystal'
    ? ['data/crystal-meta.json', 'data/crystal-mesh-meta.json', 'data/crystal-full-meta.json']
    : [`data/${chap}-meta.json`, `data/${chap}.json`];
  const fb = metaFallback && metaFallback.chapters && metaFallback.chapters[chap];
  const raws = [];
  // least authoritative first: bundled renders/*.json snapshot
  if (Array.isArray(fb)) raws.push(...fb);
  // then the runtime copies under /assets/data
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (!hasAsset(key)) continue;
    try {
      const res = await fetch(assetUrl(key));
      if (res.ok) raws.push(await res.json());
    } catch (_) { /* ignore a broken meta file */ }
  }
  // the curated summary is the most authoritative source (final resolutions etc.)
  const summary = await loadSummary();
  if (summary && summary[chap] && typeof summary[chap] === 'object') raws.push(summary[chap]);
  const parts = raws.map((raw) => normalizeMeta(raw)).filter(Boolean);
  if (!parts.length) return null;
  return parts.reduce((acc, part) => mergeMeta(acc, part), {});
}

function mergeMeta(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (v !== undefined && v !== null && v !== '') out[k] = v;
  }
  return out;
}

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
    if (hm && (hm[1] || hm[2] || hm[3])) {
      return (parseFloat(hm[1] || 0) * 3600) + (parseFloat(hm[2] || 0) * 60) + parseFloat(hm[3] || 0);
    }
  }
  return undefined;
}

export function normalizeMeta(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const flat = flattenShallow(raw);
  const pick = (...names) => {
    for (const n of names) {
      const v = flat[n];
      if (v !== undefined && v !== null && v !== '') return v;
    }
    return undefined;
  };

  const triangles = toNum(pick('triangles', 'tricount', 'trianglecount', 'tris', 'polycount', 'polys', 'polygons', 'totaltriangles', 'meshtriangles', 'scenetriangles', 'geometrytriangles'));
  const objects = toNum(pick('objectcount', 'object_count', 'objects_count', 'objects', 'objects_total', 'objecttotal', 'numobjects', 'num_objects', 'sceneobjects'));
  const samples = toNum(pick('samples', 'spp', 'samplecount', 'sample_count', 'numsamples', 'num_samples', 'rendersamples', 'cyclessamples', 'maxsamples', 'max_samples'));

  let seconds = toSeconds(pick('renderseconds', 'render_seconds', 'rendersecondshero', 'render_seconds_hero', 'rendertime_seconds', 'rendertimeseconds', 'render_seconds_total', 'render_time', 'rendertime', 'rawrenderseconds', 'raw_render_seconds', 'timeseconds', 'time_seconds', 'seconds', 'duration_seconds', 'durationseconds'));

  let resolution = pick('resolution', 'resolutionmaster', 'resolution_master', 'masterresolution', 'master_resolution', 'res', 'renderresolution', 'render_resolution', 'imageresolution', 'image_resolution', 'outputresolution', 'output_resolution');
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
  if (renderer === undefined) {
    const engine = pick('engine', 'engine_name');
    if (engine && typeof engine !== 'object') renderer = String(engine);
    else if (engine && typeof engine === 'object' && engine.name) renderer = String(engine.name);
  }
  if (renderer !== undefined && renderer !== null) {
    renderer = String(renderer).replace(/\s+/g, ' ').trim();
    if (!renderer) renderer = undefined;
  }

  let materials = pick('materials', 'materialcount', 'material_count', 'materialscount', 'materials_count', 'nummaterials', 'num_materials');
  if (Array.isArray(materials)) materials = materials.length;
  else if (materials && typeof materials === 'object') materials = Object.keys(materials).length;
  materials = toNum(materials);

  const steps = toNum(pick('marchsteps', 'march_steps', 'raysteps', 'steps', 'maxsteps', 'max_steps', 'raymarchsteps', 'raymarch_steps', 'volumesteps', 'volume_steps'));
  const folds = toNum(pick('folds', 'foldcount', 'fold_count', 'layers', 'petallayers', 'petal_layers', 'sdflayers', 'sdf_layers', 'iterations'));
  const petals = toNum(pick('petalblades', 'petal_blades', 'petals', 'petalcount', 'petal_count', 'petaltotal'));
  const vertices = toNum(pick('vertices', 'vertexcount', 'verts', 'vertex_count'));
  let grid = pick('grid', 'sdfgrid', 'sdf_grid', 'voxelgrid', 'voxel_grid');
  if (Array.isArray(grid)) grid = grid.map((g) => toNum(g)).filter((g) => g !== undefined);
  else if (typeof grid === 'string') {
    const nums = grid.match(/\d+/g);
    grid = nums ? nums.map(Number) : undefined;
  } else if (typeof grid === 'number') grid = [grid];
  if (Array.isArray(grid) && !grid.length) grid = undefined;
  const seed = toNum(pick('sdfseed', 'sdf_seed', 'seed'));
  const watertight = pick('watertight');

  return {
    triangles,
    objects,
    samples,
    render_seconds: seconds,
    resolution,
    renderer,
    materials,
    steps,
    folds,
    petals,
    vertices,
    grid,
    seed,
    watertight: watertight === true ? true : undefined,
    title: pick('title'),
    description_cn: pick('descriptioncn', 'description_cn'),
    description_en: pick('descriptionen', 'description_en'),
  };
}

export function applyMetas(metas) {
  document.querySelectorAll('[data-meta]').forEach((el) => {
    const spec = (el.dataset.meta || '').split('.');
    if (spec.length !== 2) return;
    const meta = metas[spec[0]];
    if (!meta) return;
    const field = spec[1] === 'render_seconds' ? 'render_seconds' : spec[1];
    const value = meta[field];
    if (value === undefined || value === null || value === '') return;
    const fmt = FORMATTERS[el.dataset.format] || ((v) => String(v));
    const out = fmt(value);
    if (out && out !== '—') {
      el.textContent = out;
      el.dataset.filled = '1';
    }
  });

  // canonical totals across all four works (Cycles plates + the crystal mesh /
  // real-time capture), so the prologue agrees with the per-chapter metas
  const all = CHAPTERS.map((c) => metas[c]).filter(Boolean);
  const triangles = all.reduce((sum, m) => sum + (typeof m.triangles === 'number' && m.triangles > 0 ? m.triangles : 0), 0);
  const renderSeconds = all.reduce((sum, m) => sum + (typeof m.render_seconds === 'number' && m.render_seconds > 0 ? m.render_seconds : 0), 0);
  return {
    triangles: triangles > 0 ? triangles : null,
    renderSeconds: renderSeconds > 0 ? renderSeconds : null,
    any: all.length > 0,
  };
}
