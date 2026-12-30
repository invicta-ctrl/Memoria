import { afterEach, expect, test, vi } from 'vitest';
import { createLoop, setAppShown } from '../../src/core/frames';

afterEach(() => {
  setAppShown(true);
  vi.unstubAllGlobals();
});

/** Frames that are asked for wait here until a test draws them, so a second loop would show as a second one waiting. */
function stubBrowser() {
  const waiting = new Map<number, (time: number) => void>();
  let next = 0;
  const page = {
    hidden: false,
    waiting,
    visibility: () => {},
    intersect: (_entries: { isIntersecting: boolean }[]) => {},
    draw() {
      const due = [...waiting.values()];
      waiting.clear();
      for (const frame of due) frame(0);
    },
  };
  vi.stubGlobal('document', {
    get hidden() { return page.hidden; },
    addEventListener(_type: string, listener: () => void) { page.visibility = listener; },
    removeEventListener() {},
  });
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: typeof page.intersect) { page.intersect = callback; }
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal('requestAnimationFrame', (frame: (time: number) => void) => { waiting.set(++next, frame); return next; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => void waiting.delete(id));
  return page;
}

test('no frame waits while the view cannot be seen, and exactly one loop returns', () => {
  const page = stubBrowser();
  let drawn = 0;
  const loop = createLoop({} as Element, () => { drawn += 1; return true; }, () => loop.run());
  loop.run();
  loop.run();
  expect(page.waiting.size).toBe(1);

  const ways = [
    [() => page.intersect([{ isIntersecting: false }]), () => page.intersect([{ isIntersecting: true }])],
    [() => { page.hidden = true; page.visibility(); }, () => { page.hidden = false; page.visibility(); }],
    // A window in the tray may not say that the page is hidden.
    [() => setAppShown(false), () => setAppShown(true)],
  ] as const;
  for (const [hide, show] of ways) {
    hide();
    loop.run();
    expect(page.waiting.size).toBe(0);
    expect(loop.seen()).toBe(false);
    show();
    show();
    expect(page.waiting.size).toBe(1);
    drawn = 0;
    page.draw();
    expect(drawn).toBe(1);
    expect(page.waiting.size).toBe(1);
  }

  loop.halt();
  expect(page.waiting.size).toBe(0);
  loop.dispose();
  loop.run();
  setAppShown(true);
  expect(page.waiting.size).toBe(0);
});

test('a loop that wants no more frames stops', () => {
  const page = stubBrowser();
  const loop = createLoop({} as Element, () => false, () => {});
  loop.run();
  page.draw();
  expect(page.waiting.size).toBe(0);
  loop.dispose();
});
