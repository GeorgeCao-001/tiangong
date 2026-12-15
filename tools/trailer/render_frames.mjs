// Render trailer frames with headless Chromium (Playwright) in parallel.
// Each page renders its share of frames and POSTs the PNG/JPEG blob back to the
// local server, which writes it to --out. Never passes large payloads through
// the Playwright protocol, so throughput stays high.
//
//   node tools/trailer/render_frames.mjs --out video/frames_src --workers 6
//   node tools/trailer/render_frames.mjs --out video/frames_src --workers 1 --start 0 --end 24
//   node tools/trailer/render_frames.mjs --mode poster --out video --workers 1
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { startServer, ROOT, CHROME_BIN, CHROME_ARGS, SYSROOT_LIB } from './server.mjs';

const args = process.argv.slice(2);
const get = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const has = (k) => args.includes('--' + k);

const mode = get('mode', 'film');
const pageName = get('page', 'trailer.html');
const fmt = get('fmt', 'png');
const workers = Math.max(1, Number(get('workers', '4')));
const FPS = Number(get('fps', '24'));
const DURATION = Number(get('duration', '54'));
const TOTAL = Math.round(DURATION * FPS);
const start = Number(get('start', '0'));
const end = Number(get('end', String(mode === 'poster' ? 1 : TOTAL)));
const outDir = path.resolve(ROOT, get('out', 'video/frames_src'));
const vw = Number(get('vw', '1920')), vh = Number(get('vh', '1080'));
fs.mkdirSync(outDir, { recursive: true });

process.env.LD_LIBRARY_PATH = SYSROOT_LIB + (process.env.LD_LIBRARY_PATH ? ':' + process.env.LD_LIBRARY_PATH : '');

const { srv, port } = await startServer(0, { frameDir: outDir });

const jobs = [];
if (mode === 'poster') {
  jobs.push({ name: 'poster.png', t: 52.0, poster: true });
} else {
  for (let f = start; f < end; f++) jobs.push({ name: `frame_${String(f).padStart(4, '0')}.${fmt === 'png' ? 'png' : 'jpg'}`, t: f / FPS, poster: false });
}

const t0 = Date.now();
let done = 0;
let failed = 0;

async function runWorker(wi, myJobs) {
  // Each worker gets its OWN Chromium instance (and therefore its own software GPU
  // process): sharing one browser serialises all Canvas rasterisation through a
  // single GPU process, which is ~5–8× slower.
  const browser = await chromium.launch({ executablePath: CHROME_BIN, args: CHROME_ARGS, headless: true });
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error(`[w${wi}] pageerror: ${e.message}`));
  await page.goto(`http://127.0.0.1:${port}/tools/trailer/${pageName}?mode=${mode}`, { waitUntil: 'load' });
  await page.evaluate(() => window.Trailer.ready);
  for (const job of myJobs) {
    let ok = false, lastErr = '';
    for (let attempt = 0; attempt < 3 && !ok; attempt++) {
      try {
        ok = await page.evaluate(async ([t, name, poster, mime, quality]) => {
          const T = window.Trailer;
          if (poster) T.renderPoster(); else T.renderFrame(t);
          const c = document.getElementById('stage');
          const blob = await new Promise((resolve) => c.toBlob(resolve, mime, quality));
          if (!blob) return false;
          const r = await fetch('/__frame?name=' + encodeURIComponent(name), { method: 'POST', body: blob });
          return r.ok;
        }, [job.t, job.name, job.poster, fmt === 'png' ? 'image/png' : 'image/jpeg', 0.96]);
        if (!ok) lastErr = 'evaluate returned false';
      } catch (e) { lastErr = String(e && e.message || e); }
    }
    if (ok) done++; else { failed++; console.error(`[w${wi}] FAILED ${job.name}: ${lastErr}`); }
    if (done % 48 === 0 || done === jobs.length) {
      const el = (Date.now() - t0) / 1000;
      console.log(`[render] ${done}/${jobs.length} frames  ${el.toFixed(1)}s  ${(done / Math.max(el, 0.001)).toFixed(2)} fps  eta ${(el / Math.max(done, 1) * (jobs.length - done)).toFixed(0)}s`);
    }
  }
  await browser.close();
}

// interleave jobs across workers so every worker gets similar cost
const buckets = Array.from({ length: workers }, () => []);
jobs.forEach((j, i) => buckets[i % workers].push(j));
await Promise.all(buckets.map((b, i) => runWorker(i, b)));

srv.close();
const el = (Date.now() - t0) / 1000;
console.log(`[render] done: ${done} ok, ${failed} failed in ${el.toFixed(1)}s -> ${outDir}`);
process.exit(failed ? 1 : 0);
