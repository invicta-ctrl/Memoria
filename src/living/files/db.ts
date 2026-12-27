// The files' own database, apart from the saved data: no backup, copy or sync ever reads it.
import type { Author, IsoDateTime } from '../../core/types';
import type { FileText, FolderHandle } from './look';

export interface FileSource {
  id: string;
  kind: 'folder' | 'import';
  name: string;
  /** Whose words its files are, as Earl said when he added it. */
  by: Author;
  /** "May be read by AI". */
  readable: boolean;
  addedAt: IsoDateTime;
  /** The last look that went all the way through. */
  lookedAt?: IsoDateTime;
  handle?: FolderHandle;
  limited?: boolean;
  skipped?: number;
}

/** A removed source leaves its id, so that what was quoted from it is known to be gone. */
export type SourceRecord = FileSource | { id: string; removed: true };

export interface Stored {
  /** Goes up whenever a source or a file changes, so that nothing is read twice for nothing. */
  rev: number;
  sources: SourceRecord[];
  files: FileText[];
}

export interface FilesDb {
  rev(): Promise<number>;
  load(): Promise<Stored>;
  add(source: FileSource, files: FileText[]): Promise<void>;
  /** Only while the source is there, so a look that ends late never brings a removed one back. */
  update(id: string, patch: Partial<FileSource>, puts?: FileText[], gone?: string[]): Promise<void>;
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
}

/** Whether an update changes what may be read, and not only when it was last looked at. */
export const changes = (before: FileSource, patch: Partial<FileSource>, puts: FileText[], gone: string[]) =>
  puts.length > 0 || gone.length > 0 || (['readable', 'limited', 'skipped'] as const).some((key) => key in patch && patch[key] !== before[key]);

export function filesDb(name = 'memoria-files'): FilesDb {
  let opened: Promise<IDBDatabase> | null = null;
  const open = () =>
    (opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('sources', { keyPath: 'id' });
        request.result.createObjectStore('files', { keyPath: ['source', 'path'] });
        request.result.createObjectStore('meta');
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onclose = db.onversionchange = () => {
          db.close();
          opened = null;
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch((error: unknown) => {
      opened = null;
      throw error;
    }));

  /** One transaction. `work` asks for everything at once or from inside an answer, and returns how to read the result. */
  async function step<T>(mode: IDBTransactionMode, work: (t: IDBTransaction) => () => T): Promise<T> {
    let db = await open();
    let t: IDBTransaction;
    try {
      t = db.transaction(['sources', 'files', 'meta'], mode);
    } catch {
      // A phone can close the database of an app it was not showing.
      opened = null;
      db = await open();
      t = db.transaction(['sources', 'files', 'meta'], mode);
    }
    return new Promise<T>((resolve, reject) => {
      const result = work(t);
      t.oncomplete = () => resolve(result());
      t.onabort = () => reject(t.error ?? new Error('The database did not answer.'));
    });
  }

  const bump = (t: IDBTransaction) => {
    const meta = t.objectStore('meta');
    const at = meta.get('rev');
    at.onsuccess = () => meta.put(((at.result as number | undefined) ?? 0) + 1, 'rev');
  };
  const allOf = (id: string) => IDBKeyRange.bound([id], [id, []]);

  return {
    rev: () =>
      step('readonly', (t) => {
        const at = t.objectStore('meta').get('rev');
        return () => (at.result as number | undefined) ?? 0;
      }),
    load: () =>
      step('readonly', (t) => {
        const at = t.objectStore('meta').get('rev');
        const sources = t.objectStore('sources').getAll();
        const files = t.objectStore('files').getAll();
        return () => ({ rev: (at.result as number | undefined) ?? 0, sources: sources.result as SourceRecord[], files: files.result as FileText[] });
      }),
    add: (source, files) =>
      step('readwrite', (t) => {
        t.objectStore('sources').put(source);
        for (const file of files) t.objectStore('files').put(file);
        bump(t);
        return () => undefined;
      }),
    update: (id, patch, puts = [], gone = []) =>
      step('readwrite', (t) => {
        const sources = t.objectStore('sources');
        const at = sources.get(id);
        at.onsuccess = () => {
          const before = at.result as SourceRecord | undefined;
          if (!before || 'removed' in before) return;
          sources.put({ ...before, ...patch });
          for (const file of puts) t.objectStore('files').put(file);
          for (const path of gone) t.objectStore('files').delete([id, path]);
          if (changes(before, patch, puts, gone)) bump(t);
        };
        return () => undefined;
      }),
    remove: (id) =>
      step('readwrite', (t) => {
        t.objectStore('sources').put({ id, removed: true });
        t.objectStore('files').delete(allOf(id));
        bump(t);
        return () => undefined;
      }),
    clear: () =>
      step('readwrite', (t) => {
        t.objectStore('sources').clear();
        t.objectStore('files').clear();
        bump(t);
        return () => undefined;
      }),
  };
}
