// TIANGONG — real-shader probe (slow on SwiftShader: ~40-90s per WebGL2 mount).
// Verifies WebGL2 crystal.js integration on hero + specimen with reduced motion
// (single frame per canvas), and measures interaction/redraw timing.
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const ROOT = resolve(process.cwd());
const OUT = join(ROOT, 'web/tests/shots/live');
await mkdir(OUT, { recursive: true });
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4174/';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
const page = await context.newPage();
page.setDefaultTimeout(180000);
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text().slice(0, 300)}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${String(e).slice(0, 300)}`));
const t0 = Date.now();
const mark = (s) => console.log(`+${((Date.now() - t0) / 1000).toFixed(1)}s ${s}`);
try {
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 });
  mark('domcontentloaded');
  await page.waitForFunction(() => document.getElementById('hero').classList.contains('is-live'), null, { timeout: 180000 });
  mark('hero is-live');
  await page.waitForFunction(() => document.getElementById('preloader').hidden, null, { timeout: 60000 });
  mark('preloader hidden');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(OUT, 'hero.png') });
  mark('hero screenshot');
  // interaction timing on hero (drag is free; no click controls on hero)
  // scroll to the specimen (second mount)
  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    const el = document.querySelector('[data-specimen]');
    const y = el.getBoundingClientRect().top + window.scrollY - 120;
    window.scrollTo(0, y);
  });
  mark('scrolled to specimen');
  await page.waitForFunction(() => {
    const c = document.querySelector('[data-specimen-canvas]');
    return c && c.width > 2 && c.height > 2;
  }, null, { timeout: 240000 });
  mark('specimen canvas mounted');
  await page.waitForTimeout(1500);
  await page.locator('.live').screenshot({ path: join(OUT, 'specimen.png') });
  mark('specimen screenshot');
  // UI interactions: seed, material, pause toggles
  const before = await page.locator('[data-specimen-seed-big]').textContent();
  const tClick = Date.now();
  await page.locator('[data-specimen-randomize]').click({ timeout: 120000 });
  await page.waitForTimeout(300);
  const after = await page.locator('[data-specimen-seed-big]').textContent();
  mark(`randomize click took ${((Date.now() - tClick) / 1000).toFixed(1)}s, seed ${before} -> ${after}`);
  await page.locator('[data-specimen-mode="gold"]').click({ timeout: 120000 });
  await page.waitForTimeout(400);
  await page.locator('[data-specimen-pause]').click({ timeout: 120000 });
  await page.waitForTimeout(300);
  const states = await page.evaluate(() => ({
    mode: [...document.querySelectorAll('[data-specimen-mode]')].map((b) => `${b.dataset.specimenMode}:${b.getAttribute('aria-pressed')}`),
    pause: document.querySelector('[data-specimen-pause]').getAttribute('aria-pressed'),
    rotate: document.querySelector('[data-specimen-rotate]').getAttribute('aria-pressed'),
    pauseLabel: document.querySelector('[data-specimen-pause]').innerText.replace(/\n/g, ' '),
  }));
  console.log(JSON.stringify(states));
  await page.waitForTimeout(500);
  await page.locator('.live').screenshot({ path: join(OUT, 'specimen-gold.png') });
  mark('specimen gold screenshot');
} catch (err) {
  console.log('LIVE PROBE ERROR', err.message.slice(0, 600));
}
console.log('--- console ---');
for (const l of logs) console.log(l);
await browser.close();
