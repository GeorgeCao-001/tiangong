#!/usr/bin/env node
// Capture a still from the real-time CHRYSALIS WebGL shader with headless Chromium.
// Usage: node tools/crystal_shot.mjs --out renders/raw/crystal-hero-raw.png --w 2400 --h 1600 --seed 7 --style glass --ss 2 --steps 150
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = '/home/george/dev/entertainment/tiangong';
const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith('--')) args[a.slice(2)] = process.argv[i + 1]?.startsWith('--') || process.argv[i + 1] === undefined ? true : process.argv[++i];
}
const W = parseInt(args.w || 960, 10);
const H = parseInt(args.h || 600, 10);
const out = args.out || 'renders/raw/crystal-test.png';
const q = new URLSearchParams({
  w: String(W), h: String(H),
  seed: args.seed ?? 7, style: args.style ?? 'glass', diag: args.diag ?? 'none',
  palette: args.palette ?? 'default', time: args.time ?? 0,
  yaw: args.yaw ?? 0.55, pitch: args.pitch ?? 0.23, shift: args.shift ?? 0,
  ss: args.ss ?? 1, steps: args.steps ?? 140, exposure: args.exposure ?? 1.02,
});
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/scenes/crystal/offline.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const chrome = process.env.CHROME_BIN || '/home/george/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
process.env.LD_LIBRARY_PATH = '/home/george/dev/entertainment/tiangong/.tools/sysroot/usr/lib/x86_64-linux-gnu' + (process.env.LD_LIBRARY_PATH ? ':' + process.env.LD_LIBRARY_PATH : '');
const t0 = Date.now();
const browser = await chromium.launch({
  executablePath: chrome,
  headless: true,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-gpu-sandbox'],
});
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
const url = `http://127.0.0.1:${port}/scenes/crystal/offline.html?${q}`;
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
try {
  await page.waitForFunction(() => window.__crystalReady === true || window.__crystalError, null, { timeout: 600000 });
} catch (e) {
  errors.push('timeout waiting for crystal: ' + e.message);
}
const info = await page.evaluate(() => ({ ready: window.__crystalReady, err: window.__crystalError, supported: window.__crystal?.supported }));
if (info.err) errors.push('crystal error: ' + info.err);
await page.waitForTimeout(300);
fs.mkdirSync(path.dirname(path.join(ROOT, out)), { recursive: true });
let saved = false;
try {
  // Robust exact readback: read the WebGL framebuffer in horizontal strips, no compositor/PNG encode in the browser.
  const stripH = 176;
  const chunks = [];
  for (let y = 0; y < H; y += stripH) {
    const h = Math.min(stripH, H - y);
    const b64 = await page.evaluate(({ x0, y0, w, h }) => {
      const c = document.getElementById('c');
      const gl = c.getContext('webgl2');
      const buf = new Uint8Array(w * h * 4);
      gl.readPixels(0, y0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      let s = '';
      const chunk = 0x8000;
      for (let i = 0; i < buf.length; i += chunk) {
        s += String.fromCharCode.apply(null, buf.subarray(i, i + chunk));
      }
      return btoa(s);
    }, { x0: 0, y0: y, w: W, h });
    chunks.push(Buffer.from(b64, 'base64'));
    process.stderr.write(`[crystal] read strip ${y + h}/${H}\n`);
  }
  const rawPath = path.join(ROOT, out + '.rgba');
  fs.writeFileSync(rawPath, Buffer.concat(chunks));
  const py = path.join(ROOT, '.venv/bin/python');
  const r = await import('node:child_process');
  r.execFileSync(py, [path.join(ROOT, 'tools/rgba_to_png.py'), rawPath, String(W), String(H), path.join(ROOT, out)], { stdio: 'inherit' });
  fs.unlinkSync(rawPath);
  saved = true;
} catch (e) {
  errors.push('readPixels capture failed: ' + e.message);
}
if (!saved) {
  await page.screenshot({ path: path.join(ROOT, out), type: 'png', timeout: 600000 });
}
const secs = ((Date.now() - t0) / 1000).toFixed(1);
console.log(JSON.stringify({ out, size: `${W}x${H}`, seconds: secs, info, errors: errors.slice(0, 8) }, null, 2));
await browser.close();
server.close();
if (!info.ready) process.exit(1);
