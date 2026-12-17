import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assetManifestPlugin } from './vite.config.ts';

/**
 * Single-file build: `npm run build:single` → dist-single/index.html, one self-contained page
 * (code, styles, fonts, project data and the master-plan image inside). It opens straight from disk;
 * the satellite map, place search and driving routes still come from online services.
 */

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const EMBEDDED_SINGLE = path.join(ROOT, 'src/lib/embed/embedded.single.ts');

/** `…/embed/embedded` → the variant with the data and image packed in */
function embedData(): Plugin {
  return {
    name: 'serenity-embed-data',
    enforce: 'pre',
    resolveId(id) {
      return /(^|\/)embed\/embedded$/.test(id) ? EMBEDDED_SINGLE : null;
    },
  };
}

/** Moves the built script and stylesheet into index.html, and inlines the favicon. */
function inlineIntoHtml(): Plugin {
  return {
    name: 'serenity-inline-html',
    enforce: 'post',
    generateBundle(_, bundle) {
      const html = Object.values(bundle).find((f) => f.type === 'asset' && f.fileName === 'index.html');
      if (!html || html.type !== 'asset') return;
      let page = String(html.source);
      for (const [name, file] of Object.entries(bundle)) {
        if (file.type === 'chunk' && file.isEntry) {
          const code = file.code.replace(/<\/script/gi, '<\\/script');
          const tag = new RegExp(`<script[^>]*src="[^"]*${file.fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*></script>`);
          page = page.replace(tag, () => '');
          page = page.replace('</body>', () => `<script type="module">${code}</script>\n</body>`);
          delete bundle[name];
        } else if (file.type === 'asset' && file.fileName.endsWith('.css')) {
          const tag = new RegExp(`<link[^>]*href="[^"]*${file.fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>`);
          page = page.replace(tag, () => `<style>${String(file.source)}</style>`);
          delete bundle[name];
        }
      }
      const icon = fs.readFileSync(path.join(ROOT, 'public/favicon.svg'));
      page = page.replace(/href="\/favicon\.svg"/, `href="data:image/svg+xml;base64,${icon.toString('base64')}"`);
      html.source = page;
    },
  };
}

export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [embedData(), react(), tailwindcss(), assetManifestPlugin(), inlineIntoHtml()],
  build: {
    target: 'es2022',
    outDir: 'dist-single',
    emptyOutDir: true,
    assetsInlineLimit: () => true,
    cssCodeSplit: false,
    modulePreload: false,
    chunkSizeWarningLimit: 20000,
    rollupOptions: {
      output: { codeSplitting: false },
    },
  },
});
