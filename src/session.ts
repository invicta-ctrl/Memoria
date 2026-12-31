// Whether the person is still signed in at whatever guards Memoria's address. The saved page opens without
// asking the server, so an ended sign-in would otherwise go unnoticed and updates would quietly stop.
import { useSyncExternalStore } from 'react';
import { sessionState, SIGN_IN_PATH, type SessionState } from './core/session';
import { goToSignIn } from './core/signed-out';

/** Never answered by the service worker, so the answer always comes from the server. */
const CHECK = '/api/session';

let state: SessionState = 'unknown';
const listeners = new Set<() => void>();

/** Whether the server has no account at all. An ended sign-in alone only shows a link, because it takes nothing away. */
const isErased = () => import('./core/account').then(({ getAccount }) => getAccount()).then((answer) => answer.ok && !answer.value.setUp, () => false);

async function check(): Promise<void> {
  // Offline says nothing about the sign-in, and neither does a request that fails.
  if (!navigator.onLine) return;
  const next = await fetch(CHECK, { method: 'HEAD', redirect: 'manual', cache: 'no-store' }).then(sessionState, () => 'unknown' as const);
  // An app left open while its Memoria was erased goes to the welcome page: nothing else here can go on. Not from
  // under someone who is writing or recording: then the link below stays the way there.
  if (next === 'out' && !document.querySelector('[role="dialog"]') && (await isErased())) return goToSignIn();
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
  // The Windows app says itself when its window comes back from the tray.
  window.addEventListener('memoria:shown', (event) => {
    if ((event as CustomEvent<boolean>).detail) void check();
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
