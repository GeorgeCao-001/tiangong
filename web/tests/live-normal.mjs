// TIANGONG — LIVE (normal motion) probe: no live=off, no reduced motion.
// Confirms the hero + specimen shaders mount and run; screenshots are best-effort
// on SwiftShader because continuous raymarching keeps the software rasteriser busy.
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const ROOT = resolve(process.cwd());
const OUT = join(ROOT, 'web/tests/shots/live-normal');
await mkdir(OUT, { recursive: true });
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4174/';
const W = Number(process.env.W || 1440);
const H = Number(process.env.H || 900);
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const page = await context.newPage();
page.setDefaultTimeout(300000);
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text().slice(0, 400)}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${String(e).slice(0, 400)}`));
const t0 = Date.now();
const mark = (s) => console.log(`+${((Date.now() - t0) / 1000).toFixed(1)}s ${s}`);
try {
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 });
  mark('domcontentloaded');
  const pre = await page.evaluate(() => ({ igniting: document.getElementById('hero').className, preHidden: document.getElementById('preloader').hidden })).catch(() => null);
  console.log('early state', JSON.stringify(pre));
  await page.waitForFunction(() => document.getElementById('hero').classList.contains('is-live') || document.getElementById('hero').classList.contains('is-fallback'), null, { timeout: 300000 });
  mark('hero settled: ' + await page.evaluate(() => document.getElementById('hero').className));
  await page.waitForFunction(() => document.getElementById('preloader').hidden, null, { timeout: 60000 }).catch(() => {});
  mark('preloader hidden');
  // try a hero screenshot while the shader animates
  try {
    await page.screenshot({ path: join(OUT, 'hero-live.png'), timeout: Number(process.env.SHOT_TIMEOUT || 240000) });
    mark('hero screenshot OK');
  } catch (e) {
    mark('hero screenshot FAILED: ' + e.message.slice(0, 120));
  }
  // seed/nav checks
  const nav = await page.evaluate(() => ({
    active: [...document.querySelectorAll('.site-nav a.is-active')].map((a) => a.dataset.nav),
    liveBadge: document.querySelector('.live-badge').innerText.replace(/\n/g, ' | '),
    failed: document.getElementById('hero').classList.contains('is-fallback'),
  }));
  console.log('NAV/HERO', JSON.stringify(nav));
  // specimen (second live instance)
  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    const el = document.querySelector('[data-specimen]');
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 110);
  });
  mark('scrolled to specimen');
  await page.waitForFunction(() => {
    const c = document.querySelector('[data-specimen-canvas]');
    return c && c.width > 2 && c.height > 2 && !document.querySelector('.live').classList.contains('is-igniting');
  }, null, { timeout: 300000 });
  mark('specimen settled: ' + await page.evaluate(() => document.querySelector('.live').className));
  // let it animate a few frames
  await page.waitForTimeout(6000);
  try {
    await page.locator('.live').screenshot({ path: join(OUT, 'specimen-live.png'), timeout: Number(process.env.SHOT_TIMEOUT || 240000) });
    mark('specimen screenshot OK');
  } catch (e) {
    mark('specimen screenshot FAILED: ' + e.message.slice(0, 120));
  }
  // interactions
  const before = await page.locator('[data-specimen-seed-big]').textContent();
  const t = Date.now();
  await page.locator('[data-specimen-randomize]').click({ timeout: 180000 });
  await page.waitForTimeout(400);
  const after = await page.locator('[data-specimen-seed-big]').textContent();
  mark(`randomize ${((Date.now() - t) / 1000).toFixed(1)}s ${before} -> ${after}`);
  await page.locator('[data-specimen-mode="wire"]').click({ timeout: 180000 });
  await page.waitForTimeout(500);
  await page.locator('[data-specimen-rotate]').click({ timeout: 180000 });
  const st = await page.evaluate(() => ({
    mode: [...document.querySelectorAll('[data-specimen-mode]')].map((b) => `${b.dataset.specimenMode}:${b.getAttribute('aria-pressed')}`),
    pause: document.querySelector('[data-specimen-pause]').getAttribute('aria-pressed'),
    rotate: document.querySelector('[data-specimen-rotate]').getAttribute('aria-pressed'),
  }));
  console.log('SPECIMEN STATE', JSON.stringify(st));
  await page.waitForTimeout(4000);
  try {
    await page.locator('.live').screenshot({ path: join(OUT, 'specimen-wire.png'), timeout: Number(process.env.SHOT_TIMEOUT || 240000) });
    mark('specimen wire screenshot OK');
  } catch (e) {
    mark('specimen wire screenshot FAILED: ' + e.message.slice(0, 120));
  }
} catch (err) {
  console.log('LIVE NORMAL ERROR', err.message.slice(0, 600));
}
console.log('--- console ---');
for (const l of logs) console.log(l);
await browser.close();
