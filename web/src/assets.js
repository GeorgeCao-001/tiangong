// TIANGONG — manifest + hydration.
// Every render, model, video and meta file is looked up in a generated manifest
// (bundled baseline merged with /assets/manifest.json). Missing assets are never
// requested, so the page stays free of 404s and broken-image icons while the
// chapter artists finish their work.
import baseManifest from './asset-manifest.json';

let files = { ...((baseManifest && baseManifest.files) || {}) };
let manifestLoaded = false;

export async function loadManifest() {
  if (manifestLoaded) return files;
  manifestLoaded = true;
  try {
    const res = await fetch('./assets/manifest.json', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      if (data && data.files && typeof data.files === 'object') {
        files = { ...files, ...data.files };
      }
    }
  } catch (_) {
    /* keep the bundled baseline */
  }
  return files;
}

export function hasAsset(key) {
  return !!key && Object.prototype.hasOwnProperty.call(files, key);
}

export function assetUrl(key) {
  return './assets/' + key;
}

export function fileSize(key) {
  return hasAsset(key) ? Number(files[key]) || 0 : 0;
}

export function listAssets(predicate) {
  const keys = Object.keys(files);
  return typeof predicate === 'function' ? keys.filter(predicate) : keys;
}

export function formatBytes(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return '—';
  if (v >= 1048576) return `${(v / 1048576).toFixed(v >= 10485760 ? 1 : 2)} MB`;
  if (v >= 1024) return `${Math.round(v / 1024)} KB`;
  return `${v} B`;
}

export function hydrateDocument(root = document) {
  // images: only set src when the file is known to exist
  root.querySelectorAll('img[data-asset]').forEach((img) => {
    if (img.hasAttribute('data-lazy-fallback')) return; // loaded only if its canvas fails
    const key = img.dataset.asset;
    if (hasAsset(key)) {
      if (!img.getAttribute('src')) img.src = assetUrl(key);
      img.hidden = false;
      if (!img.hasAttribute('loading')) img.loading = 'lazy';
      if (!img.hasAttribute('decoding')) img.decoding = 'async';
      const plate = img.closest('[data-plate]');
      if (plate) plate.classList.add('has-asset');
    } else {
      img.removeAttribute('src');
      img.hidden = true;
    }
  });

  // fallback stills for live canvases are fetched only once a fallback is active
  root.querySelectorAll('img[data-lazy-fallback][data-asset]').forEach((img) => {
    if (!img.closest('.is-fallback')) return;
    revealDeferredImage(img.parentElement || root);
  });

  // videos: src + optional poster, also manifest-gated
  root.querySelectorAll('video[data-asset]').forEach((video) => {
    const key = video.dataset.asset;
    if (!hasAsset(key)) return;
    const posterKey = video.dataset.posterAsset;
    if (posterKey && hasAsset(posterKey)) video.poster = assetUrl(posterKey);
    if (!video.getAttribute('src')) video.src = assetUrl(key);
  });

  // elements that exist only when an asset is present
  root.querySelectorAll('[data-if-present]').forEach((el) => {
    if (el.matches('img[data-asset]')) return;
    el.hidden = !hasAsset(el.dataset.ifPresent);
  });

  // elements that exist only when an asset is absent (e.g. "coming soon" film card)
  root.querySelectorAll('[data-if-absent]').forEach((el) => {
    el.hidden = hasAsset(el.dataset.ifAbsent);
  });

  // download links
  root.querySelectorAll('[data-asset-href]').forEach((a) => {
    const key = a.dataset.assetHref;
    if (hasAsset(key)) {
      a.href = assetUrl(key);
      a.hidden = false;
    } else {
      a.removeAttribute('href');
      a.hidden = true;
    }
  });

  // file sizes in mono meta labels
  root.querySelectorAll('[data-file-size]').forEach((el) => {
    const key = el.dataset.fileSize;
    el.textContent = hasAsset(key) ? formatBytes(fileSize(key)) : '—';
  });

  // download groups: show empty note when nothing landed yet
  root.querySelectorAll('[data-download-group]').forEach((group) => {
    const items = Array.from(group.querySelectorAll('li[data-if-present]'));
    const any = items.some((li) => !li.hidden);
    group.classList.toggle('is-empty', !any);
  });

  // generic containers that hide when all of their asset children are missing
  root.querySelectorAll('[data-empty-hide]').forEach((box) => {
    let any = false;
    box.querySelectorAll('img[data-asset]').forEach((img) => { if (!img.hidden) any = true; });
    box.querySelectorAll('[data-if-present]').forEach((el) => { if (!el.hidden && !el.matches('img[data-asset]')) any = true; });
    box.hidden = !any;
  });
}

export function revealDeferredImage(scope) {
  if (!scope || !scope.querySelectorAll) return;
  scope.querySelectorAll('img[data-lazy-fallback][data-asset]').forEach((img) => {
    const key = img.dataset.asset;
    if (!hasAsset(key)) return;
    if (!img.getAttribute('src')) img.src = assetUrl(key);
    img.hidden = false;
    const plate = img.closest('[data-plate]');
    if (plate) plate.classList.add('has-asset');
  });
}
