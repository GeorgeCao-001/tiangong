#!/usr/bin/env node
// TIANGONG — render social wallpapers (2560×1440) and OG card (1200×630) from docs/social/social.html.
// Uses final hero masters from renders/ when present, otherwise docs/catalogue/assets/*.jpg.
// Usage: node tools/catalogue/social.mjs
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = '/home/george/dev/entertainment/tiangong';
const OUT = path.join(ROOT, 'docs/social');
const CHROME = process.env.CHROME_BIN || '/home/george/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
process.env.LD_LIBRARY_PATH = '/home/george/dev/entertainment/tiangong/.tools/sysroot/usr/lib/x86_64-linux-gnu' + (process.env.LD_LIBRARY_PATH ? ':' + process.env.LD_LIBRARY_PATH : '');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/docs/social/social.html';
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--force-color-profile=srgb'] });
const page = await browser.newPage({ viewport: { width: 2600, height: 1600 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`http://127.0.0.1:${port}/docs/social/social.html`, { waitUntil: 'load', timeout: 120000 });
await page.evaluate(async () => {
  for (const img of document.querySelectorAll('img[data-hero]')) {
    const chap = img.getAttribute('data-hero');
    try {
      const r = await fetch(`/renders/${chap}-hero.png`, { method: 'HEAD' });
      if (r.ok) img.src = `/renders/${chap}-hero.png`;
    } catch (e) { /* keep jpg fallback */ }
  }
  await document.fonts.ready;
  await Promise.all(Array.from(document.images).map((img) => img.complete && img.naturalWidth ? Promise.resolve() : new Promise((res) => { img.addEventListener('load', res, { once: true }); img.addEventListener('error', res, { once: true }); })));
});
await page.waitForTimeout(400);
const cards = await page.$$('.card');
const results = [];
for (const el of cards) {
  const name = await el.getAttribute('data-card');
  const box = await el.boundingBox();
  const file = path.join(OUT, name + '.png');
  await el.screenshot({ path: file, type: 'png' });
  results.push({ name, size: `${Math.round(box.width)}x${Math.round(box.height)}`, bytes: fs.statSync(file).size });
}
// JPEG sibling for the OG card (web-friendly: docs/social/og-1200x630.jpg -> web/public/assets/ui/og.jpg)
const ogPng = path.join(OUT, 'og-1200x630.png');
if (fs.existsSync(ogPng)) {
  try {
    const { execFileSync } = await import('node:child_process');
    execFileSync(path.join(ROOT, '.venv/bin/python'), ['-c', `
from PIL import Image
im = Image.open(${JSON.stringify(ogPng)}).convert('RGB')
assert im.size == (1200, 630), im.size
im.save(${JSON.stringify(path.join(OUT, 'og-1200x630.jpg'))}, 'JPEG', quality=92, optimize=True, subsampling=0)
`]);
  } catch (e) { errors.push('og jpg: ' + e.message); }
}
console.log(JSON.stringify({ results, errors: errors.slice(0, 6) }, null, 2));
await browser.close();
server.close();
process.exit(errors.length ? 1 : 0);
