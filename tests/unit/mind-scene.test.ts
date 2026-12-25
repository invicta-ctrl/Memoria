import { afterEach, expect, test, vi } from 'vitest';
import { createScene } from '../../src/regions/mind/scene';

vi.mock('three', async (original) => ({
  ...(await original<typeof import('three')>()),
  WebGLRenderer: class {
    domElement = { setAttribute() {}, addEventListener() {}, removeEventListener() {}, remove() {} };
    setPixelRatio() {}
    render() {}
    dispose() {}
    forceContextLoss() {}
  },
}));

afterEach(() => vi.unstubAllGlobals());

// React can still call a view in the commit that disposed it, for example on a change of quality.
test('a disposed scene never asks for another frame', () => {
  const frames = vi.fn(() => 1);
  vi.stubGlobal('window', { devicePixelRatio: 1 });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('requestAnimationFrame', frames);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  const view = createScene({ append() {} } as unknown as HTMLElement, 'light', () => {});
  view.dispose();
  view.sway(true);
  view.turn(1);
  expect(frames).not.toHaveBeenCalled();
});
