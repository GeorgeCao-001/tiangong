// Quick benchmark / sample-frame tester for the trailer compositor.
// node tools/trailer/bench.mjs --times 1.5,3.2,8,12 --out /tmp/trailer-test [--mode film|poster] [--fmt png|jpeg]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { startServer, ROOT, CHROME_BIN, CHROME_ARGS, SYSROOT_LIB } from './server.mjs';

const args = process.argv.slice(2);
const get = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const mode = get('mode', 'film');
const fmt = get('fmt', 'png');
const times = get('times', '1.5,3.0,8,12,20,23,30,32,40,44,48,51.4,53').split(',').map(Number);
const out = get('out', '/tmp/trailer-test');
const vw = Number(get('vw', '1920'));
const vh = Number(get('vh', '1080'));
fs.mkdirSync(out, { recursive: true });

process.env.LD_LIBRARY_PATH = SYSROOT_LIB + (process.env.LD_LIBRARY_PATH ? ':' + process.env.LD_LIBRARY_PATH : '');

const { srv, port } = await startServer(0);
const browser = await chromium.launch({ executablePath: CHROME_BIN, args: CHROME_ARGS, headless: true });
const page = await browser.newPage({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
const t0 = Date.now();
await page.goto(`http://127.0.0.1:${port}/tools/trailer/trailer.html?mode=${mode}`, { waitUntil: 'load' });
await page.evaluate(() => window.Trailer.ready);
const bootMs = Date.now() - t0;
console.log('boot ms:', bootMs, '| logs:', logs.length ? logs.join(' || ') : 'none');
const manifest = await page.evaluate(() => ({
  fontOK: window.Trailer.ST.fontOK,
  turntable: window.Trailer.ST.turntable.available,
  ttFrames: window.Trailer.ST.turntable.frames.length,
  credits: window.Trailer.ST.manifest.credits,
  images: window.Trailer.ST.manifest.images,
}));
console.log('state:', JSON.stringify(manifest));

for (const t of times) {
  const s = Date.now();
  const dataUrl = await page.evaluate(([tt, m, f]) => {
    const T = window.Trailer;
    if (m === 'poster') T.renderPoster(); else T.renderFrame(tt);
    return document.getElementById('stage').toDataURL(f === 'png' ? 'image/png' : 'image/jpeg', 0.95);
  }, [t, mode, fmt]);
  const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
  const name = `${mode}_${t.toFixed(2).replace('.', '_')}.${fmt === 'png' ? 'png' : 'jpg'}`;
  fs.writeFileSync(path.join(out, name), buf);
  console.log(`t=${t}s  ${Date.now() - s}ms  ${(buf.length / 1024).toFixed(0)}KB  ${name}`);
}
if (logs.length) console.log('browser logs:', logs.join('\n'));
await browser.close();
srv.close();
