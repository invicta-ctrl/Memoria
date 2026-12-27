// Whether this device syncs by itself: off until it is turned on here. Small and apart from the connection, because a reset
// and a restore turn it off and are part of the first load.
export const SYNC_KEY = 'memoria:sync';

const listeners = new Set<() => void>();
/** Stands in when the browser refuses its small storage. */
let kept: string | null = null;

export function syncChosen(): boolean {
  try {
    return localStorage.getItem(SYNC_KEY) === 'on';
  } catch {
    return kept === 'on';
  }
}

export function setSync(on: boolean): void {
  kept = on ? 'on' : null;
  try {
    if (on) localStorage.setItem(SYNC_KEY, 'on');
    else localStorage.removeItem(SYNC_KEY);
  } catch {
    // Held until the app closes.
  }
  for (const listener of listeners) listener();
}

/** Called when the choice is made here or in another tab. Returns the unsubscribe function. */
export function onSyncChoice(listener: () => void): () => void {
  listeners.add(listener);
  const other = (event: StorageEvent) => { if (event.key === SYNC_KEY || event.key === null) listener(); };
  globalThis.window?.addEventListener('storage', other);
  return () => {
    listeners.delete(listener);
    globalThis.window?.removeEventListener('storage', other);
  };
}
