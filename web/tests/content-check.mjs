// TIANGONG — final content integration check (fast: ?live=off, GLB stubbed).
// Verifies every supplied asset is wired into the DOM, metas fill their bindings,
// every visible image decodes, downloads/pass switchers/film resolve correctly and
// that no request leaves the local origin.
import { chromium } from 'playwright-core';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const ROOT = resolve(process.cwd());
const OUT = join(ROOT, 'web/tests/shots/content');
await mkdir(OUT, { recursive: true });
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4174/';
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

// what the repository says should exist (jpeg/glb/mp4/pdf under web/public/assets)
const manifest = JSON.parse(await readFile(join(ROOT, 'web/public/assets/manifest.json'), 'utf8'));
const files = Object.keys(manifest.files);
console.log('manifest has', files.length, 'files (+ manifest.json itself excluded)');

const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();
page.setDefaultTimeout(60000);
const logs = { errors: [], warnings: [] };
const requests = [];
const bad = [];
page.on('console', (m) => { if (m.type() === 'error') logs.errors.push(m.text()); else if (m.type() === 'warning') logs.warnings.push(m.text()); });
page.on('pageerror', (e) => logs.errors.push(String(e)));
page.on('request', (r) => requests.push(r.url()));
page.on('response', (r) => { if (r.status() >= 400 && !/armillary\.glb/.test(r.url())) bad.push(`${r.status()} ${r.url()}`); });
await page.route('**/assets/models/armillary.glb', (route) => route.abort());

await page.goto(BASE + (BASE.includes('?') ? '&' : '?') + 'live=off', { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => document.body.classList.contains('is-ready'), null, { timeout: 20000 });
await page.waitForFunction(() => { const p = document.getElementById('preloader'); return p && p.hidden; }, null, { timeout: 15000 });
// walk the page section by section (like a visitor) and let each section's lazy
// images finish decoding before moving on; this also fires every observer
await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; });
const sectionIds = ['hero', 'prologue', 'observatory', 'chrysalis', 'armillary', 'terraces', 'atelier', 'film', 'epilogue'];
for (const id of sectionIds) {
  const ok = await page.evaluate((sid) => {
    const el = document.getElementById(sid);
    if (!el) return false;
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 70);
    return true;
  }, id);
  if (!ok) continue;
  await page.waitForTimeout(350);
  await page.waitForFunction((sid) => {
    const el = document.getElementById(sid);
    if (!el) return true;
    return [...el.querySelectorAll('img[data-asset]')]
      .filter((img) => !img.hidden && img.getClientRects().length > 0)
      .every((img) => img.complete && img.naturalWidth > 0);
  }, id, { timeout: 45000 }).catch(() => {});
}
// let the prologue counters finish counting
await page.evaluate(() => {
  const st = document.querySelector('.prologue__stats');
  window.scrollTo(0, st.getBoundingClientRect().top + window.scrollY - 300);
});
// rAF can be sparse under software rendering; wait for the count-up to settle
await page.waitForFunction(() => {
  const t = document.querySelector('[data-stat="triangles"]');
  const r = document.querySelector('[data-stat="renderTime"]');
  return t && r && t.textContent !== '—' && r.textContent !== '—' && !t._countRaf && !r._countRaf;
}, null, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(400);
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(1200);

// 1. images decode
const imgs = await page.evaluate(() => {
  const out = [];
  document.querySelectorAll('img[data-asset]').forEach((img) => {
    const shown = !img.hidden && img.getClientRects().length > 0;
    if (shown) out.push({ key: img.dataset.asset, ok: img.complete && img.naturalWidth > 0, w: img.naturalWidth, h: img.naturalHeight });
  });
  return out;
});
const broken = imgs.filter((i) => !i.ok);
const expectedImages = files.filter((f) => f.startsWith('renders/'));
check('all expected plates are present in the document and decode', broken.length === 0, `${imgs.length} visible imgs, ${broken.length} broken: ${broken.map((b) => b.key).join(',')}`);
const expectedRendersShown = expectedImages.filter((f) => imgs.some((i) => i.key === f));
check('every renders/*.jpg in the manifest is displayed somewhere', expectedRendersShown.length === expectedImages.length, `${expectedRendersShown.length}/${expectedImages.length}${expectedImages.filter((f) => !expectedRendersShown.includes(f)).map((f) => ' missing:' + f).join('')}`);

// 2. metas
const metaState = await page.evaluate(() => {
  const list = [];
  document.querySelectorAll('[data-meta]').forEach((el) => list.push({ key: el.dataset.meta, text: el.textContent.trim(), filled: el.dataset.filled === '1' }));
  return { list, stats: { tris: document.querySelector('[data-stat="triangles"]').textContent, time: document.querySelector('[data-stat="renderTime"]').textContent } };
});
const unfilled = metaState.list.filter((m) => !m.filled);
check('all [data-meta] bindings are filled from production meta', unfilled.length === 0, unfilled.map((u) => u.key + '=' + JSON.stringify(u.text)).join(', '));
check('prologue triangle counter populated (canonical total 1,757,773)', /1,?757,?773/.test(metaState.stats.tris), metaState.stats.tris);
check('prologue render-time counter populated', /\d/.test(metaState.stats.time) && metaState.stats.time !== '—', metaState.stats.time);
// spot checks
const byKey = Object.fromEntries(metaState.list.map((m) => [m.key, m.text]));
check('crystal mesh triangles bound', /370,?928/.test(byKey['crystal.triangles'] || ''), byKey['crystal.triangles']);
check('crystal vertices bound', /185,?502/.test(byKey['crystal.vertices'] || ''), byKey['crystal.vertices']);
check('crystal grid bound', /280³/.test(byKey['crystal.grid'] || ''), byKey['crystal.grid']);
check('crystal seed bound', /^7$/.test(byKey['crystal.seed'] || ''), byKey['crystal.seed']);
check('obs triangles bound', /496,?418/.test(byKey['obs.triangles'] || ''), byKey['obs.triangles']);
check('terraces triangles bound', /596,?067/.test(byKey['terraces.triangles'] || ''), byKey['terraces.triangles']);
check('armillary triangles bound', byKey['armillary.triangles'] && byKey['armillary.triangles'] !== '—', byKey['armillary.triangles'] || 'missing');

// 3. pass groups
const passes = await page.evaluate(() => {
  const out = {};
  document.querySelectorAll('[data-pass-group]').forEach((g) => {
    const vis = [...g.querySelectorAll('[data-pass-btn]')].filter((b) => !b.hidden).map((b) => b.dataset.passBtn);
    const active = g.querySelector('.pass-frame.is-active');
    out[g.dataset.passGroup] = { tabs: vis, active: active ? active.dataset.pass : null, title: (g.querySelector('[data-pass-title]') || {}).textContent || '', src: active ? (active.querySelector('img') || {}).getAttribute('src') : null, index: (g.querySelector('[data-pass-index]') || {}).textContent || '' };
  });
  return out;
});
for (const chap of ['obs', 'armillary', 'terraces']) {
  const expected = ['hero', 'clay', 'wire', 'normal'].filter((p) => files.includes(`renders/${chap}-${p}.jpg`));
  const got = passes[chap] || { tabs: [] };
  const sameSet = expected.length === got.tabs.length && expected.every((p) => got.tabs.includes(p));
  check(`${chap} pass inspector lists exactly the supplied passes`, sameSet && !!got.active, `expected [${expected}] got [${got.tabs}] active=${got.active} ${got.title}`);
}

// 4. contact sheet / detail figures
const extras = await page.evaluate(() => ({
  csVisible: [...document.querySelectorAll('.cs-item')].filter((f) => !f.hidden).length,
  csZoomable: [...document.querySelectorAll('.cs-item')].filter((f) => !f.hidden && f.getAttribute('tabindex') === '0').length,
  details: [...document.querySelectorAll('figure.detail')].filter((f) => !f.hidden).map((f) => f.querySelector('img')?.dataset.asset || f.querySelector('img')?.getAttribute('src')),
  videoTile: !!(document.querySelector('.video-tile') && !document.querySelector('.video-tile').hidden),
  turntableSrc: (document.querySelector('.video-tile video') || {}).getAttribute ? document.querySelector('.video-tile video').getAttribute('src') : null,
}));
const expectedCs = files.filter((f) => /renders\/(obs|armillary|terraces|crystal)-(clay|wire|normal)\.jpg$/.test(f)).length;
check('contact sheet shows every supplied pass', extras.csVisible === expectedCs && extras.csZoomable === expectedCs, `visible=${extras.csVisible}/${expectedCs} zoomable=${extras.csZoomable}`);
const expectedDetails = files.filter((f) => /renders\/(obs|armillary|terraces|crystal)-.*detail\.jpg$/.test(f));
check('all supplied detail plates are wired', expectedDetails.every((d) => extras.details.some((x) => x && x.includes(d))), `details=${JSON.stringify(extras.details)} expected=${JSON.stringify(expectedDetails)}`);
check('turntable video figure wired', extras.videoTile === files.includes('video/armillary-turntable.mp4') && (!extras.videoTile || /armillary-turntable\.mp4/.test(extras.turntableSrc || '')), JSON.stringify({ tile: extras.videoTile, src: extras.turntableSrc }));

// 5. downloads, pdf, film
const groups = await page.evaluate(() => ({
  downloads: [...document.querySelectorAll('.dl-group')].filter((g) => !g.hidden).map((g) => ({ empty: g.classList.contains('is-empty'), rows: [...g.querySelectorAll('li')].filter((li) => !li.hidden && li.getAttribute('data-if-present') !== null || (li.closest('[data-pdf-list]') && li.querySelector('a'))).length, label: (g.querySelector('.panel-label') || {}).textContent || '' })),
  filmScreen: (() => { const el = document.querySelector('.film__screen'); return el ? !el.hidden : null; })(),
  filmSoon: (() => { const el = document.querySelector('.film__soon'); return el ? !el.hidden : null; })(),
  trailerSrc: (document.getElementById('trailer') || {}).getAttribute ? document.getElementById('trailer').getAttribute('src') : null,
  trailerPoster: (document.getElementById('trailer') || {}).poster || null,
  heroFallback: document.getElementById('hero').classList.contains('is-fallback'),
  heroFallbackImg: (() => { const img = document.querySelector('.hero__fallback img'); return img ? { src: img.getAttribute('src'), ok: img.complete && img.naturalWidth > 0 } : null; })(),
}));
const expectedModels = files.filter((f) => /^models\//.test(f)).length;
const expectedHeroStills = files.filter((f) => /renders\/(obs|crystal|armillary|terraces)-hero\.jpg$/.test(f)).length;
const expectedPdf = files.filter((f) => /\.pdf$/i.test(f)).length;
check('download groups list every model + hero still (+pdf)', groups.downloads.every((g) => g.empty || g.rows > 0) && groups.downloads.reduce((n, g) => n + g.rows, 0) >= expectedModels + expectedHeroStills + expectedPdf, JSON.stringify(groups.downloads));
if (files.includes('video/tiangong-trailer.mp4')) {
  check('trailer video wired when present', groups.filmScreen === true && groups.filmSoon === false && /tiangong-trailer\.mp4/.test(groups.trailerSrc || ''), JSON.stringify({ screen: groups.filmScreen, soon: groups.filmSoon, src: groups.trailerSrc, poster: groups.trailerPoster }));
} else {
  check('film placeholder shown until trailer exists', groups.filmScreen === false && groups.filmSoon === true, JSON.stringify({ screen: groups.filmScreen, soon: groups.filmSoon }));
}
check('hero fallback still loads when live is off', groups.heroFallback && files.includes('renders/crystal-hero.jpg') ? (groups.heroFallbackImg && groups.heroFallbackImg.ok) : true, JSON.stringify(groups.heroFallbackImg));

// 6. anchors / fonts / requests
const linkInfo = await page.evaluate(() => {
  const bad = [];
  document.querySelectorAll('a[href^="#"]').forEach((a) => { const id = a.getAttribute('href').slice(1); if (id && !document.getElementById(id)) bad.push(a.getAttribute('href')); });
  return { badAnchors: [...new Set(bad)], fontsReady: document.fonts.check('16px "Tiangong Serif"', '天工造物图志'), heroFont: getComputedStyle(document.querySelector('.hero__title')).fontFamily };
});
check('all in-page anchors resolve', linkInfo.badAnchors.length === 0, JSON.stringify(linkInfo.badAnchors));
check('Tiangong Serif is loaded and applied to the display title', linkInfo.fontsReady && /Tiangong Serif/.test(linkInfo.heroFont), linkInfo.heroFont);
const origin = new URL(BASE).origin;
const external = requests.filter((u) => !u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:'));
check('zero external network requests', external.length === 0, external.slice(0, 5).join(', '));
check('no failed/bad responses (GLB stub excluded)', bad.length === 0, bad.slice(0, 5).join(', '));
const realErrors = logs.errors.filter((e) => !/ERR_FAILED|Failed to load resource/.test(e));
check('no console errors', realErrors.length === 0, realErrors.slice(0, 3).join(' | '));

await page.screenshot({ path: join(OUT, 'final-top.png') });
await page.evaluate(() => document.getElementById('epilogue').scrollIntoView());
await page.waitForTimeout(600);
await page.screenshot({ path: join(OUT, 'final-epilogue.png') });

await writeFile(join(OUT, 'report.json'), JSON.stringify({ when: new Date().toISOString(), manifestFiles: files, passes, extras, groups, imgCount: imgs.length, results }, null, 2));
await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) { console.log('FAILED:', failed.map((f) => f.name).join('; ')); process.exitCode = 1; }
