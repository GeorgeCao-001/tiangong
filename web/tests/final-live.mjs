// TIANGONG — final LIVE crystal capture (no live=off, no reduced motion).
// VIEWPORT=desktop|mobile   MODES=1 to cycle material modes on the specimen.
// SwiftShader is slow: screenshots can take 30–120 s each; run with patience.
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const ROOT = resolve(process.cwd());
const isMobile = process.env.VIEWPORT === 'mobile';
const OUT = join(ROOT, 'web/tests/shots/final-live', isMobile ? 'mobile' : 'desktop');
await mkdir(OUT, { recursive: true });
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4174/';
const viewport = isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
const SHOT_TIMEOUT = Number(process.env.SHOT_TIMEOUT || 300000);
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
const context = await browser.newContext({
  viewport, deviceScaleFactor: 1, isMobile, hasTouch: isMobile, locale: 'zh-CN',
});
const page = await context.newPage();
page.setDefaultTimeout(SHOT_TIMEOUT);
const logs = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text().slice(0, 300)}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${String(e).slice(0, 300)}`));
const bad = [];
page.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); });
const t0 = Date.now();
const mark = (s) => console.log(`+${((Date.now() - t0) / 1000).toFixed(1)}s ${s}`);

async function shot(target, name) {
  try {
    if (target === 'page') await page.screenshot({ path: join(OUT, name), timeout: SHOT_TIMEOUT });
    else await page.locator(target).first().screenshot({ path: join(OUT, name), timeout: SHOT_TIMEOUT });
    mark(`shot ${name} OK`);
  } catch (e) {
    mark(`shot ${name} FAILED: ${e.message.slice(0, 100)}`);
  }
}

try {
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => {
    const h = document.getElementById('hero');
    return h && (h.classList.contains('is-live') || h.classList.contains('is-fallback'));
  }, null, { timeout: 420000 });
  mark('hero settled: ' + await page.evaluate(() => document.getElementById('hero').className));
  await page.waitForFunction(() => document.getElementById('preloader').hidden, null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(2500);
  const meta = await page.evaluate(() => ({
    activeNav: [...document.querySelectorAll('.site-nav a.is-active')].map((a) => a.dataset.nav),
    badge: document.querySelector('.live-badge').innerText.replace(/\n/g, ' | '),
    seed: (document.querySelector('[data-specimen-seed-big]') || {}).textContent,
  }));
  mark('hero info ' + JSON.stringify(meta));
  await shot('page', 'hero-live.png');

  // specimen (lazy mount on approach)
  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    const el = document.querySelector('[data-specimen]');
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - (window.innerWidth < 600 ? 70 : 110));
  });
  mark('scrolled to specimen');
  await page.waitForFunction(() => {
    const c = document.querySelector('[data-specimen-canvas]');
    const live = document.querySelector('.live');
    return c && c.width > 2 && c.height > 2 && live && !live.classList.contains('is-igniting');
  }, null, { timeout: 420000 });
  mark('specimen settled: ' + await page.evaluate(() => document.querySelector('.live').className));
  await page.waitForTimeout(2500);
  await shot('.live', 'specimen-live.png');

  if (process.env.MODES !== '0') {
    for (const mode of ['gold', 'obsidian', 'wire', 'glass']) {
      const t = Date.now();
      await page.locator(`[data-specimen-mode="${mode}"]`).click({ timeout: SHOT_TIMEOUT });
      await page.waitForTimeout(900);
      mark(`mode ${mode} clicked (${((Date.now() - t) / 1000).toFixed(1)}s)`);
      await shot('.live__frame', `specimen-${mode}.png`);
    }
    const before = await page.locator('[data-specimen-seed-big]').textContent();
    await page.locator('[data-specimen-randomize]').click({ timeout: SHOT_TIMEOUT });
    await page.waitForTimeout(600);
    const after = await page.locator('[data-specimen-seed-big]').textContent();
    mark(`randomize seed ${before} -> ${after}`);
    const states = await page.evaluate(() => ({
      modes: [...document.querySelectorAll('[data-specimen-mode]')].map((b) => `${b.dataset.specimenMode}:${b.getAttribute('aria-pressed')}`),
      pause: document.querySelector('[data-specimen-pause]').getAttribute('aria-pressed'),
      rotate: document.querySelector('[data-specimen-rotate]').getAttribute('aria-pressed'),
    }));
    mark('state ' + JSON.stringify(states));
  }
} catch (err) {
  mark('ERROR ' + err.message.slice(0, 400));
}
console.log('--- logs ---');
for (const l of logs) console.log(l);
console.log('--- bad responses ---', JSON.stringify(bad));
await browser.close();
