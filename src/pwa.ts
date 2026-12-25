import { useSyncExternalStore } from 'react';

let waiting: ServiceWorker | null = null;
let reloading = false;
const listeners = new Set<() => void>();

const found = (worker: ServiceWorker) => {
  waiting = worker;
  for (const listener of listeners) listener();
};

export function startPwa(): void {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) window.location.reload();
  });
  const register = async () => {
    const registration = await navigator.serviceWorker.register('/sw.js');
    // Only an update waits: the first install has no controller and nothing to replace.
    const watch = (worker: ServiceWorker | null) => {
      if (!worker) return;
      const settle = () => { if (worker.state === 'installed' && navigator.serviceWorker.controller) found(worker); };
      worker.addEventListener('statechange', settle);
      settle();
    };
    watch(registration.waiting ?? registration.installing);
    registration.addEventListener('updatefound', () => watch(registration.installing));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') registration.update().catch(() => undefined);
    });
  };
  const run = () => register().catch((error: unknown) => console.warn('Offline support is unavailable.', error));
  if (document.readyState === 'complete') void run();
  else window.addEventListener('load', () => void run(), { once: true });
}

/** Switches to the waiting version and reloads. Saved data is in storage, not in the caches. */
export function applyUpdate(): void {
  // Another tab may have switched already; then only this page is behind.
  if (waiting?.state !== 'installed') return window.location.reload();
  reloading = true;
  waiting.postMessage({ type: 'SKIP_WAITING' });
}

export const useUpdateReady = (): boolean =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => waiting !== null,
  );
