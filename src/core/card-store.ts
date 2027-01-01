// The light cards of what stays on the PC, as this device keeps them: read-only, in a database of their own, fetched
// when a screen first needs them. They are not in the app's saved data, nor in a copy of it (docs/sync/hub.md, section 6).
import { useEffect, useSyncExternalStore } from 'react';
import { readCard, type Card, type CardsAnswer } from './cards';
import { syncChosen } from './sync-choice';

const NAME = 'memoria-cards';
/** Asked for again at most this often, however many screens want them. */
const REST = 60_000;
const START = { epoch: '', cursor: 0 };

/** Newest first. null until they are read. */
let held: Card[] | null = null;
let reading: Promise<void> | null = null;
let asked = 0;
const listeners = new Set<() => void>();
const NONE: Card[] = [];

function step<T>(mode: IDBTransactionMode, work: (cards: IDBObjectStore, meta: IDBObjectStore) => () => T): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(NAME, 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore('cards', { keyPath: 'id' });
      open.result.createObjectStore('meta');
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      // Starting over deletes it, and must not wait for this.
      db.onversionchange = () => db.close();
      try {
        const transaction = db.transaction(['cards', 'meta'], mode);
        const result = work(transaction.objectStore('cards'), transaction.objectStore('meta'));
        transaction.oncomplete = () => { db.close(); resolve(result()); };
        transaction.onabort = () => { db.close(); reject(transaction.error ?? new Error('The cards were not kept.')); };
      } catch (error) {
        db.close();
        reject(error);
      }
    };
  });
}

async function show(): Promise<void> {
  const all = await step('readonly', (cards) => {
    const request = cards.getAll();
    return () => request.result as Card[];
  }).catch(() => held ?? []);
  held = all.sort((a, b) => (a.date === b.date ? (a.id < b.id ? -1 : 1) : a.date < b.date ? 1 : -1));
  for (const listener of listeners) listener();
}

/** Takes what changed, page by page. Each page is saved with its place, so a stop on the way loses nothing. */
async function fetchAll(): Promise<void> {
  let at = await step('readonly', (_, meta) => {
    const request = meta.get('at');
    return () => (request.result as typeof START | undefined) ?? START;
  });
  for (let more = true; more;) {
    const response = await fetch(`/api/cards?since=${at.cursor}&epoch=${encodeURIComponent(at.epoch)}`, { cache: 'no-store', redirect: 'manual' });
    if (!response.ok) break;
    const answer = (await response.json()) as CardsAnswer;
    if (!syncChosen() || typeof answer.epoch !== 'string' || !Array.isArray(answer.cards)) break;
    const fresh = answer.epoch !== at.epoch;
    const next = { epoch: answer.epoch, cursor: answer.cursor };
    await step('readwrite', (cards, meta) => {
      // Another copy's cards are not this one's.
      if (fresh) cards.clear();
      for (const one of answer.cards) {
        const card = readCard(one);
        if (card) cards.put(card);
        else cards.delete(one.id);
      }
      meta.put(next, 'at');
      return () => undefined;
    });
    more = answer.more && next.cursor > (fresh ? 0 : at.cursor);
    at = next;
  }
  // Also when nothing came: another tab may have taken it, and moved the place they share.
  await show();
}

/** Reads what is here and, where this device syncs, asks for the rest. */
export async function loadCards(now = Date.now()): Promise<void> {
  if (reading) return reading;
  reading = (async () => {
    if (!held) await show();
    if (!syncChosen() || !navigator.onLine || now - asked < REST) return;
    asked = now;
    // One tab at a time, where the browser can say so.
    if (!navigator.locks) return fetchAll();
    await navigator.locks.request(NAME, { ifAvailable: true }, async (lock) => { if (lock) await fetchAll(); });
  })().catch(() => undefined).finally(() => { reading = null; });
  return reading;
}

export const heldCards = (): Card[] => held ?? NONE;
export function onCards(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Every card on this device, newest first. Empty until they are read, and where there are none. */
export function useCards(): Card[] {
  useEffect(() => {
    void loadCards();
    // A screen left open shows what the PC sends or takes back meanwhile.
    const again = () => { if (!document.hidden) void loadCards(); };
    const every = setInterval(again, REST + 1000);
    document.addEventListener('visibilitychange', again);
    return () => {
      clearInterval(every);
      document.removeEventListener('visibilitychange', again);
    };
  }, []);
  return useSyncExternalStore(onCards, heldCards);
}
