// Animation loops ask for frames only while someone can see them.
let shown = true;
const loops = new Set<() => void>();

/** For the desktop shell: a window hidden to the tray may not report its page as hidden, so it says so here. */
export function setAppShown(next: boolean): void {
  shown = next;
  for (const change of loops) change();
}

export const isAppShown = (): boolean => shown;

export interface Loop {
  /** Asks for a frame, unless one is waiting or nothing can be seen. */
  run(): void;
  /** Drops the frame that is waiting. */
  halt(): void;
  seen(): boolean;
  dispose(): void;
}

/**
 * One loop for one view. `frame` draws and says whether it wants another. `back` runs when the view comes into sight
 * again, and once when it is first seen.
 */
export function createLoop(host: Element, frame: (time: number) => boolean, back: () => void): Loop {
  let request = 0;
  let onScreen = true;
  let disposed = false;
  const seen = () => !disposed && shown && onScreen && !document.hidden;
  const run = () => {
    // React can still call a view in the commit that disposed it; a new frame then would loop for good.
    if (!seen() || request) return;
    request = requestAnimationFrame(tick);
    // Kept on the host, so that a browser test can count this loop's frames and no one else's.
    const counted = host as Element & { framesAsked?: number };
    counted.framesAsked = (counted.framesAsked ?? 0) + 1;
  };
  const tick = (time: number) => {
    request = 0;
    if (seen() && frame(time)) run();
  };
  const halt = () => {
    cancelAnimationFrame(request);
    request = 0;
  };
  const change = () => (seen() ? back() : halt());
  const watch = new IntersectionObserver((entries) => {
    onScreen = entries.at(-1)!.isIntersecting;
    change();
  });
  watch.observe(host);
  document.addEventListener('visibilitychange', change);
  loops.add(change);
  return {
    run,
    halt,
    seen,
    dispose() {
      disposed = true;
      halt();
      watch.disconnect();
      document.removeEventListener('visibilitychange', change);
      loops.delete(change);
    },
  };
}
