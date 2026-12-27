// Holds the first load small, keeps the 3D libraries out of it, and keeps the WebGPU renderer out of every file. Run after a build: node scripts/check-bundle-budget.mjs [dist]
import { readdirSync, readFileSync } from 'node:fs';
import { join, posix, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

export const MAX_JS_GZIP = 95 * 1024;
export const MAX_CSS_GZIP = 12 * 1024;
/** Text that survives minification in three and react-force-graph-3d. */
const THREE_D = ['THREE.', 'WebGLRenderer', 'forceEngine', 'nodeThreeObject'];

/** The scripts and styles the browser fetches before the first screen: what index.html names, and their static imports. */
export function initialFiles(read) {
  const html = read('index.html');
  const files = new Set([...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]));
  for (const file of files) {
    if (!file.endsWith('.js')) continue;
    for (const [, from] of read(file).matchAll(/(?:^|[;\n}])\s*(?:import|export)\s*(?:[\w*{}\s,$]+?from\s*)?["'](\.[^"']+)["']/g)) files.add(posix.join(posix.dirname(file), from));
  }
  return [...files];
}

/** `all` names every built script, the ones loaded later included. */
export function budget(read, all = []) {
  const found = [];
  const total = { js: 0, css: 0 };
  const files = initialFiles(read);
  for (const file of files) {
    const text = read(file);
    total[file.endsWith('.js') ? 'js' : 'css'] += gzipSync(text).length;
    const marker = file.endsWith('.js') && THREE_D.find((m) => text.includes(m));
    if (marker) found.push(`${file}: a 3D library is in the first load (found "${marker}"). Import it with import() from the screen that draws it.`);
  }
  for (const file of all) if (read(file).includes('GPUShaderStage')) found.push(`${file}: holds the WebGPU renderer, which nothing uses. See src/regions/network/no-webgpu.ts.`);
  if (!files.some((f) => f.endsWith('.js'))) found.push('index.html names no script');
  if (total.js > MAX_JS_GZIP) found.push(`first-load JavaScript is ${total.js} bytes gzipped, over ${MAX_JS_GZIP}`);
  if (total.css > MAX_CSS_GZIP) found.push(`first-load CSS is ${total.css} bytes gzipped, over ${MAX_CSS_GZIP}`);
  return { found, total, files };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dist = resolve(process.argv[2] ?? 'dist');
  const { found, total, files } = budget((file) => readFileSync(join(dist, file), 'utf8'), readdirSync(join(dist, 'assets')).filter((f) => f.endsWith('.js')).map((f) => `assets/${f}`));
  if (found.length) { console.error(found.map((x) => `FAIL ${x}`).join('\n')); process.exitCode = 1; }
  else console.log(`PASS first load: ${files.join(', ')}; JS ${(total.js / 1024).toFixed(1)} kB of ${MAX_JS_GZIP / 1024}, CSS ${(total.css / 1024).toFixed(1)} kB of ${MAX_CSS_GZIP / 1024} (gzip)`);
}
