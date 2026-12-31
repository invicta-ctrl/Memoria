import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

// Anything larger (the 3D libraries) is cached the first time it is used instead of on install.
const PRECACHE_LIMIT = 200 * 1024;

/** The screen that scans a link code, with its decoder. */
const SCAN = /^assets\/Scan-[^/]+\.js$/;

/**
 * Names that screen's file in the sign-in page, which does not load it: the Worker serves someone who is not signed in
 * only the files that page names.
 */
function scanFile(): Plugin {
  return {
    name: 'memoria-scan-file',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle, path }) {
        if (!path.endsWith('signin.html')) return html;
        const files = Object.keys(bundle ?? {}).filter((name) => SCAN.test(name));
        if (files.length !== 1) throw new Error('The scan screen is not one file of its own');
        return [{ tag: 'meta', attrs: { name: 'later', content: `/${files[0]}` }, injectTo: 'head' }];
      },
    },
  };
}

/** Builds src/sw.ts as one classic script at /sw.js with this build's file list and version baked in. */
function serviceWorker(): Plugin {
  return {
    name: 'memoria-service-worker',
    apply: 'build',
    enforce: 'post',
    buildStart() {
      this.emitFile({ type: 'chunk', id: resolve('src/sw.ts'), fileName: 'sw.js' });
    },
    generateBundle(_, bundle) {
      const worker = bundle['sw.js'];
      if (worker?.type !== 'chunk') return this.error('sw.js was not built');
      if (worker.imports.length || worker.dynamicImports.length) return this.error('sw.js must be self-contained');

      // What the first screen needs is saved whatever its size; only lazy files are held to the limit.
      const initial = new Set<string>();
      const visit = (name: string) => {
        const chunk = bundle[name];
        if (chunk?.type !== 'chunk' || initial.has(name)) return;
        initial.add(name);
        chunk.imports.forEach(visit);
      };
      for (const [name, output] of Object.entries(bundle)) if (name !== 'sw.js' && output.type === 'chunk' && output.isEntry) visit(name);

      const files = new Set<string>(['/']);
      const fingerprint = createHash('sha256');
      for (const [name, output] of Object.entries(bundle).sort(([a], [b]) => a.localeCompare(b))) {
        if (name === 'sw.js' || name.endsWith('.map')) continue;
        const source = output.type === 'chunk' ? output.code : output.source;
        fingerprint.update(name).update(source);
        // A signed-in device never scans a link code, so the decoder is not saved for it.
        if (!name.endsWith('.html') && !SCAN.test(name) && (initial.has(name) || Buffer.byteLength(source) <= PRECACHE_LIMIT)) files.add(`/${name}`);
      }
      // Vite copies public/ unchanged and outside the bundle, so its contents are fingerprinted here.
      const publicFiles = readdirSync('public', { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => `/${resolve(entry.parentPath, entry.name).slice(resolve('public').length + 1).replaceAll('\\', '/')}`)
        .sort();
      for (const path of publicFiles) {
        const source = readFileSync(`public${path}`);
        // _headers changes what the server sends for the other files, so it counts too, though it is not served.
        fingerprint.update(path).update(source);
        if (!['/_headers', '/.assetsignore'].includes(path) && source.length <= PRECACHE_LIMIT) files.add(path);
      }
      fingerprint.update(worker.code);
      const version = fingerprint.digest('hex').slice(0, 12);
      if (!worker.code.includes('__PRECACHE__') || !worker.code.includes('__VERSION__')) return this.error('sw.js placeholders are missing');
      worker.code = worker.code.replace('__PRECACHE__', JSON.stringify([...files])).replace('__VERSION__', JSON.stringify(version));
    },
  };
}

// Set by the Tauri CLI while it builds the desktop app, and empty for the web.
const desktopVersion = process.env.TAURI_ENV_PLATFORM ? (JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')) as { version: string }).version : '';

export default defineConfig({
  define: { 'import.meta.env.DESKTOP_VERSION': JSON.stringify(desktopVersion) },
  plugins: [react(), tailwindcss(), serviceWorker(), scanFile()],
  resolve: { alias: { 'three/webgpu': resolve('src/regions/network/no-webgpu.ts') } },
  // The sign-in page is a page of its own: the Worker serves it, and the files it names, to someone not signed in.
  build: { rollupOptions: { input: ['index.html', 'signin.html'] } },
});
