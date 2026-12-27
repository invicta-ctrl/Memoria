// The sound of each voice note, kept on this device only, in a database of its own: it is not in the app's saved
// data, not in a copy and never on a server.

export interface Recording {
  noteId: string;
  sound: ArrayBuffer;
  type: string;
  seconds: number;
  /** Set once it needs no more sending: its words were added, nothing was heard, a model could not read it, or the note is private. */
  end?: 'done' | 'silent' | 'failed' | 'private';
  /** Only on the one without a note: it was recorded as private, so its note will be. */
  private?: boolean;
}

/** The one recording that has no note yet: a sheet closed on it, or its note could not be saved. Never sent. */
export const UNSAVED = 'unsaved';

/** What the database refused to take, kept until the app closes. */
const held = new Map<string, Recording>();

function step<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => () => T): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('memoria-recordings', 1);
    open.onupgradeneeded = () => void open.result.createObjectStore('recordings', { keyPath: 'noteId' });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const transaction = db.transaction('recordings', mode);
        const result = work(transaction.objectStore('recordings'));
        transaction.oncomplete = () => { db.close(); resolve(result()); };
        transaction.onabort = () => { db.close(); reject(transaction.error ?? new Error('The recording was not kept.')); };
      } catch (error) {
        db.close();
        reject(error);
      }
    };
  });
}

/**
 * False when the device would not store it; then it is held in memory. With `from`, it moves from that id in one step:
 * a device that will not take the new copy keeps the old one.
 */
export async function keepRecording(recording: Recording, from?: string): Promise<boolean> {
  let kept = true;
  try {
    await step('readwrite', (store) => {
      store.put(recording);
      if (from) store.delete(from);
      return () => undefined;
    });
    held.delete(recording.noteId);
  } catch {
    held.set(recording.noteId, recording);
    kept = false;
  }
  if (from) held.delete(from);
  return kept;
}

export async function getRecording(noteId: string): Promise<Recording | undefined> {
  return held.get(noteId) ?? step('readonly', (store) => {
    const request = store.get(noteId);
    return () => request.result as Recording | undefined;
  }).catch(() => undefined);
}

export async function recordingIds(): Promise<string[]> {
  const stored = await step('readonly', (store) => {
    const request = store.getAllKeys();
    return () => request.result as string[];
  }).catch(() => []);
  return [...new Set([...stored, ...held.keys()])].filter((id) => id !== UNSAVED);
}

/** Marks what became of it. One that was deleted meanwhile stays deleted. */
export async function endRecording(noteId: string, end: Recording['end']): Promise<void> {
  const memory = held.get(noteId);
  if (memory) return void held.set(noteId, { ...memory, end });
  await step('readwrite', (store) => {
    const request = store.get(noteId);
    request.onsuccess = () => { if (request.result) store.put({ ...(request.result as Recording), end }); };
    return () => undefined;
  }).catch(() => undefined);
}

export async function deleteRecording(noteId: string): Promise<void> {
  held.delete(noteId);
  await step('readwrite', (store) => { store.delete(noteId); return () => undefined; }).catch(() => undefined);
}

export async function clearRecordings(): Promise<void> {
  held.clear();
  await step('readwrite', (store) => { store.clear(); return () => undefined; });
}
