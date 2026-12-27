// One look at a connected folder. Only reading is named here: the handle types have no way to write.
import { clean, decodeText, isKeptOut, isTextName, MAX_BYTES, MAX_FILE, MAX_FILES, topOf } from './rules';

export interface FileHandle {
  kind: 'file';
  name: string;
  getFile(): Promise<File>;
}
export interface FolderHandle {
  kind: 'directory';
  name: string;
  values(): AsyncIterable<FileHandle | FolderHandle>;
  isSameEntry?(other: FolderHandle): Promise<boolean>;
  queryPermission?(how: { mode: 'read' }): Promise<PermissionState>;
  requestPermission?(how: { mode: 'read' }): Promise<PermissionState>;
}

/** A file as it was last read. `text` is null for one that turned out not to be text, so it is not read again. */
export interface FileText {
  source: string;
  path: string;
  size: number;
  modified: number;
  text: string | null;
  /** From front matter. */
  date?: string;
}

export interface Looked {
  puts: FileText[];
  gone: string[];
  /** A limit was reached. */
  limited: boolean;
  /** Text files that were left unread for their name or size. */
  skipped: number;
}

const MAX_DEPTH = 24;
/** shortcut: a folder with more entries than this is only partly walked, and nothing in it counts as removed. */
const MAX_ENTRIES = 50_000;
/** Files read before what they hold is saved, so that closing half-way loses little. */
export const SLICE_FILES = 100;
const SLICE_BYTES = 2 * 1024 * 1024;

const denied = (error: unknown) => error instanceof Error && (error.name === 'NotAllowedError' || error.name === 'SecurityError');

/** Bytes to what is kept, whether from a folder or an import. */
export function readBytes(source: string, path: string, size: number, modified: number, bytes: ArrayBuffer): FileText {
  const raw = decodeText(bytes);
  if (raw === null) return { source, path, size, modified, text: null };
  const { text, date } = clean(raw);
  return { source, path, size, modified, text, ...(date ? { date } : {}) };
}

/**
 * The names of the text files under a folder, from its listings alone: no file is opened. A folder that `skip` names at
 * the top is not entered at all.
 */
async function walk(root: FolderHandle, skip: ReadonlySet<string>) {
  const found: { path: string; handle: FileHandle }[] = [];
  const folders: string[] = [];
  const unread: string[] = [];
  let entries = 0;
  let cut = false;
  let skipped = 0;

  async function inside(folder: FolderHandle, prefix: string, above: FolderHandle[]): Promise<void> {
    for await (const entry of folder.values()) {
      if ((entries += 1) > MAX_ENTRIES) {
        cut = true;
        return;
      }
      const path = prefix + entry.name;
      if (entry.kind === 'file') {
        if (!isTextName(entry.name)) continue;
        if (isKeptOut(entry.name)) skipped += 1;
        else found.push({ path, handle: entry });
        continue;
      }
      if (isKeptOut(entry.name) || above.length >= MAX_DEPTH) continue;
      if (!above.length) folders.push(entry.name);
      if (!above.length && skip.has(entry.name)) continue;
      // A shortcut back to a folder above would go round for ever.
      let loops = false;
      for (const up of [...above, folder]) loops ||= Boolean(await up.isSameEntry?.(entry));
      if (loops) continue;
      try {
        await inside(entry, `${path}/`, [...above, folder]);
      } catch (error) {
        if (denied(error)) throw error;
        unread.push(`${path}/`);
      }
    }
  }
  await inside(root, '', []);
  return { found, folders, unread, cut, skipped };
}

export interface Inside {
  /** Text files directly in the folder. They are always read. */
  top: number;
  /** The folders directly inside it, each with how many text files are under it. */
  folders: { name: string; files: number }[];
}

/** What a folder holds, counted before anything of it is read. */
export async function countInside(root: FolderHandle): Promise<Inside> {
  const { found, folders } = await walk(root, new Set());
  const counts = new Map<string, number>();
  for (const { path } of found) counts.set(topOf(path), (counts.get(topOf(path)) ?? 0) + 1);
  return { top: counts.get('') ?? 0, folders: folders.sort().map((name) => ({ name, files: counts.get(name) ?? 0 })) };
}

/**
 * What differs from `before`. A file counts as gone only when the folder was walked and it was not there, or when it
 * may no longer be read. Throws when the folder cannot be read, and then nothing counts as gone.
 *
 * With `slice`, what has been read is handed over a little at a time and only the rest is returned, so that a look
 * that is closed half-way goes on from there the next time.
 */
export async function look(
  source: string,
  root: FolderHandle,
  before: Map<string, FileText>,
  { out, slice }: { out?: readonly string[]; slice?: (puts: FileText[], done: number, total: number) => Promise<void> } = {},
): Promise<Looked> {
  const { found, unread, cut, skipped: kept } = await walk(root, new Set(out));
  let skipped = kept;

  // Files already read go first, so that a limit never pushes one of them out.
  found.sort((a, b) => Number(before.has(b.path)) - Number(before.has(a.path)) || (a.path < b.path ? -1 : 1));
  let puts: FileText[] = [];
  let waiting = 0;
  let done = 0;
  const there = new Set<string>();
  let count = 0;
  let bytes = 0;
  let limited = cut;
  const keep = (old: FileText | undefined) => {
    if (!old) return;
    there.add(old.path);
    if (old.text === null) return;
    count += 1;
    bytes += old.size;
  };

  for (const { path, handle } of found) {
    done += 1;
    if (slice && (puts.length >= SLICE_FILES || waiting >= SLICE_BYTES)) {
      await slice(puts, done - 1, found.length);
      puts = [];
      waiting = 0;
    }
    const old = before.get(path);
    try {
      const file = await handle.getFile();
      const { size, lastModified: modified } = file;
      if (size > MAX_FILE) {
        skipped += 1;
        continue;
      }
      if (old && old.size === size && old.modified === modified) {
        keep(old);
        continue;
      }
      if (count >= MAX_FILES || bytes + size > MAX_BYTES) {
        limited = true;
        keep(old);
        continue;
      }
      const buffer = await file.arrayBuffer();
      const after = await handle.getFile();
      // Changed while it was read: what was read before stays, and the next look reads it.
      if (after.size !== size || after.lastModified !== modified) {
        keep(old);
        continue;
      }
      const read = readBytes(source, path, size, modified, buffer);
      puts.push(read);
      waiting += size;
      keep(read);
    } catch (error) {
      if (denied(error)) throw error;
      keep(old);
    }
  }
  // A folder left out is gone from what may be read, however far the walk got.
  const left = new Set(out);
  const gone = [...before.keys()].filter((path) => left.has(topOf(path)) || (!cut && !there.has(path) && !unread.some((folder) => path.startsWith(folder))));
  return { puts, gone, limited, skipped };
}
