// The 3D scene by itself, with records put exactly where a test wants them: what a press finds where shapes overlap,
// and that drawing again and again leaves nothing behind on the graphics chip.
import { build } from 'vite';
import { expect, test } from './support';

let script = '';
let style = '';

test.beforeAll(async () => {
  const root = process.cwd().replaceAll('\\', '/');
  const entry = `import '${root}/src/styles/theme.css';
import { createScene } from '${root}/src/regions/mind/scene.ts';
window.createScene = createScene;`;
  const built = await build({
    configFile: false,
    logLevel: 'error',
    publicDir: false,
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [{ name: 'entry', resolveId: (id) => (id === 'scene-entry' ? '\0scene-entry' : null), load: (id) => (id === '\0scene-entry' ? entry : null) }],
    build: { write: false, cssMinify: false, rollupOptions: { input: 'scene-entry', output: { format: 'iife' } } },
  });
  const output = [built].flat().flatMap((part) => ('output' in part ? part.output : []));
  script = output.flatMap((file) => (file.type === 'chunk' ? [file.code] : []))[0]!;
  style = output.flatMap((file) => (file.type === 'asset' && file.fileName.endsWith('.css') ? [String(file.source)] : [])).join('\n');
});

/** A record for the scene: where it sits and how it stands. */
type Put = [id: string, standing: 'settled' | 'organising' | 'orphan' | 'ai', x: number, y: number, z: number];

interface Scene {
  set(frame: unknown): void;
  turn(radians: number): void;
  pick(x: number, y: number): Promise<string | null | undefined>;
  dots(): { id: string; x: number; y: number }[];
}
interface Window_ {
  createScene: (host: HTMLElement, tier: 'full', onLost: () => void) => Scene;
  scene: Scene;
  put: (records: Put[], more?: Record<string, unknown>) => void;
  buffers: { live: number };
}

test.beforeEach(async ({ page }, info) => {
  // The scene's own size is set here, whatever the screen's.
  test.skip(info.project.name !== 'desktop', 'once is enough');
  // Every buffer made and not yet freed on the graphics chip.
  await page.addInitScript(() => {
    const held = ((window as unknown as Window_).buffers = { live: 0 });
    const gl = WebGL2RenderingContext.prototype;
    const { createBuffer, deleteBuffer } = gl;
    gl.createBuffer = function () {
      held.live += 1;
      return createBuffer.call(this);
    };
    gl.deleteBuffer = function (buffer) {
      if (buffer) held.live -= 1;
      return deleteBuffer.call(this, buffer);
    };
  });
  await page.goto('about:blank');
  await page.setContent('<!doctype html><html data-theme="dark"><body style="margin:0"><div id="host" style="width:1200px;height:800px;position:relative"></div></body></html>');
  if (style) await page.addStyleTag({ content: style });
  await page.addScriptTag({ content: script });
  await page.evaluate(() => {
    const world = window as unknown as Window_;
    world.scene = world.createScene(document.getElementById('host')!, 'full', () => {});
    world.put = (records, more = {}) => {
      const nodes = records.map(([id]) => ({ id, kind: 'note', label: id, region: 'notes', pillar: 'mind', createdAt: '2026-01-01T00:00:00.000Z' }));
      const places = new Map(records.map(([id, standing, x, y, z]) => [id, { standing, at: [x, y, z] }]));
      world.scene.set({ nodes, edges: [], layout: 'cortex', places, lit: null, selected: null, still: true, ...more });
    };
  });
});

/** Where a record is on screen, and what a press finds a little off it. */
const press = (page: import('@playwright/test').Page, id: string, dx = 0, dy = 0) => page.evaluate(async ([of, right, down]) => {
  const { scene } = window as unknown as Window_;
  const dot = scene.dots().find((d) => d.id === of)!;
  return scene.pick(dot.x + right, dot.y + down);
}, [id, dx, dy] as const);

const put = async (page: import('@playwright/test').Page, records: Put[]) => {
  await page.evaluate((added) => (window as unknown as Window_).put(added), records);
  await page.waitForTimeout(150);
};

test('a press finds the shape that is seen there', async ({ page }) => {
  // Dead ahead the dots are about 20 px across: the front one a little more and the one behind a little less.
  // A ring in front of a ball: the ball shows through the ring, and the ring itself is still the ring.
  await put(page, [['ring', 'orphan', 0, 0, 0.4], ['ball', 'settled', 0, 0, -0.4]]);
  expect(await press(page, 'ring')).toBe('ball');
  expect(await press(page, 'ring', 8, 0)).toBe('ring');

  // A diamond in front of a ball: the corners of its square are empty, and the ball is seen there.
  await put(page, [['diamond', 'ai', 0, 0, 0.4], ['ball', 'settled', 0, 0, -0.4]]);
  expect(await press(page, 'diamond')).toBe('diamond');
  expect(await press(page, 'diamond', 6, 6)).toBe('ball');

  // A ball in a ring: the gap between them shows what is behind.
  await put(page, [['ringed', 'organising', 0, 0, 0.4], ['ball', 'settled', 0, 0, -0.4]]);
  expect(await press(page, 'ringed')).toBe('ringed');
  expect(await press(page, 'ringed', 8, 0)).toBe('ball');
});

test('a press near a lone record finds it, its empty middle too, as forgiving as before', async ({ page }) => {
  for (const standing of ['orphan', 'settled', 'organising', 'ai'] as const) {
    await put(page, [['one', standing, 0.4, 0.2, 0]]);
    // The middle, an empty one too, and as far off as a press found a dot before.
    for (const [dx, dy] of [[0, 0], [27, 0], [0, -27], [19, 19]]) expect(await press(page, 'one', dx, dy), `${standing} at ${dx}, ${dy}`).toBe('one');
    expect(await press(page, 'one', 50, 0), standing).toBeNull();
  }
});

test('drawing again and again keeps the same number of buffers on the graphics chip', async ({ page }) => {
  await put(page, [['a', 'settled', -0.5, 0, 0], ['b', 'settled', 0.5, 0, 0], ['c', 'settled', 0, 0.5, 0]]);
  const live = () => page.evaluate(() => (window as unknown as Window_).buffers.live);
  const redraw = (times: number) => page.evaluate(async (count) => {
    const world = window as unknown as Window_;
    const records: Put[] = [['a', 'settled', -0.5, 0, 0], ['b', 'settled', 0.5, 0, 0], ['c', 'settled', 0, 0.5, 0]];
    const edges = [{ id: 'a>b', source: 'a', target: 'b', kind: 'links' }, { id: 'b>c', source: 'b', target: 'c', kind: 'links' }];
    for (let i = 0; i < count; i += 1) {
      // Picked, picked another, a signal and none: the lines and the lights change size and content.
      world.put(records, { edges, still: false, selected: ['a', 'b', null][i % 3], signal: i % 2 ? new Set(['c']) : null });
      await new Promise((done) => requestAnimationFrame(done));
      await new Promise((done) => requestAnimationFrame(done));
    }
  }, times);
  await redraw(12);
  const before = await live();
  await redraw(60);
  expect(await live()).toBe(before);
});
