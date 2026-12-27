import { afterEach, expect, test, vi } from 'vitest';
import { clampCamera, createGraph, placeLabels, short, toScreen, zoomAt, type GraphFrame } from '../../src/regions/mind/graph-view';

const layout = vi.hoisted(() => ({ steps: 2, large: false, settled: 0 }));

// A still layout that reports moving for a set number of ticks, so the frame counting does not depend on the forces.
vi.mock('../../src/regions/mind/graph-layout', async (original) => ({
  ...(await original<typeof import('../../src/regions/mind/graph-layout')>()),
  createSim: (nodes: { id: string }[]) => {
    let left = layout.steps;
    return {
      points: new Map(nodes.map((n, i) => [n.id, { x: i * 100, y: 0 }])),
      large: layout.large,
      arranging: () => layout.large && left > 0,
      tick: () => --left > 0,
      settle: () => void ((left = 0), (layout.settled += 1)),
      pin: () => void (left = layout.steps),
    };
  },
}));

afterEach(() => vi.unstubAllGlobals());

/** A browser just big enough for the graph, with frames run by hand. */
function stubBrowser() {
  const listeners = new Map<string, (event: unknown) => void>();
  const page = {
    queue: [] as (() => void)[],
    frames: vi.fn((callback: () => void) => page.queue.push(callback)),
    cancel: vi.fn(),
    hidden: false,
    visibility: () => {},
    intersect: (_entries: { isIntersecting: boolean }[]) => {},
    listeners,
    flush() {
      while (page.queue.length) page.queue.shift()!();
    },
    fire(type: string, event: object) {
      listeners.get(type)!({ type, button: 0, pointerId: 1, pointerType: 'mouse', preventDefault() {}, ...event });
    },
  };
  const canvas = {
    style: {} as Record<string, string>,
    width: 0,
    height: 0,
    setAttribute() {},
    setPointerCapture() {},
    remove() {},
    getContext: () => null,
    addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener),
    removeEventListener: (type: string) => listeners.delete(type),
  };
  vi.stubGlobal('window', { devicePixelRatio: 1 });
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }));
  vi.stubGlobal('document', {
    documentElement: {},
    createElement: () => canvas,
    get hidden() { return page.hidden; },
    addEventListener(_type: string, listener: () => void) { page.visibility = listener; },
    removeEventListener() {},
  });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: typeof page.intersect) { page.intersect = callback; }
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal('requestAnimationFrame', page.frames);
  vi.stubGlobal('cancelAnimationFrame', page.cancel);
  return page;
}

const node = (id: string) => ({ id, kind: 'note', label: id, region: 'mind', pillar: 'mind', createdAt: '2026-01-01T00:00:00Z' }) as const;
const frame: GraphFrame = { nodes: [node('a'), node('b')], edges: [], lit: null, selected: null, still: false, onePan: false };
const host = { clientWidth: 400, clientHeight: 300, append() {}, getBoundingClientRect: () => ({ left: 0, top: 0 }) } as unknown as HTMLElement;

test('frames are asked for only while something moves and can be seen', () => {
  const page = stubBrowser();
  const view = createGraph(host, () => {});
  view.set(frame);
  page.flush();
  expect(page.frames).toHaveBeenCalledTimes(2); // the two steps of the layout, then nothing

  for (const [hide, show] of [
    [() => page.intersect([{ isIntersecting: false }]), () => page.intersect([{ isIntersecting: true }])],
    [() => { page.hidden = true; page.visibility(); }, () => { page.hidden = false; page.visibility(); }],
  ] as const) {
    hide();
    page.frames.mockClear();
    view.set(frame);
    view.zoom(2);
    expect(page.frames).not.toHaveBeenCalled();
    show();
    expect(page.frames).toHaveBeenCalledTimes(1);
    page.queue.length = 0;
    view.set({ ...frame, still: true }); // the frame above was never run, so end its camera move
  }

  view.dispose();
  expect(page.listeners.size).toBe(0);
  page.frames.mockClear();
  view.set(frame);
  view.zoom(2);
  view.fit();
  expect(page.frames).not.toHaveBeenCalled();
});

test('a large graph is never settled in one go, and shows nothing until its places are worked out', () => {
  const page = stubBrowser();
  const busy = vi.fn();
  Object.assign(layout, { large: true, steps: 3, settled: 0 });
  const view = createGraph(host, () => {}, undefined, busy);
  view.set({ ...frame, still: true });
  expect(busy.mock.calls).toEqual([[true]]);
  expect(view.dots()).toEqual([]);
  page.flush();
  expect(page.frames).toHaveBeenCalledTimes(3);
  expect(busy.mock.calls).toEqual([[true], [false]]);
  expect(view.dots()).toHaveLength(2);
  expect(layout.settled).toBe(0);
  view.dispose();
  Object.assign(layout, { large: false, steps: 2 });
});

test('a press selects, and one that travels or is one finger in the page does not move the map', () => {
  const page = stubBrowser();
  const onSelect = vi.fn();
  const view = createGraph(host, onSelect);
  view.set({ ...frame, still: true });
  const [a] = view.dots();

  page.fire('pointerdown', { clientX: a!.x + 9, clientY: a!.y });
  page.fire('pointerup', { clientX: a!.x + 9, clientY: a!.y });
  expect(onSelect).toHaveBeenLastCalledWith('a');

  onSelect.mockClear();
  const touch = { pointerType: 'touch', clientY: 20 };
  page.fire('pointerdown', { ...touch, clientX: 20 });
  page.fire('pointermove', { ...touch, clientX: 60 });
  page.fire('pointerup', { ...touch, clientX: 60 });
  expect(onSelect).not.toHaveBeenCalled();
  expect(view.dots()[0]).toEqual(a);

  page.fire('pointerdown', { clientX: 20, clientY: 20 });
  page.fire('pointermove', { clientX: 60, clientY: 20 });
  page.fire('pointerup', { clientX: 60, clientY: 20 });
  expect(view.dots()[0]!.x).toBeCloseTo(a!.x + 40);
  view.dispose();
});

test('zoom keeps the point under the pointer, within its limits', () => {
  const size = { width: 400, height: 300 };
  const camera = { x: 10, y: -20, k: 1 };
  const point = { x: 60, y: 30 };
  const under = toScreen(camera, size, point);
  const zoomed = zoomAt(camera, size, under, 2.5, 0.5, 4);
  expect(zoomed.k).toBe(2.5);
  expect(toScreen(zoomed, size, point).x).toBeCloseTo(under.x);
  expect(toScreen(zoomed, size, point).y).toBeCloseTo(under.y);
  expect(zoomAt(camera, size, under, 100, 0.5, 4).k).toBe(4);
});

test('the graph cannot be pushed off the view', () => {
  const size = { width: 400, height: 300 };
  const lost = clampCamera({ x: 5000, y: -5000, k: 2 }, size, [{ x: 0, y: 0 }]);
  const seen = toScreen(lost, size, { x: 0, y: 0 });
  expect(seen.x).toBeGreaterThanOrEqual(0);
  expect(seen.x).toBeLessThanOrEqual(400);
  expect(seen.y).toBeGreaterThanOrEqual(0);
  expect(seen.y).toBeLessThanOrEqual(300);
});

test('a label goes below its dot, else above it, and is left out when both are covered', () => {
  const box = { y: 10, above: -20, width: 50, height: 15 };
  const labels = [
    { id: 'few', rank: 1, x: 20, ...box },
    { id: 'many', rank: 5, x: 0, ...box },
    { id: 'none', rank: 0, x: 30, ...box },
    { id: 'apart', rank: 0, x: 200, ...box },
    { id: 'crowded', rank: 9, x: 400, ...box },
  ];
  const dots = [{ id: 'other', x: 425, y: 15, r: 6 }, { id: 'apart', x: 225, y: 9, r: 6 }];
  expect(Object.fromEntries(placeLabels(labels, dots))).toEqual({ many: 10, few: -20, apart: 10, crowded: -20 });
});

test('a long label is cut at the end of a word', () => {
  expect(short('Leg day')).toBe('Leg day');
  expect(short('Ask the lab, before the next pour')).toBe('Ask the lab, before…');
  expect(short('Ask the laboratory, before')).toBe('Ask the laboratory…');
  expect(short('Anunaunangsilanganangbayan')).toBe('Anunaunangsilanganan…');
});
