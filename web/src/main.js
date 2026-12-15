// TIANGONG · 天工 — entry point. Hydrates the catalogue from the asset manifest,
// boots the preloader, live canvases and deferred modules.
import './styles/base.css';
import './styles/chrome.css';
import './styles/exhibits.css';
import './styles/closing.css';
import './styles/responsive.css';

import { loadManifest, hydrateDocument, hasAsset, assetUrl, listAssets, fileSize, formatBytes } from './assets.js';
import { initPreloader } from './preloader.js';
import { initChrome } from './chrome.js';
import { observeReveals, initCounters, setCount, prefersReducedMotion } from './ui.js';
import { initCrystalHero, initSpecimen, prepareHero } from './crystal-stage.js';
import { initPasses } from './passes.js';
import { initLightbox } from './lightbox.js';
import { loadMetas, applyMetas } from './meta.js';
import { initAtelier } from './atelier.js';
import { initFilm } from './film.js';
import { fmtInt, fmtDuration } from './format.js';

function initViewerLazy() {
  const root = document.querySelector('[data-viewer]');
  if (!root) return;
  if (!hasAsset('models/armillary.glb')) {
    root.classList.add('is-fallback');
    const note = root.querySelector('[data-viewer-note]');
    if (note) note.innerHTML = '静帧 <em>STILL</em>';
    return;
  }
  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    if (io) io.disconnect();
    import('./viewer.js')
      .then((m) => m.initArmillaryViewer(root, { glbUrl: assetUrl('models/armillary.glb') }))
      .catch(() => { root.classList.add('is-fallback'); });
  };
  let io = null;
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) start();
    }, { rootMargin: '900px 0px' });
    io.observe(root);
  } else {
    start();
  }
}

function bindTotals(metas) {
  const totals = applyMetas(metas);
  if (totals.triangles) {
    const el = document.querySelector('[data-stat="triangles"]');
    setCount(el, totals.triangles, (v) => fmtInt(Math.floor(v)), 2300);
  }
  if (totals.renderSeconds) {
    const el = document.querySelector('[data-stat="renderTime"]');
    setCount(el, totals.renderSeconds, (v) => fmtDuration(Math.floor(v)), 2300);
  }
  return totals;
}

function hydratePdfGroup() {
  const group = document.querySelector('[data-pdf-group]');
  const list = document.querySelector('[data-pdf-list]');
  if (!group || !list) return;
  const pdfs = listAssets((key) => /\.pdf$/i.test(key));
  if (!pdfs.length) { group.hidden = true; return; }
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const pretty = (key) => key.split('/').pop().replace(/\.pdf$/i, '').replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase());
  list.innerHTML = '';
  pdfs.forEach((key, i) => {
    const li = document.createElement('li');
    li.innerHTML = `<a href="${esc(assetUrl(key))}" target="_blank" rel="noopener" download>`
      + `<span class="dl-no mono">D${i + 1}</span>`
      + `<span class="dl-name"><b>${esc(pretty(key))}</b><em>PDF — TIANGONG · ATLAS</em></span>`
      + `<span class="dl-file mono">${esc(key.split('/').pop())} · <i>${esc(formatBytes(fileSize(key)))}</i></span>`
      + `<span class="dl-arrow" aria-hidden="true">↓</span></a>`;
    list.appendChild(li);
  });
  group.classList.remove('is-empty');
  group.hidden = false;
}

function boot() {
  // start the overture immediately; it never blocks on the manifest
  const preloaderDone = initPreloader();
  const chrome = initChrome();
  applyReducedClass();
  observeReveals();
  initCounters();
  initSpecimen();
  // the hero shader waits until the curtain is lifting, so the overture never stalls;
  // its "igniting" note is already painted by then
  const heroArmed = prepareHero();
  preloaderDone.then(() => {
    if (!heroArmed) return;
    window.setTimeout(() => initCrystalHero(), prefersReducedMotion() ? 0 : 220);
  });

  loadManifest()
    .catch(() => null)
    .then(() => {
      hydrateDocument();
      hydratePdfGroup();
      initPasses();
      initLightbox();
      initAtelier();
      initFilm();
      initViewerLazy();
      return loadMetas().catch(() => ({}));
    })
    .then((metas) => bindTotals(metas || {}))
    .then(() => { if (chrome) chrome.refresh(); })
    .catch((err) => {
      // keep the exhibition open even if something non-critical failed
      console.warn('[tiangong] init warning', err && err.message ? err.message : err);
    });

  return preloaderDone;
}

function applyReducedClass() {
  try {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    document.documentElement.classList.toggle('reduced-motion', mq.matches);
    if (mq.addEventListener) {
      mq.addEventListener('change', (e) => document.documentElement.classList.toggle('reduced-motion', e.matches));
    }
  } catch (_) { /* noop */ }
}

boot().catch((err) => {
  // absolute last-resort: never leave the visitor behind the curtain
  document.documentElement.classList.remove('is-loading');
  document.body.classList.add('is-ready');
  const pre = document.getElementById('preloader');
  if (pre) pre.hidden = true;
  console.warn('[tiangong] boot warning', err && err.message ? err.message : err);
});
