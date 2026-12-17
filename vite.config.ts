import { defineConfig, type Plugin, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');

/** Folders under /public whose files are optional drop-ins (models, panoramas, floor plans, textures). */
const ASSET_DIRS = ['models', 'panoramas', 'floorplans', 'textures'] as const;
const IGNORED = /(^|[\\/])(\.gitkeep|README\.md|\.DS_Store|Thumbs\.db)$/i;
const VIRTUAL_ID = 'virtual:asset-manifest';
const RESOLVED_ID = '\0' + VIRTUAL_ID;

function listFiles(dir: string, base = ''): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...listFiles(path.join(dir, entry.name), rel));
    else if (!IGNORED.test(rel)) out.push(rel);
  }
  return out.sort();
}

function buildManifest(): Record<(typeof ASSET_DIRS)[number], string[]> {
  const manifest = {} as Record<(typeof ASSET_DIRS)[number], string[]>;
  for (const d of ASSET_DIRS) manifest[d] = listFiles(path.join(PUBLIC_DIR, d)).map((f) => `/${d}/${f}`);
  return manifest;
}

/**
 * Exposes `virtual:asset-manifest` — the list of optional local assets that actually exist.
 * The app only requests files listed here, so missing drop-ins never produce 404 console errors.
 * Adding/removing a file in a watched folder triggers a full reload in dev.
 */
export function assetManifestPlugin(): Plugin {
  return {
    name: 'serenity-asset-manifest',
    resolveId(id) {
      if (id === VIRTUAL_ID) return RESOLVED_ID;
      return null;
    },
    load(id) {
      if (id === RESOLVED_ID) return `export default ${JSON.stringify(buildManifest())};`;
      return null;
    },
    configureServer(server: ViteDevServer) {
      const watchDirs = ASSET_DIRS.map((d) => path.join(PUBLIC_DIR, d));
      server.watcher.add(watchDirs);
      const onChange = (file: string) => {
        const norm = path.resolve(file);
        if (!watchDirs.some((w) => norm.startsWith(w))) return;
        const graph = server.environments?.client?.moduleGraph ?? server.moduleGraph;
        const mod = graph.getModuleById(RESOLVED_ID);
        if (mod) graph.invalidateModule(mod);
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('add', onChange);
      server.watcher.on('unlink', onChange);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), assetManifestPlugin()],
  server: { port: 5173, strictPort: true, host: 'localhost' },
  preview: { port: 4173 },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2500,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/three/')) return 'three';
          if (id.includes('@react-three') || id.includes('postprocessing') || id.includes('three-stdlib') || id.includes('camera-controls')) return 'r3f';
          return undefined;
        },
      },
    },
  },
});
