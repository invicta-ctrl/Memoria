// Every note on the PC by its name, and every link between them, kept on this device so that the whole map of Mind opens
// with the PC off. Read from the PC itself while it is on, and only passed on by the server: no text is in it
// (docs/sync/hub.md, section 8).
import { useEffect, useState, useSyncExternalStore } from 'react';
import { MOST_WHOLE, readPage, type WholeNote } from './pc-map';
import { question } from './pc-store';
import { syncChosen } from './sync-choice';

const NAME = 'memoria-whole';
/** Read again after this long, while the PC is on and Mind is open. */
const FRESH = 15 * 60_000;
/** After a read that failed: a PC app from before this does not know the question. */
const AGAIN = 2 * 60_000;

export interface Whole { at: number; notes: WholeNote[]; links: [string, string][] }

/** undefined until this device was looked at; null where nothing is kept. */
let held: Whole | null | undefined;
let busy: Promise<void> | null = null;
let failed = 0;
const listeners = new Set<() => void>();
const show = (whole: Whole | null) => {
  held = whole;
  for (const listener of listeners) listener();
};

function store<T>(mode: IDBTransactionMode, work: (kept: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(NAME, 1);
    open.onupgradeneeded = () => void open.result.createObjectStore('whole');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      // Starting over deletes it, and must not wait for this.
      db.onversionchange = () => db.close();
      const transaction = db.transaction('whole', mode);
      const request = work(transaction.objectStore('whole'));
      transaction.oncomplete = () => { db.close(); resolve(request.result); };
      transaction.onabort = () => { db.close(); reject(transaction.error ?? new Error('The map was not kept.')); };
    };
  });
}

async function walk<T>(page: (from: string) => Promise<{ rows: T[]; next: string | null }>): Promise<T[]> {
  const all: T[] = [];
  const seen = new Set<string>();
  for (let from: string | null = ''; from !== null;) {
    const { rows, next }: { rows: T[]; next: string | null } = await page(from);
    for (const row of rows) all.push(row);
    // A place seen before would go round for ever.
    if (all.length > MOST_WHOLE || (next !== null && seen.has(next))) throw new Error('The map did not end.');
    if (next !== null) seen.add(next);
    from = next;
  }
  return all;
}
const asked = async (part: 'notes' | 'links', from: string) => question({ do: 'map', part, from });

async function load(on: boolean, now = Date.now()): Promise<void> {
  if (held === undefined) show((await store('readonly', (kept) => kept.get('whole') as IDBRequest<Whole | undefined>).catch(() => undefined)) ?? null);
  if (!on || !syncChosen() || now - (held?.at ?? 0) < FRESH || now - failed < AGAIN) return;
  try {
    // One after the other: the PC answers one at a time anyway, and the links are of no use without the notes.
    const notes = await walk(async (from) => readPage('notes', await asked('notes', from)) ?? Promise.reject(new Error('No page.')));
    const links = await walk(async (from) => readPage('links', await asked('links', from)) ?? Promise.reject(new Error('No page.')));
    // Sync may have been turned off, by an erase too, while this was on its way.
    if (!syncChosen()) return;
    const next = { at: now, notes, links };
    // Shown also where there is no room to keep it.
    await store('readwrite', (kept) => kept.put(next, 'whole')).catch(() => undefined);
    show(next);
  } catch {
    failed = now;
  }
}

/** The whole map as this device has it, read again from the PC while that is on. `reading` while it comes for the first time. */
export function useWhole(on: boolean | null): { whole: Whole | null | undefined; reading: boolean } {
  const [reading, setReading] = useState(false);
  useEffect(() => {
    let open = true;
    const look = () => {
      if (document.hidden) return;
      setReading(true);
      busy ??= load(on === true).finally(() => { busy = null; });
      void busy.then(() => { if (open) setReading(false); });
    };
    look();
    const every = setInterval(look, 60_000);
    return () => {
      open = false;
      clearInterval(every);
    };
  }, [on]);
  const whole = useSyncExternalStore((listener) => { listeners.add(listener); return () => void listeners.delete(listener); }, () => held);
  return { whole, reading: reading && on === true && !whole };
}
