import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/home/george/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome', args: ['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); page.setDefaultTimeout(60000);
const errors = []; page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); }); page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
await page.route('**/assets/video/tiangong-trailer.mp4', r => r.abort());
await page.route('**/assets/models/armillary.glb', r => r.abort());
const t0 = Date.now();
await page.goto('http://127.0.0.1:4175/?live=off', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => document.body.classList.contains('is-ready'), null, { timeout: 60000, polling: 200 });
await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; });
const sections = ['#hero','#prologue','#observatory','#chrysalis','#armillary','#terraces','#atelier','#film','#epilogue','footer.site-footer'];
for (const sel of sections) {
  const h = await page.evaluate((sel) => { const el = document.querySelector(sel); if (!el) return 0; window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 80); return el.getBoundingClientRect().height; }, sel);
  await page.waitForTimeout(600);
  for (let y = 650; y < h; y += 650) {
    await page.evaluate(([sel, y]) => { const el = document.querySelector(sel); if (el) window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 80 + y); }, [sel, y]);
    await page.waitForTimeout(280);
  }
  await page.waitForFunction((sel) => { const el = document.querySelector(sel); return !el || [...el.querySelectorAll('img[data-asset]')].every((i) => i.hidden || (i.complete && i.naturalWidth > 0)); }, sel, { timeout: 25000, polling: 250 }).catch(() => {});
}
const res = await page.evaluate(() => ({
  imgs: [...document.querySelectorAll('img[data-asset]')].map((i) => ({ a: i.dataset.asset, hidden: i.hidden, complete: i.complete, nw: i.naturalWidth })),
  fonts: ['Tiangong Serif','Cormorant','Plex Mono'].map((f) => [f, document.fonts.check(`16px "${f}"`, '天工 TIANGONG')]),
  fontsLoaded: [...document.fonts].map((f) => `${f.family}:${f.weight}:${f.status}`),
  overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  metas: [...document.querySelectorAll('[data-meta]')].filter((e) => !e.textContent.trim() || e.textContent.trim() === '—').map((e) => e.dataset.meta),
  placeholders: ['PLATE IN PREPARATION','图版制作中','即将放映','PREMIERE SOON','TBA'].filter((t) => document.body.innerText.includes(t)),
  sw: document.documentElement.scrollHeight,
}));
const bad = res.imgs.filter((i) => !i.hidden && !(i.complete && i.nw > 0));
console.log('ELAPSED', ((Date.now() - t0) / 1000).toFixed(1), 's');
console.log('VISIBLE_HYDRATED', res.imgs.filter((i) => !i.hidden).length, 'BAD', JSON.stringify(bad));
console.log('HIDDEN', JSON.stringify(res.imgs.filter((i) => i.hidden).map((i) => i.a)));
console.log('FONT_CHECKS', JSON.stringify(res.fonts), 'UNLOADED', JSON.stringify(res.fontsLoaded.filter((x) => !x.endsWith('loaded'))));
console.log('OVERFLOW', res.overflow, 'META_UNFILLED', JSON.stringify(res.metas), 'PLACEHOLDERS', JSON.stringify(res.placeholders), 'SCROLL_H', res.sw);
console.log('ERRORS', JSON.stringify(errors));
await browser.close();
