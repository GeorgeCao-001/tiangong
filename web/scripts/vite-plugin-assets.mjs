// TIANGONG — optional Vite plugin: keeps the asset manifest fresh.
// Root vite.config.js usage:
//   import { assetManifest } from './web/scripts/vite-plugin-assets.mjs';
//   export default defineConfig({ ..., plugins: [assetManifest()] });
import { writeManifest, ASSETS_DIR } from './scan-assets.mjs';

export function assetManifest() {
  let root = process.cwd();
  return {
    name: 'tiangong-asset-manifest',
    async configResolved(config) {
      root = config.root;
    },
    async buildStart() {
      const { manifest, changed } = await writeManifest();
      this.addWatchFile?.(ASSETS_DIR);
      if (changed) this.info?.(`[assets] manifest refreshed: ${Object.keys(manifest.files).length} files`);
    },
    configureServer(server) {
      const refresh = async () => {
        try {
          const { changed } = await writeManifest();
          if (changed) server.ws.send({ type: 'full-reload' });
        } catch (err) {
          server.config.logger.warn(`[assets] scan failed: ${err.message}`);
        }
      };
      server.watcher.add(ASSETS_DIR);
      server.watcher.on('add', (file) => { if (file.startsWith(ASSETS_DIR)) refresh(); });
      server.watcher.on('unlink', (file) => { if (file.startsWith(ASSETS_DIR)) refresh(); });
      server.middlewares.use('/__assets-refresh', async (_req, res) => {
        await refresh();
        res.statusCode = 204;
        res.end();
      });
    },
    handleHotUpdate(ctx) {
      if (ctx.file.startsWith(ASSETS_DIR)) {
        writeManifest().then(() => ctx.server.ws.send({ type: 'full-reload' }));
        return [];
      }
    },
  };
}
