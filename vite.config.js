import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { assetManifest } from './web/scripts/vite-plugin-assets.mjs';

export default defineConfig({
  base: './',
  root: resolve(import.meta.dirname, 'web'),
  publicDir: resolve(import.meta.dirname, 'web/public'),
  plugins: [assetManifest()],
  server: { host: '127.0.0.1', port: 4174, strictPort: true },
  preview: { host: '127.0.0.1', port: 4174, strictPort: true },
  build: {
    outDir: resolve(import.meta.dirname, 'web/dist'),
    emptyOutDir: true,
    target: 'es2020',
    assetsInlineLimit: 4096,
  },
});
