// Reading what was saved: the old small-storage value or a backup file, brought up to the current version. It
// loads only when there is something to upgrade or read, and brings the upgrade steps with it.
import { isAppData, SCHEMA_VERSION, type Stored } from './data-adapter';
import { migrate, takesOut } from './migrate';
import type { AppData } from './types';

export { migrate };

/** `from` is the version it was written in. */
export function parseStored(raw: string): { data: AppData; from: number } | null {
  try {
    const stored = JSON.parse(raw) as Stored;
    const data = migrate(stored.version, stored.data);
    return data && isAppData(data) ? { data, from: stored.version } : null;
  } catch {
    return null;
  }
}

const isNewer = (raw: string): boolean => {
  try {
    return (JSON.parse(raw) as Stored).version > SCHEMA_VERSION;
  } catch {
    return false;
  }
};

/** What a backup file holds, without restoring it, or why it cannot be. `loses`: a restore leaves some of it out. */
export function readBackup(text: string): { ok: true; data: AppData; savedAt: string | null; loses: boolean } | { ok: false; message: string } {
  const parsed = parseStored(text);
  if (!parsed) return { ok: false, message: isNewer(text) ? 'That backup is from a newer version of Memoria. Update the app first.' : 'That file is not a Memoria backup.' };
  const { savedAt, data } = JSON.parse(text) as Stored;
  return { ok: true, data: parsed.data, savedAt: typeof savedAt === 'string' && !Number.isNaN(Date.parse(savedAt)) ? savedAt : null, loses: takesOut(parsed.from, data) };
}
