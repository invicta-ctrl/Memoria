// The connected folders and imported files: what the screens change and what the updater reads.
import { dayKey } from '../../core/dates';
import { parseInput } from '../../core/parse-input';
import type { Author } from '../../core/types';
import { passagesOf, type SourceItem, type SourceStore } from '../sources';
import type { LivingState, Passage } from '../types';
import { allowed, type FilesDb, type FileSource, type SourceRecord } from './db';
import { countInside, look, readBytes, type FileText, type FolderHandle, type Inside } from './look';
import { isKeptOut, isTextName, MAX_BYTES, MAX_FILE, MAX_FILES, topOf } from './rules';

export interface SourceView extends FileSource {
  files: number;
  /** True for a folder that was tried and could not be read. A folder not tried yet is neither. */
  lost: boolean;
  /** While many of its files are being read. */
  reading?: { done: number; total: number };
}

/** The folders inside that are left out, and whose words each is where it differs from the whole. */
export type Choice = Partial<Pick<FileSource, 'out' | 'whose'>>;

export interface Added {
  /** Missing when nothing was added. */
  id?: string;
  /** Names that were not read. */
  skipped: string[];
  limited: boolean;
}

/** "file:<source id>/<path>" */
export const fileSourceId = (source: string, path: string) => `file:${source}/${path}`;

/** Whose words a file holds: what was said for its folder, or for the whole. */
const writerOf = (source: FileSource, path: string): Author => source.whose?.[topOf(path)] ?? source.by;

/** A file's passages, as the updater reads them and as its own page shows them. */
export const filePassages = (source: FileSource, file: FileText): Passage[] =>
  passagesOf(fileSourceId(source.id, file.path), [{ text: file.text ?? '', date: file.date ?? dayKey(new Date(file.modified)), by: writerOf(source, file.path) }]);

const shortId = () => `f${crypto.randomUUID().slice(0, 8)}`;

/** Lets the screen draw and answer before going on with many files. Not a timer, which a hidden tab slows to a second. */
const pause = () =>
  new Promise<void>((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(0);
  });
const PAUSE_EVERY = 100;

interface Prepared {
  by: Author;
  item: SourceItem;
  passages: Passage[];
}

/** Runs `work` while no other tab does. */
type Alone = (work: () => Promise<void>) => Promise<void>;

export function createLibrary(db: FilesDb, { now = () => new Date(), newId = shortId, told = (): void => undefined, alone = ((work) => work()) as Alone } = {}) {
  let rev = -1;
  let records = new Map<string, SourceRecord>();
  let files = new Map<string, Map<string, FileText>>();
  /** For each folder looked at in this tab, whether its last look went through. */
  const connected = new Map<string, boolean>();
  /** How far a folder that is being read has got. */
  const reading = new Map<string, { done: number; total: number }>();
  /** Marks and passages, worked out once for each file as read, not on every run of the updater. */
  const cache = new WeakMap<FileText, Prepared>();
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
  const pathOf = (sourceId: string) => sourceId.slice(sourceId.indexOf('/') + 1);
  const folders = () => [...records.values()].filter((r): r is FileSource => !('removed' in r) && r.kind === 'folder');
  /** The source, when this file of it may be read by AI. */
  const open = (id: string, path: string) => {
    const from = source(id);
    return from?.readable && !from.out?.includes(topOf(path)) ? from : undefined;
  };

  const prepared = (from: FileSource, file: FileText): Prepared => {
    const by = writerOf(from, file.path);
    let made = cache.get(file);
    if (made?.by !== by) {
      const { tags, links, handles } = parseInput(file.text!);
      made = { by, item: { id: fileSourceId(from.id, file.path), tags, links, handles }, passages: filePassages(from, file) };
      cache.set(file, made);
    }
    return made;
  };

  /** A run that is under way holds these arrays. Emptied, it sends nothing more of what was switched off or left out. */
  const takeBack = () => {
    for (const [id, passages] of handed) {
      const from = open(owner(id), pathOf(id));
      if (from && files.get(from.id)?.has(pathOf(id))) continue;
      if (!from) passages.length = 0;
      handed.delete(id);
    }
  };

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
        takeBack();
        if (!first) emit(watchers);
      }
      emit(listeners);
    }));
  }

  /** One update, applied here as it was saved, so that 60 MB are not read back after each slice of a look. */
  async function save(id: string, patch: Partial<FileSource>, puts: FileText[] = [], gone: string[] = []): Promise<void> {
    const done = await db.update(id, patch, puts, gone);
    const from = source(id);
    // Removed, or something else changed meanwhile: then it is all read again.
    if (!from || done?.was !== rev) return refresh();
    records.set(id, { ...from, ...patch });
    const mine = files.get(id) ?? new Map<string, FileText>();
    files.set(id, mine);
    for (const file of allowed(from, patch, puts)) mine.set(file.path, file);
    for (const path of gone) mine.delete(path);
    rev = done.is;
    takeBack();
    emit(listeners);
  }

  /** Tells the updater here and the other tabs, when something that may be read changed since `before`. */
  const announce = (before: number) => {
    if (rev === before) return;
    emit(watchers);
    told();
  };
  const changed = async () => {
    await refresh();
    told();
  };

  async function lookAt(id: string): Promise<void> {
    const from = source(id);
    const handle = from?.handle;
    if (!handle) return;
    try {
      if (handle.queryPermission && (await handle.queryPermission({ mode: 'read' })) !== 'granted') {
        connected.set(id, false);
        return;
      }
      const { puts, gone, limited, skipped } = await look(id, handle, files.get(id) ?? new Map(), {
        out: from.out,
        slice: async (read, done, total) => {
          reading.set(id, { done, total });
          await save(id, {}, read);
          // Removed meanwhile: there is nothing left to read for.
          if (!source(id)) throw new Error('removed');
        },
      });
      await save(id, { lookedAt: now().toISOString(), limited, skipped }, puts, gone);
      connected.set(id, true);
    } catch {
      // Not the same as empty: nothing counts as removed.
      connected.set(id, false);
    } finally {
      reading.delete(id);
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
        // One tab at a time: two reading the same folder would each read the database back after every slice.
        await alone(async () => {
          await refresh();
          const before = rev;
          for (const folder of folders()) await lookAt(folder.id);
          announce(before);
        });
        emit(listeners);
      } while (again);
    })().finally(() => (looking = null)));
  }
  /** Starts a look without holding up whoever asked: a first look at thousands of files takes a while. */
  const lookSoon = () => void lookAll().catch(() => undefined);

  const read = (id: string): Passage[] => {
    const from = open(owner(id), pathOf(id));
    const file = from && files.get(from.id)?.get(pathOf(id));
    if (!from || !file || file.text === null) return [];
    const { passages } = prepared(from, file);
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
      const items: SourceItem[] = [];
      for (const id of records.keys()) {
        for (const file of files.get(id)?.values() ?? []) {
          const from = file.text ? open(id, file.path) : undefined;
          if (!from) continue;
          items.push(prepared(from, file).item);
          if (items.length % PAUSE_EVERY === 0) await pause();
        }
      }
      return items;
    },
    read,
    watch: (listener) => {
      watchers.add(listener);
      return () => void watchers.delete(listener);
    },
    knows: (sourceId) => {
      const record = records.get(owner(sourceId));
      // Never seen on this device: it cannot speak for it. Removed, switched off or left out: what was quoted goes.
      if (!record) return false;
      return 'removed' in record || !open(record.id, pathOf(sourceId)) || record.kind === 'import' || connected.get(record.id) === true;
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
        .map((s) => {
          let count = 0;
          for (const file of files.get(s.id)?.values() ?? []) if (file.text !== null) count += 1;
          return { ...s, files: count, lost: connected.get(s.id) === false, reading: reading.get(s.id) };
        })
        .sort((a, b) => a.addedAt.localeCompare(b.addedAt));
    },

    /** One file as it was last read, whether or not it may be read by AI. */
    async file(id: string, path: string): Promise<{ source: FileSource; file: FileText } | null> {
      await refresh();
      const from = source(id);
      const file = files.get(id)?.get(path);
      if (!from || !file || file.text === null) return null;
      return { source: { ...from, by: writerOf(from, path) }, file };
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

    /** What a folder to be added holds, or one already connected. Only names are listed: nothing is opened. */
    async inside(folder: FolderHandle | string): Promise<Inside> {
      const handle = typeof folder === 'string' ? source(folder)?.handle : folder;
      if (!handle) throw new Error('no folder');
      return countInside(handle);
    },

    /**
     * null when the folder is already connected or its name says it is not to be read. It is read after this answers.
     */
    async addFolder(handle: FolderHandle, by: Author, readable: boolean, { out = [], whose = {} }: Choice = {}): Promise<string | null> {
      if (isKeptOut(handle.name)) return null;
      await refresh();
      for (const folder of folders()) if (await folder.handle?.isSameEntry?.(handle).catch(() => false)) return null;
      const id = newId();
      await db.add({ id, kind: 'folder', name: handle.name, by, readable, addedAt: now().toISOString(), handle, out, whose }, []);
      await changed();
      lookSoon();
      return id;
    },

    /**
     * Which folders inside are read, and whose words each is. What was read of a folder now left out is deleted at once;
     * one now ticked is read next.
     */
    async setInside(id: string, { out = [], whose = {} }: Choice): Promise<void> {
      const before = rev;
      const gone = [...(files.get(id)?.keys() ?? [])].filter((path) => out.includes(topOf(path)));
      await save(id, { out, whose }, [], gone);
      announce(before);
      lookSoon();
    },

    /** "Connect again": the browser asks Earl. Must be called from his press. */
    async connect(id: string): Promise<boolean> {
      const handle = source(id)?.handle;
      if (!handle) return false;
      if (handle.requestPermission && (await handle.requestPermission({ mode: 'read' }).catch(() => 'denied')) !== 'granted') return false;
      await lookAll();
      return connected.get(id) === true;
    },

    async setReadable(id: string, readable: boolean): Promise<void> {
      const before = rev;
      await save(id, { readable });
      announce(before);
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
 * The quoted passages on the pages that came from one source, or from some folders inside it: what comes off them at the
 * moment it is switched off, removed, left out or said to be someone else's, so that no run can send it again.
 */
export const quotedFrom = ({ lines, pages }: LivingState, id: string, inFolders?: string[]): string[] =>
  [...lines.flatMap((l) => [...l.quotes, ...(l.disagrees?.quotes ?? [])]), ...pages.flatMap((p) => p.aside ?? [])]
    .filter((q) => q.source.startsWith(`file:${id}/`) && (!inFolders || inFolders.includes(topOf(q.source.slice(`file:${id}/`.length)))))
    .map((q) => q.id);
