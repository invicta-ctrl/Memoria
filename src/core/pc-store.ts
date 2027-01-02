// The light map of everything on the PC, kept on this device so that it opens with the PC off, and the questions put to
// the PC while it is on. What the PC answers is shown and never kept (docs/sync/hub.md, sections 7 and 8).
import { useEffect, useState, useSyncExternalStore } from 'react';
import { readMap, readNote, readText, readActive, type Ask, type MapAnswer, type PcMap, type PcNote, type PcText } from './pc-map';
import { syncChosen } from './sync-choice';

const NAME = 'memoria-pc';
const REST = 30_000;
const ACTIVE_EVERY = 10_000;
/** A little longer than the server waits for the PC. */
const ANSWER_MS = 30_000;

export interface KeptMap extends PcMap { tag: string; at: number }

/** null until it is read; with no topics where there is none. */
let held: KeptMap | null = null;
let reading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const NONE: KeptMap = { tag: '', at: 0, topics: [], links: [], living: [] };

function store<T>(mode: IDBTransactionMode, work: (kept: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(NAME, 1);
    open.onupgradeneeded = () => void open.result.createObjectStore('map');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      // Starting over deletes it, and must not wait for this.
      db.onversionchange = () => db.close();
      const transaction = db.transaction('map', mode);
      const request = work(transaction.objectStore('map'));
      transaction.oncomplete = () => { db.close(); resolve(request.result); };
      transaction.onabort = () => { db.close(); reject(transaction.error ?? new Error('The map was not kept.')); };
    };
  });
}

const show = (map: KeptMap) => {
  held = map;
  for (const listener of listeners) listener();
};

const ask = (path: string, init?: RequestInit) => fetch(path, { cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(ANSWER_MS), ...init });

/** Reads what is kept here and, where this device syncs, asks whether there is a newer one. */
export async function loadMap(): Promise<void> {
  reading ??= (async () => {
    if (!held) {
      const kept = await store('readonly', (map) => map.get('map') as IDBRequest<KeptMap | undefined>).catch(() => undefined);
      const map = kept && readMap(kept);
      show(map && kept ? { ...map, tag: kept.tag, at: kept.at } : NONE);
    }
    if (!syncChosen() || !navigator.onLine) return;
    const response = await ask(`/api/map?have=${encodeURIComponent(held!.tag)}`);
    if (!response.ok) return;
    const answer = (await response.json()) as MapAnswer;
    const map = 'same' in answer ? null : readMap(answer);
    // Sync may have been turned off, by an erase too, while this was on its way.
    if (!map || 'same' in answer || !syncChosen()) return;
    const next = { ...map, tag: answer.tag, at: answer.at };
    await store('readwrite', (kept) => kept.put(next, 'map')).catch(() => undefined);
    show(next);
  })().catch(() => undefined).finally(() => { reading = null; });
  return reading;
}

/** A screen left open asks again this often: the PC tells what is worked on every half hour. */
const RENEW = 5 * 60_000;
export const heldMap = (): KeptMap | null => held;
export function onMap(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
/** The map as this device has it. null until it is read. */
export function usePcMap(): KeptMap | null {
  useEffect(() => {
    void loadMap();
    const every = setInterval(() => { if (!document.hidden) void loadMap(); }, RENEW);
    return () => clearInterval(every);
  }, []);
  return useSyncExternalStore(onMap, heldMap);
}

/** Whether the PC is on, asked again while the screen is open. null while it is not known, which is also with no signal. */
export function usePcOn(wanted = true): { on: boolean | null; look: () => void } {
  const [on, setOn] = useState<boolean | null>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!wanted) return;
    let open = true;
    const look = async () => {
      if (document.hidden) return;
      const said = syncChosen() && navigator.onLine ? await ask('/api/pc').then(async (r) => (r.ok ? ((await r.json()) as { on?: unknown }).on === true : null)).catch(() => null) : null;
      if (open) setOn(said);
    };
    void look();
    const every = setInterval(() => void look(), REST);
    const again = () => void look();
    for (const event of ['online', 'offline']) window.addEventListener(event, again);
    document.addEventListener('visibilitychange', again);
    return () => {
      open = false;
      clearInterval(every);
      for (const event of ['online', 'offline']) window.removeEventListener(event, again);
      document.removeEventListener('visibilitychange', again);
    };
  }, [turn, wanted]);
  return { on, look: () => setTurn((t) => t + 1) };
}

/** Why the PC gave no answer, in words for the person. */
export class PcSilent extends Error {}

export async function question(what: Ask): Promise<unknown> {
  let response: Response;
  try {
    response = await ask('/api/pc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(what) });
  } catch {
    throw new PcSilent('Your PC could not be reached. Check your connection.');
  }
  const answer = (await response.json().catch(() => null)) as { message?: unknown } | null;
  if (!response.ok || !answer) throw new PcSilent(typeof answer?.message === 'string' ? answer.message : 'Your PC could not read that now.');
  return answer;
}

export async function pcNotes(topic: string, from: number): Promise<{ notes: PcNote[]; total: number }> {
  const answer = (await question({ do: 'notes', topic, from })) as { notes?: unknown; total?: unknown };
  const notes = Array.isArray(answer.notes) ? answer.notes.map(readNote).filter((n) => n !== null) : [];
  return { notes, total: Number(answer.total) || notes.length };
}

export async function pcSearch(words: string): Promise<PcNote[]> {
  const { hits } = (await question({ do: 'search', words })) as { hits?: unknown };
  return Array.isArray(hits) ? hits.map(readNote).filter((n) => n !== null) : [];
}

const TYPED_MS = 350;
/** The notes on the PC that hold the words, asked for once typing rests. `done` is false while an answer may still come. */
export function usePcSearch(query: string, wanted = true): { on: boolean | null; notes: PcNote[]; done: boolean; problem: string } {
  const { on, look } = usePcOn(wanted);
  const words = query.trim();
  const [found, setFound] = useState<{ of: string; notes: PcNote[]; problem: string } | null>(null);
  useEffect(() => {
    if (!words || !on) return;
    let open = true;
    const wait = setTimeout(() => void pcSearch(words).then((notes) => ({ of: words, notes, problem: '' }), (error) => ({ of: words, notes: [], problem: reason(error) })).then((next) => {
      if (!open) return;
      setFound(next);
      if (next.problem) look();
    }), TYPED_MS);
    return () => {
      open = false;
      clearTimeout(wait);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `look` is made anew on every render
  }, [words, on]);
  const now = on && found?.of === words ? found : null;
  return { on, notes: now?.notes ?? [], done: !words || !wanted || on === false || !!now, problem: now?.problem ?? '' };
}

export const reason = (error: unknown) => (error instanceof PcSilent ? error.message : 'Your PC could not read that now.');

export async function pcText(id: string): Promise<PcText> {
  const text = readText(await question({ do: 'read', id }));
  if (!text) throw new PcSilent('Your PC could not read that now.');
  return text;
}

export type PcActive = ReturnType<typeof readActive>;
/** What is worked on now, asked again while the screen is open and the PC on. null until it has answered. */
export function usePcActive(on: boolean | null): PcActive | null {
  const [now, setNow] = useState<PcActive | null>(null);
  useEffect(() => {
    if (!on) return setNow(null);
    let open = true;
    let busy = false;
    const look = async () => {
      if (document.hidden || busy) return;
      busy = true;
      // A PC app from before this does not know the question: what the map says stays.
      const said = await question({ do: 'active' }).then(readActive, () => null);
      busy = false;
      if (open) setNow(said);
    };
    void look();
    const every = setInterval(() => void look(), ACTIVE_EVERY);
    return () => {
      open = false;
      clearInterval(every);
    };
  }, [on]);
  return now;
}
