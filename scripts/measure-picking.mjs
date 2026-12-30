// What Mind's 3D brain costs, with made-up points, in Chromium: one pick, one frame and the first drawing. Not part
// of any test run: the numbers belong to the computer they were taken on. A minute or two. Run: node scripts/measure-picking.mjs
// The browser is asked for the real graphics chip; the line printed first says what drew.
import { chromium } from '@playwright/test';
import { resolve } from 'node:path';
import { build } from 'vite';

const root = resolve(import.meta.dirname, '..').replaceAll('\\', '/');
const entry = `import '${root}/src/styles/theme.css';
import { createScene } from '${root}/src/regions/mind/scene.ts';
import { nearest } from '${root}/src/regions/mind/logic.ts';
import { brainPlaces } from '${root}/src/regions/mind/brain.ts';
window.measured = { createScene, nearest, brainPlaces };`;
const built = await build({
  configFile: false,
  logLevel: 'error',
  publicDir: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [{ name: 'entry', resolveId: (id) => (id === 'measure-entry' ? '\0measure-entry' : null), load: (id) => (id === '\0measure-entry' ? entry : null) }],
  build: { write: false, cssMinify: false, rollupOptions: { input: 'measure-entry', output: { format: 'iife' } } },
});
const output = [built].flat().flatMap((part) => part.output);

const launch = () => chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const open = async (browser) => {
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  page.on('pageerror', (error) => { throw error; });
  await page.setContent('<!doctype html><div id="host" style="width:800px;height:600px;position:relative"></div>');
  for (const file of output) if (file.fileName.endsWith('.css')) await page.addStyleTag({ content: String(file.source) });
  await page.addScriptTag({ content: output.find((file) => file.type === 'chunk').code });
  return page;
};
const browser = await launch();
const page = await open(browser);
console.log('Chromium', browser.version(), 'drawn by', await page.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl2');
  return String(gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL));
}));

for (const count of [30_000, 70_000]) {
  const result = await page.evaluate(async (count) => {
    const { createScene, nearest, brainPlaces } = window.measured;
    const view = createScene(document.getElementById('host'), 'full', () => {});
    const pillars = ['mind', 'body', 'people', 'none'];
    const nodes = Array.from({ length: count }, (_, i) => ({ id: `n:${i}`, kind: 'note', label: `n${i}`, region: 'notes', pillar: pillars[i % 4], createdAt: '2026-01-01T00:00:00.000Z' }));
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    await frame();
    view.set({ nodes, edges: [], layout: 'cortex', places: brainPlaces({ nodes, edges: [] }, '2026-01-02'), lit: null, selected: null, still: true });
    await frame();
    await frame();
    await view.pick(400, 300);
    const median = (list) => Number(list.sort((a, b) => a - b)[Math.floor(list.length / 2)].toFixed(1));
    const processor = [];
    const inAll = [];
    const everyDot = [];
    for (let k = 0; k < 15; k += 1) {
      const x = 200 + ((k * 137) % 401);
      const y = 150 + ((k * 89) % 307);
      let started = performance.now();
      const answer = view.pick(x, y);
      processor.push(performance.now() - started);
      await answer;
      inAll.push(performance.now() - started);
      // For comparison: testing every dot on the processor, as a press did before.
      started = performance.now();
      nearest(view.dots(), x, y);
      everyDot.push(performance.now() - started);
      await frame();
    }
    view.dispose();
    return { processorMs: median(processor), inAllMs: median(inAll), testingEveryDotMs: median(everyDot) };
  }, count);
  console.log(`${count} points, medians of 15:`, JSON.stringify(result));
}
await browser.close();

// The baseline for the brain's look: the first drawing, in a browser started for it, then frames while the field
// sways. Each dot has one line to an earlier one. A frame is timed to where the graphics chip has finished it.
for (const tier of ['full', 'light']) {
  for (const count of [500, 5000, 30_000]) {
    const runs = [];
    for (let run = 0; run < 3; run += 1) {
      const fresh = await launch();
      const page = await open(fresh);
      runs.push(await page.evaluate(async ({ count, tier }) => {
        const { createScene, brainPlaces } = window.measured;
        const host = document.getElementById('host');
        const frame = () => new Promise((done) => requestAnimationFrame(done));
        const pillars = ['mind', 'body', 'people', 'none'];
        const nodes = Array.from({ length: count }, (_, i) => ({ id: `n:${i}`, kind: 'note', label: `n${i}`, region: 'notes', pillar: pillars[i % 4], createdAt: '2026-01-01T00:00:00.000Z' }));
        const edges = nodes.slice(1).map((node, i) => ({ id: `e:${i}`, source: node.id, target: `n:${(i * 7919) % (i + 1)}`, kind: 'links' }));
        // Where the records go is worked out by the screen, so it is part of the first drawing.
        let started = performance.now();
        const places = brainPlaces({ nodes, edges }, '2026-01-02');
        const placing = performance.now() - started;
        const shown = { nodes, edges, layout: 'cortex', places, lit: null, selected: null, still: true };
        started = performance.now();
        const view = createScene(host, tier, () => {});
        const made = performance.now() - started;
        const gl = host.querySelector('canvas').getContext('webgl2');
        const pixel = new Uint8Array(4);
        const finished = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        await frame();
        await frame();
        started = performance.now();
        view.set(shown);
        finished();
        const first = placing + made + performance.now() - started;
        const median = (list) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];
        const drawn = [];
        const updated = [];
        for (let k = 0; k < 30; k += 1) {
          await frame();
          started = performance.now();
          view.turn(0.01);
          finished();
          drawn.push(performance.now() - started);
        }
        for (let k = 0; k < 7; k += 1) {
          await frame();
          started = performance.now();
          view.set(shown);
          finished();
          updated.push(performance.now() - started);
        }
        view.sway(true);
        const times = [];
        for (let k = 0; k < 121; k += 1) times.push(await frame());
        view.dispose();
        const between = times.slice(1).map((time, i) => time - times[i]).sort((a, b) => a - b);
        return { first, placing, drawn: median(drawn), updated: median(updated), between: median([...between]), slow: between[Math.floor(between.length * 0.95)] };
      }, { count, tier }));
      await fresh.close();
    }
    const middle = (key) => runs.map((run) => run[key]).sort((a, b) => a - b)[1].toFixed(1);
    console.log(`${tier}, ${count} dots: first drawing ${middle('first')} ms (of it placing ${middle('placing')}), a frame ${middle('drawn')} ms, the same data set again ${middle('updated')} ms, swaying ${middle('between')} ms between frames (95th of 100: ${middle('slow')})`);
  }
}
