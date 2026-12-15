// TIANGONG — armillary real-time viewer probe (GLB + PBR + themes).
import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const ROOT = resolve(process.cwd());
const OUT = join(ROOT, 'web/tests/shots/viewer');
await mkdir(OUT, { recursive: true });
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4174/?live=off';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();
page.setDefaultTimeout(240000);
const logs = [];
const bad = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text().slice(0, 400)}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${String(e).slice(0, 400)}`));
page.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); });
page.on('requestfailed', (r) => bad.push(`FAILED ${r.url()} ${r.failure() ? r.failure().errorText : ''}`));
const t0 = Date.now();
const mark = (s) => console.log(`+${((Date.now() - t0) / 1000).toFixed(1)}s ${s}`);
try {
  await page.goto(BASE, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => document.body.classList.contains('is-ready'), null, { timeout: 30000 });
  await page.waitForFunction(() => document.getElementById('preloader').hidden, null, { timeout: 15000 });
  mark('page ready');
  // scroll so the viewer lazy-inits
  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    const el = document.querySelector('[data-viewer]');
    const h = document.querySelector('.site-header').offsetHeight;
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - h - 20);
  });
  await page.waitForFunction(() => {
    const s = document.querySelector('[data-viewer]');
    return s && (s.classList.contains('is-ready') || s.classList.contains('is-fallback'));
  }, null, { timeout: 240000 });
  mark('viewer settled');
  const state = await page.evaluate(() => {
    const s = document.querySelector('[data-viewer]');
    return {
      cls: s.className,
      note: (s.querySelector('[data-viewer-note]') || {}).innerText,
      loadingHidden: s.querySelector('[data-viewer-loading]').hidden,
      canvas: (() => { const c = s.querySelector('[data-viewer-canvas]'); return { w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight }; })(),
      themes: [...s.querySelectorAll('[data-theme]')].map((b) => `${b.dataset.theme}:${b.getAttribute('aria-pressed')}`),
    };
  });
  console.log('STATE', JSON.stringify(state));
  await page.waitForTimeout(2500);
  await page.screenshot({ path: join(OUT, 'viewer-view.png') });
  mark('viewport shot');
  for (const theme of ['modeled', 'obsidian-gold', 'celadon', 'wire']) {
    try {
      await page.locator(`[data-theme="${theme}"]`).click({ timeout: 60000 });
      await page.waitForTimeout(1600);
      await page.locator('.stage').screenshot({ path: join(OUT, `stage-${theme}.png`), timeout: 120000 });
      mark(`theme ${theme} shot`);
    } catch (err) {
      console.log(`theme ${theme} failed:`, err.message.slice(0, 200));
    }
  }
  // plates area
  await page.evaluate(() => {
    const el = document.querySelector('.arm__plates');
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 90);
  });
  await page.waitForTimeout(900);
  await page.screenshot({ path: join(OUT, 'plates.png') });
  mark('plates shot');
  // pass viewer state
  const pass = await page.evaluate(() => {
    const g = document.querySelector('[data-pass-group="armillary"]');
    return {
      visibleTabs: [...g.querySelectorAll('[data-pass-btn]')].filter((b) => !b.hidden).map((b) => b.dataset.passBtn),
      title: (g.querySelector('[data-pass-title]') || {}).innerText,
      index: (g.querySelector('[data-pass-index]') || {}).innerText,
      active: (g.querySelector('.pass-frame.is-active') || {}).dataset ? g.querySelector('.pass-frame.is-active').dataset.pass : null,
    };
  });
  console.log('PASS', JSON.stringify(pass));
  // click a pass and lightbox check
  await page.locator('[data-pass-group="armillary"] [data-pass-btn="wire"]').click().catch(() => {});
  await page.waitForTimeout(900);
  await page.locator('.arm__plates').screenshot({ path: join(OUT, 'plates-wire.png') }).catch(() => {});
} catch (err) {
  console.log('VIEWER PROBE ERROR', err.message.slice(0, 600));
}
console.log('--- logs ---');
for (const l of logs) console.log(l);
console.log('--- bad responses ---', JSON.stringify(bad));
await browser.close();
