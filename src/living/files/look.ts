// One look at a connected folder. Only reading is named here: the handle types have no way to write.
import { clean, decodeText, isKeptOut, isTextName, MAX_BYTES, MAX_FILE, MAX_FILES } from './rules';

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

const denied = (error: unknown) => error instanceof Error && (error.name === 'NotAllowedError' || error.name === 'SecurityError');

/** Bytes to what is kept, whether from a folder or an import. */
export function readBytes(source: string, path: string, size: number, modified: number, bytes: ArrayBuffer): FileText {
  const raw = decodeText(bytes);
  if (raw === null) return { source, path, size, modified, text: null };
  const { text, date } = clean(raw);
  return { source, path, size, modified, text, ...(date ? { date } : {}) };
}

/**
 * What differs from `before`. A file counts as gone only when the folder was walked and it was not there, or when it
 * may no longer be read. Throws when the folder cannot be read, and then nothing has changed.
 */
export async function look(source: string, root: FolderHandle, before: Map<string, FileText>): Promise<Looked> {
  const found: { path: string; handle: FileHandle }[] = [];
  const unread: string[] = [];
  let entries = 0;
  let cut = false;
  let skipped = 0;

  async function walk(folder: FolderHandle, prefix: string, above: FolderHandle[]): Promise<void> {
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
      // A shortcut back to a folder above would go round for ever.
      let loops = false;
      for (const up of [...above, folder]) loops ||= Boolean(await up.isSameEntry?.(entry));
      if (loops) continue;
      try {
        await walk(entry, `${path}/`, [...above, folder]);
      } catch (error) {
        if (denied(error)) throw error;
        unread.push(`${path}/`);
      }
    }
  }
  await walk(root, '', []);

  // Files already read go first, so that a limit never pushes one of them out.
  found.sort((a, b) => Number(before.has(b.path)) - Number(before.has(a.path)) || (a.path < b.path ? -1 : 1));
  const puts: FileText[] = [];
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
      keep(read);
    } catch (error) {
      if (denied(error)) throw error;
      keep(old);
    }
  }
  const gone = cut ? [] : [...before.keys()].filter((path) => !there.has(path) && !unread.some((folder) => path.startsWith(folder)));
  return { puts, gone, limited, skipped };
}
