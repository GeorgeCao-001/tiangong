// TIANGONG — asset manifest scanner.
// Walks web/public/assets and records every supplied file (path + byte size) so the
// site never fires a request for an asset that has not landed yet (no 404s, no broken
// image icons, no console noise while artists finish their renders).
//
// Usage:  node web/scripts/scan-assets.mjs
// Writes: web/src/asset-manifest.json  (bundled baseline, imported by the site)
//         web/public/assets/manifest.json (same data, fetched at runtime for freshness)
import { readdir, stat, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve, sep } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
export const WEB_ROOT = resolve(HERE, '..');
export const PUBLIC_DIR = join(WEB_ROOT, 'public');
export const ASSETS_DIR = join(PUBLIC_DIR, 'assets');
export const SRC_MANIFEST = join(WEB_ROOT, 'src', 'asset-manifest.json');
export const PUBLIC_MANIFEST = join(ASSETS_DIR, 'manifest.json');
export const META_FALLBACK = join(WEB_ROOT, 'src', 'meta-fallback.json');
export const RENDERS_DIR = resolve(WEB_ROOT, '..', 'renders');

// Production metadata lives in renders/<chap>-meta.json (chapter agents) and is
// copied to web/public/assets/data by the lead. To stay robust even before that
// copy happens, the scanner also snapshots those files into a bundled fallback.
const META_SOURCES = {
  obs: ['obs-meta.json'],
  armillary: ['armillary-meta.json'],
  terraces: ['terraces-meta.json'],
  crystal: ['crystal-meta.json', 'crystal-mesh-meta.json'],
};

async function readMetaFallback() {
  const chapters = {};
  for (const [chap, names] of Object.entries(META_SOURCES)) {
    const raws = [];
    for (const name of names) {
      try {
        const parsed = JSON.parse(await readFile(join(RENDERS_DIR, name), 'utf8'));
        if (parsed && typeof parsed === 'object') raws.push(parsed);
      } catch { /* not there yet */ }
    }
    if (raws.length) chapters[chap] = raws;
  }
  return { generatedAt: new Date().toISOString(), chapters };
}

const SKIP = new Set(['manifest.json', '.DS_Store', 'Thumbs.db']);

async function walk(dir) {
  let entries = [];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out = [];
  for (const entry of entries) {
    if (SKIP.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await walk(full)));
    } else if (entry.isFile()) {
      const info = await stat(full);
      if (info.size > 0) out.push({ full, size: info.size });
    }
  }
  return out;
}

export async function scanAssets() {
  const files = {};
  const found = await walk(ASSETS_DIR);
  for (const f of found) {
    const key = relative(ASSETS_DIR, f.full).split(sep).join('/');
    files[key] = f.size;
  }
  const sorted = Object.fromEntries(Object.keys(files).sort().map((k) => [k, files[k]]));
  return { generatedAt: new Date().toISOString(), files: sorted };
}

export async function writeManifest() {
  const manifest = await scanAssets();
  const json = JSON.stringify(manifest, null, 2) + '\n';
  let changed = true;
  if (existsSync(SRC_MANIFEST)) {
    try {
      const prev = JSON.parse(await readFile(SRC_MANIFEST, 'utf8'));
      changed = JSON.stringify(prev.files) !== JSON.stringify(manifest.files);
    } catch {
      changed = true;
    }
  }
  // Only bump generatedAt when the file set actually changed, so dev rebuilds are quiet.
  if (!changed) {
    try {
      const prev = JSON.parse(await readFile(SRC_MANIFEST, 'utf8'));
      manifest.generatedAt = prev.generatedAt ?? manifest.generatedAt;
    } catch { /* ignore */ }
  }
  const out = JSON.stringify(manifest, null, 2) + '\n';
  await writeFile(SRC_MANIFEST, out, 'utf8');
  await writeFile(PUBLIC_MANIFEST, out, 'utf8');
  try {
    const meta = await readMetaFallback();
    await writeFile(META_FALLBACK, JSON.stringify(meta, null, 2) + '\n', 'utf8');
  } catch { /* metadata fallback is optional */ }
  return { manifest, changed };
}

const isDirectRun = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  const { manifest, changed } = await writeManifest();
  const keys = Object.keys(manifest.files);
  const total = Object.values(manifest.files).reduce((a, b) => a + b, 0);
  console.log(`[assets] ${keys.length} files, ${(total / 1048576).toFixed(2)} MB -> web/src/asset-manifest.json${changed ? '' : ' (unchanged)'}`);
}
