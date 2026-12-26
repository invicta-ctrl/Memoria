// Whether the person is still signed in at whatever guards Memoria's address. The saved page opens without
// asking the server, so an ended sign-in would otherwise go unnoticed and updates would quietly stop.
import { useSyncExternalStore } from 'react';
import { sessionState, SIGN_IN_PATH, type SessionState } from './core/sw-routes';

/** Never answered by the service worker, so the answer always comes from the server. */
const CHECK = '/api/session';

let state: SessionState = 'unknown';
const listeners = new Set<() => void>();

async function check(): Promise<void> {
  // Offline says nothing about the sign-in, and neither does a request that fails.
  if (!navigator.onLine) return;
  const next = await fetch(CHECK, { method: 'HEAD', redirect: 'manual', cache: 'no-store' }).then(sessionState, () => 'unknown' as const);
  if (next === 'unknown' || next === state) return;
  state = next;
  for (const listener of listeners) listener();
}

/** Looks on opening, on coming back to the app and on reconnecting. Nothing waits for it. */
export function startSession(): void {
  // Signing in comes back to this address, which has done its job by now.
  if (window.location.pathname === SIGN_IN_PATH) window.history.replaceState(null, '', `/${window.location.hash}`);
  if (!import.meta.env.PROD) return;
  void check();
  window.addEventListener('online', () => void check());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void check();
  });
}

export const useSignedOut = (): boolean =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state === 'out',
  );
