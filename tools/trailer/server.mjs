// Minimal static file server for the trailer compositor (repo root as web root).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CHROME_BIN = '/home/george/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
export const SYSROOT_LIB = '/home/george/dev/entertainment/tiangong/.tools/sysroot/usr/lib/x86_64-linux-gnu';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.mp4': 'video/mp4', '.wav': 'audio/wav',
};

export function startServer(port = 0, opts = {}) {
  const frameDir = opts.frameDir || null;
  return new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      try {
        const u = new URL(req.url, 'http://x');
        if (req.method === 'POST' && u.pathname === '/__frame' && frameDir) {
          const name = u.searchParams.get('name') || '';
          if (!/^[A-Za-z0-9_.-]+$/.test(name)) { res.writeHead(400); res.end('bad name'); return; }
          const chunks = [];
          req.on('data', (c) => chunks.push(c));
          req.on('end', () => {
            fs.writeFileSync(path.join(frameDir, name), Buffer.concat(chunks));
            res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok');
          });
          return;
        }
        let p = decodeURIComponent(u.pathname);
        if (p.endsWith('/')) p += 'index.html';
        const fp = path.normalize(path.join(ROOT, p));
        if (!fp.startsWith(ROOT)) { res.writeHead(403); res.end('forbidden'); return; }
        fs.readFile(fp, (err, data) => {
          if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('not found: ' + p); return; }
          res.writeHead(200, {
            'Content-Type': MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream',
            'Content-Length': data.length,
            'Cache-Control': 'no-store',
          });
          res.end(data);
        });
      } catch (e) {
        res.writeHead(500); res.end(String(e));
      }
    });
    srv.on('error', reject);
    srv.listen(port, '127.0.0.1', () => resolve({ srv, port: srv.address().port }));
  });
}

export const CHROME_ARGS = [
  '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--disable-dev-shm-usage', '--force-device-scale-factor=1', '--hide-scrollbars',
  '--font-render-hinting=none', '--disable-lcd-text', '--allow-file-access-from-files',
];
