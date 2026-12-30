import { afterEach, expect, test, vi } from 'vitest';
import { setAppShown } from '../../src/core/frames';
import { encodeId } from '../../src/regions/mind/logic';
import { brainPlaces } from '../../src/regions/mind/brain';
import { createScene } from '../../src/regions/mind/scene';
import type { MindNode } from '../../src/core/types';

// The scene reads its colours from the page's tokens, which there are none of here.
vi.mock('../../src/core/theme', () => ({ tokenRgb: () => ({ r: 0, g: 0, b: 0 }) }));

const render = vi.hoisted(() => vi.fn());
/** What the canvas listens for, to lose and restore the context by hand. */
const heard = vi.hoisted(() => new Map<string, (event: { preventDefault(): void }) => void>());
/** The largest picture the made-up graphics chip takes. */
const limit = vi.hoisted(() => ({ texture: 16_384 }));
/** The readbacks of picks still on their way: a test fills in the pixels and says when each arrives. */
const reads = vi.hoisted(() => [] as { pixels: Uint8Array; arrive(): void; fail(): void }[]);

vi.mock('three', async (original) => ({
  ...(await original<typeof import('three')>()),
  WebGLRenderer: class {
    domElement = {
      setAttribute() {},
      addEventListener: (type: string, listener: (event: { preventDefault(): void }) => void) => void heard.set(type, listener),
      removeEventListener: (type: string) => void heard.delete(type),
      remove() {},
    };
    setPixelRatio() {}
    getPixelRatio() { return 1; }
    capabilities = { maxTextureSize: limit.texture };
    setSize() {}
    setRenderTarget() {}
    readRenderTargetPixelsAsync(_target: unknown, _x: number, _y: number, _width: number, _height: number, pixels: Uint8Array) {
      return new Promise<void>((arrive, fail) => reads.push({ pixels, arrive: () => arrive(), fail: () => fail(new Error('no context')) }));
    }
    render = render;
    dispose() {}
    forceContextLoss() {}
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  setAppShown(true);
  reads.length = 0;
  render.mockReset();
});

/** A browser just big enough for the scene, with the two ways it can go out of sight. */
function stubBrowser() {
  const page = {
    /** The frame last asked for, for a test to draw. */
    due: (_time: number) => {},
    frames: vi.fn((frame: (time: number) => void) => {
      page.due = frame;
      return 1;
    }),
    cancel: vi.fn(),
    hidden: false,
    visibility: () => {},
    intersect: (_entries: { isIntersecting: boolean }[]) => {},
  };
  vi.stubGlobal('window', { devicePixelRatio: 1 });
  vi.stubGlobal('document', {
    get hidden() { return page.hidden; },
    addEventListener(_type: string, listener: () => void) { page.visibility = listener; },
    removeEventListener() {},
  });
  vi.stubGlobal('ResizeObserver', class {
    constructor(private callback: () => void) {}
    observe() { this.callback(); }
    disconnect() {}
  });
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: typeof page.intersect) { page.intersect = callback; }
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal('requestAnimationFrame', page.frames);
  vi.stubGlobal('cancelAnimationFrame', page.cancel);
  return page;
}

const scene = (onLost: (lost: boolean) => void = () => {}, onFull: () => void = () => {}) => createScene({ append() {}, clientWidth: 400, clientHeight: 300 } as unknown as HTMLElement, 'light', onLost, onFull);

const nodes = ['a', 'b', 'c'].map((id): MindNode => ({ id, kind: 'note', label: id, region: 'notes', pillar: 'mind', createdAt: '2026-12-01T00:00:00.000Z' }));
const places = brainPlaces({ nodes, edges: [] }, '2026-12-02');
const frame = (still: boolean, selected: string | null = null) => ({ nodes, edges: [], layout: 'cortex' as const, places, lit: null, selected, still });

test('nothing is drawn while the field is off screen or the page is hidden', () => {
  const page = stubBrowser();
  const view = scene();
  view.sway(true);
  expect(page.frames).toHaveBeenCalledTimes(1);

  for (const [hide, show] of [
    [() => page.intersect([{ isIntersecting: false }]), () => page.intersect([{ isIntersecting: true }])],
    [() => { page.hidden = true; page.visibility(); }, () => { page.hidden = false; page.visibility(); }],
    [() => setAppShown(false), () => setAppShown(true)],
  ] as const) {
    page.frames.mockClear();
    page.cancel.mockClear();
    render.mockClear();
    hide();
    expect(page.cancel).toHaveBeenCalledWith(1);
    view.sway(true);
    view.turn(1);
    expect(page.frames).not.toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
    show();
    expect(render).toHaveBeenCalledTimes(1);
    expect(page.frames).toHaveBeenCalledTimes(1);
  }
  view.dispose();
});

// React can still call a view in the commit that disposed it, for example on a change of quality.
test('a disposed scene never asks for another frame', () => {
  const { frames } = stubBrowser();
  const view = scene();
  view.dispose();
  view.sway(true);
  view.turn(1);
  expect(frames).not.toHaveBeenCalled();
});

test('a lost context stops the loop, and a restored one goes on where it was', () => {
  const { frames, cancel } = stubBrowser();
  const onLost = vi.fn();
  const view = scene(onLost);
  view.set(frame(false));
  view.sway(true);
  view.turn(1);
  const before = view.dots();
  const preventDefault = vi.fn();
  frames.mockClear();
  cancel.mockClear();
  render.mockClear();

  heard.get('webglcontextlost')!({ preventDefault });
  // Without this the browser never restores the context.
  expect(preventDefault).toHaveBeenCalled();
  expect(cancel).toHaveBeenCalledWith(1);
  expect(onLost).toHaveBeenLastCalledWith(true);
  view.sway(true);
  view.set(frame(false));
  expect(frames).not.toHaveBeenCalled();
  expect(render).not.toHaveBeenCalled();

  heard.get('webglcontextrestored')!({ preventDefault });
  expect(onLost).toHaveBeenLastCalledWith(false);
  expect(render).toHaveBeenCalledTimes(1);
  expect(frames).toHaveBeenCalledTimes(1);
  expect(view.dots()).toEqual(before);
  view.dispose();
  expect([...heard.keys()]).toEqual([]);
});

test('a flight puts the node in the middle, and with reduced motion it jumps there', () => {
  const { frames } = stubBrowser();
  const view = scene();
  view.set(frame(false));
  const at = () => view.dots().find((d) => d.id === 'b')!;
  /** How far apart two other dots are on screen: it grows as the camera comes closer. */
  const spread = () => {
    const [a, , c] = view.dots();
    return Math.hypot(a!.x - c!.x, a!.y - c!.y);
  };

  expect(view.fly('nothing')).toBe(false);
  expect(view.fly('b')).toBe(true);
  expect(frames).toHaveBeenCalledTimes(1);

  // The setting can change while the flight is under way: it ends where it was going.
  view.set(frame(true, 'b'));
  expect(at().x).toBeCloseTo(200);
  expect(at().y).toBeCloseTo(150);

  const close = spread();
  view.set(frame(true, null));
  expect(spread()).toBeLessThan(close / 1.2);

  frames.mockClear();
  expect(view.fly('b')).toBe(true);
  expect(frames).not.toHaveBeenCalled();
  expect(at().x).toBeCloseTo(200);
  expect(at().y).toBeCloseTo(150);
  view.dispose();
});

/** Writes the dot numbered `index` into the middle of a pick's patch, then lets it arrive. */
function answer(at: number, index: number | null) {
  const { pixels, arrive } = reads[at]!;
  if (index !== null) pixels.set([...encodeId(index), 255], (pixels.length / 4 - 1) * 2);
  arrive();
}
/** Waits for the answers that have arrived to be passed on. */
const settled = () => new Promise((done) => setTimeout(done, 0));

test('picks that are answered out of order each name their own dot', async () => {
  stubBrowser();
  const view = scene();
  view.set(frame(false));
  const first = view.pick(10, 10);
  const second = view.pick(20, 20);
  answer(1, 2);
  answer(0, 0);
  expect([await first, await second]).toEqual(['a', 'c']);
  view.dispose();
});

test('a pick that nothing can answer is told apart from a press on empty space', async () => {
  stubBrowser();
  const view = scene();
  view.set(frame(false));
  const empty = view.pick(1, 1);
  answer(0, null);
  expect(await empty).toBeNull();

  const failed = view.pick(1, 1);
  reads[1]!.fail();
  expect(await failed).toBeUndefined();

  // Lost on the way, even when the context is back before the answer is.
  const cut = view.pick(1, 1);
  heard.get('webglcontextlost')!({ preventDefault() {} });
  expect(await view.pick(1, 1)).toBeUndefined();
  heard.get('webglcontextrestored')!({ preventDefault() {} });
  answer(2, null);
  expect(await cut).toBeUndefined();

  const gone = view.pick(1, 1);
  view.dispose();
  answer(3, 1);
  expect(await gone).toBeUndefined();
});

test('a pick that fails part way leaves the picture as it was', async () => {
  stubBrowser();
  const view = scene();
  view.set(frame(false));
  render.mockImplementationOnce(() => { throw new Error('drawing failed'); });
  expect(await view.pick(1, 1)).toBeUndefined();
  render.mockClear();
  view.turn(0.1);
  const drawn = render.mock.lastCall![0] as import('three').Scene;
  const seen: boolean[] = [];
  drawn.traverse((object) => {
    const { type, name, material, visible } = object as unknown as { type: string; name: string; visible: boolean; material?: { name: string } };
    // The records are drawn as themselves again, and the outline and lines beside them.
    if (name === 'records') expect(material!.name).toBe('records');
    else if (type === 'Points' || type === 'LineSegments') seen.push(visible);
  });
  expect(seen).toEqual([true, true]);
  view.dispose();
});

test('an older hover answer never replaces a newer one, and none comes once the mouse has left', async () => {
  const page = stubBrowser();
  const view = scene();
  view.set(frame(false));
  const found = vi.fn();
  view.hover({ x: 1, y: 1 }, found);
  page.due(0);
  view.hover({ x: 2, y: 2 }, found);
  page.due(16);
  answer(1, 1);
  await settled();
  answer(0, 0);
  await settled();
  expect(found.mock.calls).toEqual([['b']]);

  view.hover({ x: 3, y: 3 }, found);
  page.due(32);
  view.hover(null);
  answer(2, 2);
  await settled();
  expect(found).toHaveBeenCalledTimes(1);
  view.dispose();
});

test('a sway held by the mouse is let go when the view comes back into sight', () => {
  const page = stubBrowser();
  const view = scene();
  view.set(frame(false));
  view.sway(true);
  // Hidden with the pointer still over the drawing, so no leave is ever said.
  view.hover({ x: 1, y: 1 });
  setAppShown(false);
  page.frames.mockClear();
  setAppShown(true);
  expect(page.frames).toHaveBeenCalled();
  view.dispose();
});

test('turning after a flight eases back to the whole view, and with reduced motion jumps', () => {
  const page = stubBrowser();
  const view = scene();
  const spread = () => {
    const [a, , c] = view.dots();
    return Math.hypot(a!.x - c!.x, a!.y - c!.y);
  };
  view.set(frame(false));
  view.fly('b');
  page.due(performance.now() + 1000);
  const close = spread();

  view.turn(0.001);
  expect(spread()).toBeCloseTo(close, 0);
  page.due(performance.now() + 1000);
  expect(spread()).toBeLessThan(close / 1.2);

  view.set(frame(true));
  view.fly('b');
  const jumped = spread();
  view.turn(0.001);
  expect(spread()).toBeLessThan(jumped / 1.2);
  view.dispose();
});

test('a drag after a flight eases back once, and the turn follows the pointer meanwhile', () => {
  const page = stubBrowser();
  const view = scene();
  const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
  const places = () => view.dots().map((d) => [Math.round(d.x * 10), Math.round(d.y * 10)]);
  view.set(frame(false));
  view.fly('b');
  page.due(2000);

  clock.mockReturnValue(3000);
  view.turn(0.001);
  clock.mockReturnValue(3200);
  page.due(3200);
  const before = places();
  view.turn(0.3);
  // At once, and not after another ease.
  expect(places()).not.toEqual(before);

  // The way back ends when it would have without the second move.
  page.due(3430);
  const arrived = places();
  page.due(9000);
  expect(places()).toEqual(arrived);
  clock.mockRestore();
  view.dispose();
});

/** The record picture's state texels and the uniforms, read from what was last drawn. */
function drawnState() {
  const drawn = render.mock.lastCall![0] as import('three').Scene;
  const records = drawn.getObjectByName('records') as import('three').Points<import('three').BufferGeometry, import('three').ShaderMaterial>;
  const texture = records.material.uniforms.uState!.value as import('three').DataTexture;
  return { geometry: records.geometry, texture, texel: (i: number) => [...(texture.image.data as Uint8Array).slice(i * 4, i * 4 + 3)], breath: records.material.uniforms.uBreath!.value as number };
}

test('a change of state rewrites the data picture and keeps the shapes', () => {
  stubBrowser();
  const view = scene();
  view.set(frame(true));
  const before = drawnState();
  // Area 4 is Mind, standing 0 is settled.
  expect(before.texel(1)).toEqual([4, 0, 0]);
  const version = before.texture.version;
  view.set({ ...frame(true, 'b'), lit: new Set(['a']), places: new Map([...places].map(([id, place]) => [id, { ...place, standing: 'orphan' as const }])) });
  const after = drawnState();
  expect(after.geometry).toBe(before.geometry);
  expect(after.texture).toBe(before.texture);
  expect(after.texture.version).toBeGreaterThan(version);
  expect([after.texel(0), after.texel(1), after.texel(2)]).toEqual([[4, 2, 0], [4, 2, 3], [4, 2, 2]]);
  view.dispose();
});

test('organising records breathe only while the motion plays', () => {
  const page = stubBrowser();
  const view = scene();
  view.set(frame(false));
  view.sway(true);
  page.due(1000);
  page.due(1400);
  expect(drawnState().breath).not.toBe(0);
  view.sway(false);
  view.set(frame(true));
  expect(drawnState().breath).toBe(0);
  view.dispose();
});

/** How many line ends were last drawn. */
function lineEnds() {
  let ends = -1;
  (render.mock.lastCall![0] as import('three').Scene).traverse((object) => {
    const lines = object as import('three').LineSegments;
    if (lines.type === 'LineSegments') ends = lines.geometry.getAttribute('position')?.count ?? 0;
  });
  return ends;
}

test('no line is drawn at rest, and the picked record’s own are', () => {
  stubBrowser();
  const view = scene();
  const edges = [{ id: 'a>b', source: 'a', target: 'b', kind: 'links' as const }, { id: 'b>c', source: 'b', target: 'c', kind: 'links' as const }];
  view.set({ ...frame(true), edges });
  expect(lineEnds()).toBe(0);
  view.set({ ...frame(true, 'a'), edges });
  expect(lineEnds()).toBe(2);
  view.set({ ...frame(true, 'b'), edges });
  expect(lineEnds()).toBe(4);
  view.set({ ...frame(true), edges });
  expect(lineEnds()).toBe(0);
  view.dispose();
});

/** The travelling lights in the last drawing, or null when there are none. */
const lights = () => (render.mock.lastCall![0] as import('three').Scene).getObjectByName('signal') as import('three').Points | null;

test('a signal sends a light along its lines and then stops asking for frames', () => {
  const page = stubBrowser();
  const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
  const view = scene();
  const edges = [{ id: 'a>b', source: 'a', target: 'b', kind: 'links' as const }];
  view.set({ ...frame(false), edges });
  page.frames.mockClear();
  view.set({ ...frame(false), edges, signal: new Set(['b']) });
  expect(page.frames).toHaveBeenCalled();
  page.due(1700);
  const [x, y, z] = lights()!.geometry.getAttribute('position').array;
  // Half way from the record the signal is about, b, towards the one it is tied to.
  const at = (id: string) => places.get(id)!.at;
  [x, y, z].forEach((v, i) => expect(v).toBeCloseTo((at('a')[i]! + at('b')[i]!) / 2, 5));
  // The same signal again, as a render that changes nothing else does, does not start it over.
  view.set({ ...frame(false), edges, signal: new Set(['b']) });
  page.due(2500);
  expect(lights()).toBeUndefined();
  page.frames.mockClear();
  page.due(2600);
  expect(page.frames).not.toHaveBeenCalled();
  clock.mockRestore();
  view.dispose();
});

test('with reduced motion a signal is a still light with nothing travelling', () => {
  const page = stubBrowser();
  const view = scene();
  const edges = [{ id: 'a>b', source: 'a', target: 'b', kind: 'links' as const }];
  view.set({ ...frame(true), edges });
  page.frames.mockClear();
  view.set({ ...frame(true), edges, signal: new Set(['b']) });
  expect(page.frames).not.toHaveBeenCalled();
  expect(lights()).toBeUndefined();
  expect(lineEnds()).toBe(2);
  // Area 4, settled, and marked as passed by a signal.
  expect(drawnState().texel(1)).toEqual([4, 0, 4]);
  view.set({ ...frame(true), edges, signal: null });
  expect(drawnState().texel(1)).toEqual([4, 0, 0]);
  view.dispose();
});

test('more records than the graphics chip can hold the state of are reported, not drawn as settled', () => {
  stubBrowser();
  limit.texture = 2;
  const full = vi.fn();
  const view = scene(undefined, full);
  const many = Array.from({ length: 513 }, (_, i): MindNode => ({ ...nodes[0]!, id: `n${i}` }));
  const shown = { ...frame(true), nodes: many, places: brainPlaces({ nodes: many, edges: [] }, '2026-12-02') };
  // Two rows of 256 fit; the 513th record needs a third.
  view.set({ ...shown, nodes: many.slice(0, 512) });
  expect(full).not.toHaveBeenCalled();
  render.mockClear();
  view.set(shown);
  expect(full).toHaveBeenCalledTimes(1);
  expect(render).not.toHaveBeenCalled();
  limit.texture = 16_384;
  view.dispose();
});
