// The connected folders and imported files: what the screens change and what the updater reads.
import { dayKey } from '../../core/dates';
import { parseInput } from '../../core/parse-input';
import type { Author } from '../../core/types';
import { passagesOf, type SourceStore } from '../sources';
import type { LivingState, Passage } from '../types';
import type { FilesDb, FileSource, SourceRecord } from './db';
import { look, readBytes, type FileText, type FolderHandle } from './look';
import { isKeptOut, isTextName, MAX_BYTES, MAX_FILE, MAX_FILES } from './rules';

export interface SourceView extends FileSource {
  files: number;
  /** False for a folder that could not be read just now. An import is always there. */
  connected: boolean;
}

export interface Added {
  /** Missing when nothing was added. */
  id?: string;
  /** Names that were not read. */
  skipped: string[];
  limited: boolean;
}

/** "file:<source id>/<path>" */
export const fileSourceId = (source: string, path: string) => `file:${source}/${path}`;

/** A file's passages, as the updater reads them and as its own page shows them. */
export const filePassages = (source: FileSource, file: FileText): Passage[] =>
  passagesOf(fileSourceId(source.id, file.path), [{ text: file.text ?? '', date: file.date ?? dayKey(new Date(file.modified)), by: source.by }]);

const shortId = () => `f${crypto.randomUUID().slice(0, 8)}`;

export function createLibrary(db: FilesDb, { now = () => new Date(), newId = shortId, told = (): void => undefined } = {}) {
  let rev = -1;
  let records = new Map<string, SourceRecord>();
  let files = new Map<string, Map<string, FileText>>();
  /** Folders whose last look in this tab went through. */
  const connected = new Set<string>();
  /** The passages handed out, by source id, so that they can be taken back. */
  const handed = new Map<string, Passage[]>();
  const watchers = new Set<() => void>();
  const listeners = new Set<() => void>();
  const emit = (to: Set<() => void>) => to.forEach((listener) => listener());

  const source = (id: string): FileSource | undefined => {
    const record = records.get(id);
    return record && !('removed' in record) ? record : undefined;
  };
  const owner = (sourceId: string) => sourceId.slice('file:'.length, sourceId.indexOf('/'));
  const folders = () => [...records.values()].filter((r): r is FileSource => !('removed' in r) && r.kind === 'folder');

  let loading: Promise<void> = Promise.resolve();
  /** Reads the database again if it changed, here or in another tab. */
  function refresh(): Promise<void> {
    return (loading = loading.catch(() => undefined).then(async () => {
      if ((await db.rev()) !== rev) {
        const first = rev === -1;
        const stored = await db.load();
        records = new Map(stored.sources.map((r) => [r.id, r]));
        files = new Map();
        for (const file of stored.files) {
          if (!files.has(file.source)) files.set(file.source, new Map());
          files.get(file.source)!.set(file.path, file);
        }
        rev = stored.rev;
        // A run that is under way holds these arrays. Emptied, it sends nothing more of a source switched off.
        for (const [id, passages] of handed) {
          const from = source(owner(id));
          if (from?.readable && files.get(from.id)?.has(id.slice(id.indexOf('/') + 1))) continue;
          if (!from?.readable) passages.length = 0;
          handed.delete(id);
        }
        if (!first) emit(watchers);
      }
      emit(listeners);
    }));
  }

  const changed = async () => {
    await refresh();
    told();
  };

  async function lookAt({ id, handle }: FileSource): Promise<void> {
    if (!handle) return;
    try {
      if (handle.queryPermission && (await handle.queryPermission({ mode: 'read' })) !== 'granted') {
        connected.delete(id);
        return;
      }
      const { puts, gone, limited, skipped } = await look(id, handle, files.get(id) ?? new Map());
      await db.update(id, { lookedAt: now().toISOString(), limited, skipped }, puts, gone);
      connected.add(id);
    } catch {
      // Not the same as empty: nothing counts as removed.
      connected.delete(id);
    }
  }

  let looking: Promise<void> | null = null;
  let again = false;
  /** Looks at every connected folder. One at a time. */
  function lookAll(): Promise<void> {
    if (looking) {
      again = true;
      return looking;
    }
    return (looking = (async () => {
      do {
        again = false;
        await refresh();
        for (const folder of folders()) await lookAt(folder);
        await changed();
      } while (again);
    })().finally(() => (looking = null)));
  }

  const read = (id: string): Passage[] => {
    const from = source(owner(id));
    const file = from?.readable ? files.get(from.id)?.get(id.slice(id.indexOf('/') + 1)) : undefined;
    if (!from || !file) return [];
    const passages = filePassages(from, file);
    const before = handed.get(id);
    if (before && before.length === passages.length && before.every((p, i) => p.id === passages[i]!.id && p.date === passages[i]!.date)) return before;
    handed.set(id, passages);
    return passages;
  };

  const store: SourceStore = {
    prefix: 'file:',
    list: async () => {
      try {
        await refresh();
      } catch {
        // Without the database nothing is known, so nothing retires, and notes are still read.
        records = new Map();
        files = new Map();
        rev = -1;
      }
      return [...records.keys()].flatMap((id) => {
        if (!source(id)?.readable) return [];
        return [...(files.get(id)?.values() ?? [])]
          .filter((file) => file.text)
          .map((file) => {
            const { tags, links, handles } = parseInput(file.text!);
            return { id: fileSourceId(id, file.path), tags, links, handles };
          });
      });
    },
    read,
    watch: (listener) => {
      watchers.add(listener);
      return () => void watchers.delete(listener);
    },
    knows: (sourceId) => {
      const record = records.get(owner(sourceId));
      // Never seen on this device: it cannot speak for it. Removed or switched off: what was quoted goes.
      if (!record) return false;
      return 'removed' in record || !record.readable || record.kind === 'import' || connected.has(record.id);
    },
  };

  return {
    store,
    refresh,
    look: lookAll,
    /** Calls when anything a screen shows may have changed. */
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    sources(): SourceView[] {
      return [...records.keys()]
        .flatMap((id) => source(id) ?? [])
        .map((s) => ({ ...s, files: [...(files.get(s.id)?.values() ?? [])].filter((f) => f.text !== null).length, connected: s.kind === 'import' || connected.has(s.id) }))
        .sort((a, b) => a.addedAt.localeCompare(b.addedAt));
    },

    /** One file as it was last read, whether or not it may be read by AI. */
    async file(id: string, path: string): Promise<{ source: FileSource; file: FileText } | null> {
      await refresh();
      const from = source(id);
      const file = files.get(id)?.get(path);
      return from && file && file.text !== null ? { source: from, file } : null;
    },

    async addImport(picked: File[], by: Author, readable: boolean): Promise<Added> {
      const id = newId();
      const read: FileText[] = [];
      const skipped: string[] = [];
      const taken = new Set<string>();
      let bytes = 0;
      let limited = false;
      for (const file of picked) {
        if (!isTextName(file.name) || isKeptOut(file.name) || file.size > MAX_FILE) {
          skipped.push(file.name);
          continue;
        }
        if (read.length >= MAX_FILES || bytes + file.size > MAX_BYTES) {
          limited = true;
          continue;
        }
        let path = file.name;
        for (let n = 2; taken.has(path); n += 1) path = file.name.replace(/(\.[^.]*)$/, ` (${n})$1`);
        const kept = await file.arrayBuffer().then((buffer) => readBytes(id, path, file.size, file.lastModified, buffer), () => null);
        if (!kept || kept.text === null) {
          skipped.push(file.name);
          continue;
        }
        taken.add(path);
        read.push(kept);
        bytes += file.size;
      }
      if (!read.length) return { skipped, limited };
      const name = read.length === 1 ? read[0]!.path : `${read[0]!.path} and ${read.length - 1} more`;
      const at = now().toISOString();
      await db.add({ id, kind: 'import', name, by, readable, addedAt: at, lookedAt: at, limited }, read);
      await changed();
      return { id, skipped, limited };
    },

    /** null when the folder is already connected or its name says it is not to be read. */
    async addFolder(handle: FolderHandle, by: Author, readable: boolean): Promise<string | null> {
      if (isKeptOut(handle.name)) return null;
      await refresh();
      for (const folder of folders()) if (await folder.handle?.isSameEntry?.(handle).catch(() => false)) return null;
      const id = newId();
      await db.add({ id, kind: 'folder', name: handle.name, by, readable, addedAt: now().toISOString(), handle }, []);
      await changed();
      await lookAll();
      return id;
    },

    /** "Connect again": the browser asks Earl. Must be called from his press. */
    async connect(id: string): Promise<boolean> {
      const handle = source(id)?.handle;
      if (!handle) return false;
      if (handle.requestPermission && (await handle.requestPermission({ mode: 'read' }).catch(() => 'denied')) !== 'granted') return false;
      await lookAll();
      return connected.has(id);
    },

    async setReadable(id: string, readable: boolean): Promise<void> {
      await db.update(id, { readable });
      await changed();
    },

    /** Its text goes with it. The files themselves are not touched. */
    async remove(id: string): Promise<void> {
      connected.delete(id);
      await db.remove(id);
      await changed();
    },

    /** For the reset of the whole app. */
    async forgetAll(): Promise<void> {
      connected.clear();
      await db.clear();
      await changed();
    },
  };
}

export type Library = ReturnType<typeof createLibrary>;

/**
 * The quoted passages on the pages that came from one source: what comes off them at the moment it is switched off or
 * removed, so that a run under way cannot send them again with its lines.
 */
export const quotedFrom = ({ lines, pages }: LivingState, id: string): string[] =>
  [...lines.flatMap((l) => [...l.quotes, ...(l.disagrees?.quotes ?? [])]), ...pages.flatMap((p) => p.aside ?? [])]
    .filter((q) => q.source.startsWith(`file:${id}/`))
    .map((q) => q.id);
