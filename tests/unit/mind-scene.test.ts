import { afterEach, expect, test, vi } from 'vitest';
import { createScene } from '../../src/regions/mind/scene';

const render = vi.hoisted(() => vi.fn());

vi.mock('three', async (original) => ({
  ...(await original<typeof import('three')>()),
  WebGLRenderer: class {
    domElement = { setAttribute() {}, addEventListener() {}, removeEventListener() {}, remove() {} };
    setPixelRatio() {}
    render = render;
    dispose() {}
    forceContextLoss() {}
  },
}));

afterEach(() => vi.unstubAllGlobals());

/** A browser just big enough for the scene, with the two ways it can go out of sight. */
function stubBrowser() {
  const page = {
    frames: vi.fn(() => 1),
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

const scene = () => createScene({ append() {} } as unknown as HTMLElement, 'light', () => {});

test('nothing is drawn while the field is off screen or the page is hidden', () => {
  const page = stubBrowser();
  const view = scene();
  view.sway(true);
  expect(page.frames).toHaveBeenCalledTimes(1);

  for (const [hide, show] of [
    [() => page.intersect([{ isIntersecting: false }]), () => page.intersect([{ isIntersecting: true }])],
    [() => { page.hidden = true; page.visibility(); }, () => { page.hidden = false; page.visibility(); }],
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
