// The browser's one library of folders and imports, and when it looks at the folders again. Always loaded lazily.
import { filesDb } from './db';
import { createLibrary } from './library';

export const EVERY_MS = 5 * 60_000;

const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('memoria-files');
export const library = createLibrary(filesDb(), {
  told: () => channel?.postMessage(1),
  alone: async (work) => (navigator.locks ? await navigator.locks.request('memoria:files', work) : await work()),
});
// Another tab switched something off or removed it: this one must know before it sends anything.
channel?.addEventListener('message', () => void library.refresh().catch(() => undefined));

let started = false;

/** When the app opens, comes back to the front, and every few minutes while it is seen. */
export function start(): void {
  if (started || typeof document === 'undefined' || typeof indexedDB === 'undefined') return;
  started = true;
  const look = () => void library.look().catch(() => undefined);
  const seen = () => {
    if (document.visibilityState === 'visible') look();
  };
  document.addEventListener('visibilitychange', seen);
  window.addEventListener('focus', seen);
  window.setInterval(seen, EVERY_MS);
  look();
}
