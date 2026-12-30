// The browser's database, as the few steps the adapter needs. Nothing else touches IndexedDB.
import type { Command } from './commands';
import type { Change, StoredRow } from './rows';

export interface Meta {
  /** The version of the saved data. 0 while data is being moved in and not yet checked. */
  version: number;
  /** Goes up with every save, so a tab can tell that another one saved. */
  rev: number;
}

/** A copy of something that was replaced or could not be read. Deleted only when the person dismisses it. */
export interface Aside {
  at: string;
  reason: 'replaced' | 'upgraded' | 'unreadable' | 'conflict' | 'joined';
  text: string;
}

export type KeptAside = Aside & { key: number };

/** A command that ran here and has not reached the shared copy, with what it was given. */
export interface Waiting {
  /** Goes up by one with each, for this device, so that the server can say which it has taken. */
  seq: number;
  command: Command;
  now: string;
  /** The device's own date when it was done: run again after a move to another time zone, it stays that day. */
  day?: string;
  ids: string[];
}

/**
 * A record held back from the shared copy. It stays here. One that is too large is sent once it is small enough; one
 * the server refuses is tried once a round, and set aside after a few until the person asks or the record changes.
 */
export interface Paused {
  c: string;
  /** Empty for a single value. */
  id: string;
  /** When it last changed, so that the later change can win, and how long it was then. */
  at: number;
  size: number;
  /** Left out for one that is too large. */
  why?: 'refused' | 'key';
  /** Rounds in which the server refused it, and a mark of what was refused: another record starts again. */
  tries?: number;
  hash?: number;
}

/** A record from the shared copy that this device could not read, as it came. What the device had stays as it was. */
export interface Unread {
  c: string;
  p: number;
  v: string;
  at: number;
  tries: number;
}

/** What a synced device keeps beside its data. */
export interface SyncRecord {
  device: string;
  /** Which shared copy this is, and the number of its last change seen here. */
  epoch: string;
  since: number;
  /** The revision it was saved with. Another one means an older app wrote in between, and the base is not known. */
  rev: number;
  seq: number;
  outbox: Waiting[];
  /** The shared copy's value of each row that differs from it here; no `v` where it has no such row. */
  undo: { c: string; p: number; v?: unknown }[];
  /** What is held back. The shared copy still has its older version, if any. */
  paused?: Paused[];
  /** What came from the shared copy and could not be read. */
  unread?: Unread[];
  /** The data was upgraded and the base is not known: everything is taken again, and the outbox runs on it. */
  stale?: boolean;
  /** People travelled when the base was taken. When that changes, the base says nothing about them. */
  people?: true;
}

export interface Save extends Change {
  meta: Meta;
  /** The save only happens if the data is still at this revision; 0 for none yet. Left out, it always happens. */
  expected?: number;
  /** Everything saved before goes first. */
  clear?: boolean;
  /** Kept in the same step, so nothing is replaced without its copy. */
  aside?: Aside;
  /** Saved in the same step as the rows it describes. null removes it; left out leaves it. */
  sync?: SyncRecord | null;
}

export interface DeviceStore {
  read(): Promise<{ meta: Meta | null; rows: StoredRow[]; sync: SyncRecord | null }>;
  meta(): Promise<Meta | null>;
  /** All or nothing. False when another tab saved first; then nothing was written. */
  save(save: Save): Promise<boolean>;
  setAside(aside: Aside): Promise<void>;
  /** Every kept copy, oldest first, with what names it in the database. */
  copies(): Promise<KeptAside[]>;
  dropCopy(key: number): Promise<void>;
  /** Called when another tab may have saved. */
  watch(listener: () => void): void;
  /** Asks the browser not to clear the data when space runs low. */
  protect(): Promise<void>;
  space(): Promise<Space>;
}

export interface Space {
  /** null when the browser does not say. */
  usedBytes: number | null;
  /** The browser promised not to clear the data by itself. null when it does not say. */
  kept: boolean | null;
}

const META = 'now';
/** One more key beside it, not a store or a version of the database: an older app must still open this one. */
const SYNC = 'sync';

const answer = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('The database did not answer.'));
  });

const finished = (transaction: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new DOMException('Stopped', 'AbortError'));
  });

export function deviceStore(name = 'memoria'): DeviceStore {
  let opened: Promise<IDBDatabase> | null = null;
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(name);

  const open = () =>
    (opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('rows', { keyPath: ['c', 'p'] });
        request.result.createObjectStore('meta');
        request.result.createObjectStore('asides', { autoIncrement: true });
      };
      request.onsuccess = () => {
        const db = request.result;
        const forget = () => { opened = null; };
        db.onclose = forget;
        db.onversionchange = () => { db.close(); forget(); };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Another tab holds the database.'));
    }).catch((error: unknown) => {
      opened = null;
      throw error;
    }));

  /** A phone can close the database of an app it was not showing, so a step that finds it closed opens it again. */
  async function step<T>(mode: IDBTransactionMode, work: (transaction: IDBTransaction) => Promise<T>): Promise<T> {
    let db = await open();
    let transaction: IDBTransaction;
    try {
      transaction = db.transaction(['rows', 'meta', 'asides'], mode, { durability: 'strict' });
    } catch {
      opened = null;
      db = await open();
      transaction = db.transaction(['rows', 'meta', 'asides'], mode, { durability: 'strict' });
    }
    const end = finished(transaction);
    // The end is what counts; a failed request also ends the transaction, and must not go unhandled.
    const result = work(transaction);
    result.catch(() => { try { transaction.abort(); } catch { /* It has ended already. */ } });
    await end;
    return result;
  }

  const readMeta = async (transaction: IDBTransaction) => ((await answer(transaction.objectStore('meta').get(META))) as Meta | undefined) ?? null;

  return {
    read: () => step('readonly', async (t) => {
      const rows = answer(t.objectStore('rows').getAll() as IDBRequest<StoredRow[]>);
      const sync = answer(t.objectStore('meta').get(SYNC) as IDBRequest<SyncRecord | undefined>);
      return { meta: await readMeta(t), rows: await rows, sync: (await sync) ?? null };
    }),
    meta: () => step('readonly', readMeta),
    save: async ({ puts, gone, meta, expected, clear, aside, sync }) => {
      const saved = await step('readwrite', async (t) => {
        if (expected !== undefined && ((await readMeta(t))?.rev ?? 0) !== expected) return false;
        const rows = t.objectStore('rows');
        if (clear) rows.clear();
        for (const key of gone) rows.delete(key);
        for (const row of puts) rows.put(row);
        if (aside) t.objectStore('asides').add(aside);
        t.objectStore('meta').put(meta, META);
        if (sync) t.objectStore('meta').put(sync, SYNC);
        else if (sync === null) t.objectStore('meta').delete(SYNC);
        return true;
      });
      if (saved) channel?.postMessage(meta.rev);
      return saved;
    },
    setAside: (aside) => step('readwrite', async (t) => void t.objectStore('asides').add(aside)),
    copies: () => step('readonly', async (t) => {
      const kept = t.objectStore('asides');
      const keys = answer(kept.getAllKeys() as IDBRequest<number[]>);
      const all = (await answer(kept.getAll())) as Aside[];
      const names = await keys;
      return all.map((aside, i) => ({ ...aside, key: names[i]! }));
    }),
    dropCopy: (key) => step('readwrite', async (t) => void t.objectStore('asides').delete(key)),
    protect: async () => void (await navigator.storage?.persist?.()),
    space: async () => ({
      usedBytes: (await navigator.storage?.estimate?.())?.usage ?? null,
      kept: (await navigator.storage?.persisted?.()) ?? null,
    }),
    watch: (listener) => {
      channel?.addEventListener('message', listener);
      // A phone does not deliver messages to an app it is not showing.
      globalThis.document?.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') listener(); });
    },
  };
}
