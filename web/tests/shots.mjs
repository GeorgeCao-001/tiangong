// TIANGONG — visual QA screenshots + console/network report.
// Usage (from repo root, preview server on :4174):
//   tools/chromium_env.sh node web/tests/shots.mjs
//   VIEWPORT=mobile tools/chromium_env.sh node web/tests/shots.mjs
// Env: BASE_URL, SHOT_SET, SETTLE_MS, FORCE_REVEAL=0, REDUCED=1
import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const ROOT = resolve(process.cwd());
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4174/';
const liveOff = process.env.LIVE === 'off' || process.env.REDUCED === '1';
const URL_ = BASE + (liveOff ? (BASE.includes('?') ? '&' : '?') + 'live=off' : '');
const isMobile = process.env.VIEWPORT === 'mobile';
const set = process.env.SHOT_SET || 'latest';
const OUT = join(ROOT, 'web/tests/shots', set, isMobile ? 'mobile' : 'desktop');
const viewport = isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
const sections = ['prologue', 'observatory', 'chrysalis', 'armillary', 'terraces', 'atelier', 'film', 'epilogue'];

const consoleErrors = [];
const warnings = [];
const failedRequests = [];
const badResponses = [];
const pageErrors = [];

const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
const context = await browser.newContext({
  viewport,
  deviceScaleFactor: 1,
  hasTouch: isMobile,
  isMobile,
  locale: 'zh-CN',
  reducedMotion: process.env.REDUCED === '1' ? 'reduce' : 'no-preference',
});
const page = await context.newPage();
page.on('console', (msg) => {
  const t = msg.type();
  if (t === 'error') consoleErrors.push(msg.text());
  else if (t === 'warning') warnings.push(msg.text());
});
page.on('pageerror', (err) => pageErrors.push(String(err)));
page.on('requestfailed', (req) => failedRequests.push(`${req.method()} ${req.url()} — ${req.failure() ? req.failure().errorText : ''}`));
page.on('response', (res) => { if (res.status() >= 400) badResponses.push(`${res.status()} ${res.url()}`); });

page.setDefaultTimeout(60000);
await page.goto(URL_, { waitUntil: 'load', timeout: 180000 });
await page.waitForFunction(() => document.body.classList.contains('is-ready'), null, { timeout: 15000 }).catch(() => {});
await page.waitForFunction(() => { const p = document.getElementById('preloader'); return !p || p.hidden; }, null, { timeout: 10000 }).catch(() => {});
await page.waitForTimeout(Number(process.env.SETTLE_MS || 3500));

await mkdir(OUT, { recursive: true });
await page.screenshot({ path: join(OUT, 'view-hero.png'), timeout: 180000 });

if (process.env.FORCE_REVEAL !== '0') {
  await page.addStyleTag({ content: 'html{scroll-behavior:auto!important;} .js .reveal{opacity:1!important;transform:none!important;} .js .cover__media{opacity:1!important;transform:none!important;}' });
}
await page.addStyleTag({ content: 'html{scroll-behavior:auto!important;}' });

for (const id of sections) {
  const ok = await page.evaluate((id) => {
    const el = document.getElementById(id);
    if (!el) return false;
    const headerH = (document.querySelector('.site-header') || {}).offsetHeight || 0;
    const top = el.getBoundingClientRect().top + window.scrollY - headerH - 8;
    window.scrollTo(0, Math.max(0, top));
    return true;
  }, id);
  if (!ok) continue;
  await page.waitForTimeout(480);
  await page.screenshot({ path: join(OUT, `view-${id}.png`), timeout: 180000 });
}

// hide fixed chrome before full-section captures (Playwright repositions fixed
// layers when capturing beyond the viewport)
await page.addStyleTag({ content: '.site-header,.skip-link,.grain,.vignette,.mobile-menu,.preloader{display:none!important;}' });

for (const id of sections) {
  const loc = page.locator('#' + id);
  if (!(await loc.count())) continue;
  await loc.scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(260);
  try {
    await loc.screenshot({ path: join(OUT, `sec-${id}.png`), timeout: 180000 });
  } catch (err) {
    console.log('section shot failed:', id, err.message);
  }
}
const footer = page.locator('.site-footer');
if (await footer.count()) {
  await footer.scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(300);
  await footer.screenshot({ path: join(OUT, 'sec-footer.png'), timeout: 180000 });
}

const metrics = await page.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  clientWidth: document.documentElement.clientWidth,
  scrollHeight: document.documentElement.scrollHeight,
  innerWidth: window.innerWidth,
  sections: [...document.querySelectorAll('main [data-section]')].map((s) => ({
    id: s.dataset.section,
    top: Math.round(s.getBoundingClientRect().top + window.scrollY),
    h: Math.round(s.getBoundingClientRect().height),
  })),
}));

await writeFile(join(OUT, 'report.json'), JSON.stringify({
  viewport, url: URL_, when: new Date().toISOString(), metrics, consoleErrors, warnings, failedRequests, badResponses, pageErrors,
}, null, 2));

console.log(JSON.stringify({ out: OUT, metrics, consoleErrors, warnings: warnings.slice(0, 12), failedRequests, badResponses, pageErrors }, null, 2));
await browser.close();
