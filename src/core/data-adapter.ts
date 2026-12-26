// The one door to stored data. The UI only knows DataAdapter; Phase 1 adds a WorkerApiAdapter beside
// LocalMockAdapter and changes the line in main.tsx that picks one.
import { applyCommand, type Command, type CommandError } from './commands';
import { CURRENT_VERSION, migrate } from './migrate';
import type { AppData, MemoryEvent, ThemePreference } from './types';

export type StorageStatus =
  | { state: 'ok' }
  /** Saved data could not be read. It was copied aside and sample data was loaded. */
  | { state: 'recovered'; backupKey: string | null }
  /** Changes live in memory only and are lost when the app closes. */
  | { state: 'volatile'; reason: 'unavailable' | 'quota' };

export interface AdapterState {
  data: AppData;
  status: StorageStatus;
}

export type DispatchError = CommandError | { code: 'unavailable'; message: string };
export type DispatchResult = { ok: true; id?: string; events: MemoryEvent[] } | { ok: false; error: DispatchError };

export type AdapterListener = (state: AdapterState, events: MemoryEvent[]) => void;

export interface DataAdapter {
  load(): Promise<AdapterState>;
  dispatch(command: Command): Promise<DispatchResult>;
  /** Called after every change, including one made in another tab. Returns the unsubscribe function. */
  subscribe(listener: AdapterListener): () => void;
  /** Deletes saved data and starts again from the seed. */
  reset(): Promise<void>;
  /** Everything as the text of a backup file. */
  backup(): Promise<string>;
  /** Replaces everything with a backup file's contents. What was there is copied aside first. */
  restore(text: string): Promise<DispatchResult>;
}

export const STORAGE_KEY = 'memoria:data';
export const SCHEMA_VERSION = CURRENT_VERSION;

interface Stored {
  version: number;
  data: AppData;
}

export interface LocalMockOptions {
  seed: (now: Date) => AppData | Promise<AppData>;
  /** null when the browser refuses storage. */
  storage?: Storage | null;
  key?: string;
  now?: () => Date;
}

export function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    // Blocked cookies make reading the property itself throw.
    return null;
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** What each row of each list must carry for a screen to draw it without crashing, as field:typeof. */
const ROWS: Record<string, string> = {
  sleep: 'date:string hours:number quality:string',
  notes: 'id:string createdAt:string date:string own:string thoughts:array tags:array links:array handles:array',
  people: 'id:string name:string ring:string tags:array groups:array facts:array',
  events: 'id:string day:string kind:string refId:string',
  'body.exercises': 'id:string name:string primary:array secondary:array',
  'body.split': 'id:string weekday:number time:string type:string title:string exercises:array',
  'body.sessions': 'id:string date:string type:string title:string sets:array muscles:object intensity:string',
  'body.usuals': 'id:string name:string kcal:number proteinG:number',
  'body.meals': 'id:string date:string name:string kcal:number proteinG:number',
  'body.fuelDays': 'date:string targetKcal:number',
  'body.weekly': 'weekStart:string sets:object',
  'body.monthly': 'month:string heightCm:number weightKg:number morph:object',
  'rhythm.habits': 'id:string label:string autoTick:array history:array',
  'rhythm.resets': 'id:string at:string minutes:number',
  'focus.projects': 'id:string track:string name:string',
  'focus.tasks': 'id:string projectId:string title:string status:string',
  'focus.thesisMatrix': 'id:string rcaPercent:number ageDays:number specimen:number status:string',
  'focus.pointers': 'id:string title:string note:string',
  'mind.nodes': 'id:string kind:string label:string region:string pillar:string createdAt:string',
  'mind.edges': 'id:string source:string target:string kind:string',
  'core.devices': 'id:string name:string kind:string lastSeen:string',
  'core.vault': 'id:string area:string name:string files:number sizeKb:number updatedAt:string',
  'core.telemetry': 'id:string label:string value:number unit:string',
  'core.audit': 'id:string at:string actor:string action:string target:string allowed:boolean',
};

const hasFields = (row: unknown, fields: string) =>
  isObject(row) &&
  fields.split(' ').every((field) => {
    const [name = '', type] = field.split(':');
    const value = row[name];
    return type === 'array' ? Array.isArray(value) : type === 'object' ? isObject(value) : typeof value === type;
  });

/** A shape check, enough to keep a damaged or foreign value away from the UI. */
export function isAppData(value: unknown): value is AppData {
  if (!isObject(value)) return false;
  const at = (path: string) => path.split('.').reduce<unknown>((object, key) => (isObject(object) ? object[key] : undefined), value);
  return (
    hasFields(value.settings, 'theme:string heatAdjust:boolean heatIndexC:number restSeconds:number proteinTargetG:number') &&
    (value.priority === null || hasFields(value.priority, 'date:string title:string done:boolean')) &&
    hasFields(at('core.access'), 'read:boolean write:boolean') &&
    Object.entries(ROWS).every(([path, fields]) => {
      const list = at(path);
      return Array.isArray(list) && list.every((row) => hasFields(row, fields));
    })
  );
}

const serialize = (data: AppData): string => JSON.stringify({ version: SCHEMA_VERSION, data } satisfies Stored);

/** A saved value or a backup file, brought up to the current version. `from` is the version it was written in. */
function parseStored(raw: string): { data: AppData; from: number } | null {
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

/** The theme saved last, read before the app renders so it does not flash. */
export function peekTheme(storage = browserStorage()): ThemePreference {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    return (raw ? parseStored(raw)?.data.settings.theme : undefined) ?? 'system';
  } catch {
    return 'dark';
  }
}

export class LocalMockAdapter implements DataAdapter {
  private readonly seed: LocalMockOptions['seed'];
  private readonly storage: Storage | null;
  private readonly key: string;
  private readonly now: () => Date;
  private readonly listeners = new Set<AdapterListener>();
  private state: AdapterState | null = null;
  private lastRaw: string | null = null;
  /** A damaged value that has no copy yet. Nothing may overwrite it until it has one. */
  private uncopied: string | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private counter = 0;

  constructor({ seed, storage = browserStorage(), key = STORAGE_KEY, now = () => new Date() }: LocalMockOptions) {
    this.seed = seed;
    this.storage = storage;
    this.key = key;
    this.now = now;
    globalThis.addEventListener?.('storage', (event) => {
      if ((event as StorageEvent).key === this.key) void this.run(async () => { if (this.sync()) this.emit([]); });
    });
  }

  load(): Promise<AdapterState> {
    return this.run(() => this.current());
  }

  dispatch(command: Command): Promise<DispatchResult> {
    return this.run(async (): Promise<DispatchResult> => {
      await this.current();
      // Another tab may have written since we last read.
      this.sync();
      const state = this.state as AdapterState;
      const result = applyCommand(state.data, command, { now: this.now(), newId: (prefix) => this.newId(prefix) });
      if (!result.ok) return result;
      this.save(result.data, state.status.state === 'recovered' ? state.status : { state: 'ok' });
      this.emit(result.events);
      return { ok: true, events: result.events, ...(result.id ? { id: result.id } : {}) };
    });
  }

  subscribe(listener: AdapterListener): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  reset(): Promise<void> {
    return this.run(async () => {
      this.save(await this.seed(this.now()), { state: 'ok' });
      this.emit([]);
    });
  }

  backup(): Promise<string> {
    return this.run(async () => {
      await this.current();
      this.sync();
      return serialize((this.state as AdapterState).data);
    });
  }

  restore(text: string): Promise<DispatchResult> {
    return this.run(async (): Promise<DispatchResult> => {
      const parsed = parseStored(text);
      if (!parsed) return { ok: false, error: { code: 'invalid', message: isNewer(text) ? 'That backup is from a newer version of Memoria. Update the app first.' : 'That file is not a Memoria backup.' } };
      await this.current();
      this.sync();
      try {
        if (!this.storage) throw new Error('no storage');
        const held = serialize((this.state as AdapterState).data);
        this.storage.setItem(this.backupSlot(held), held);
      } catch {
        return { ok: false, error: { code: 'unavailable', message: 'There is no room to keep a copy of what is here now, so nothing was changed.' } };
      }
      this.save(parsed.data, { state: 'ok' });
      this.emit([]);
      return { ok: true, events: [] };
    });
  }

  private run<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private newId(prefix: string): string {
    this.counter += 1;
    return `${prefix}-${this.now().getTime().toString(36)}-${this.counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }

  private async current(): Promise<AdapterState> {
    if (this.state) return this.state;
    let raw: string | null = null;
    let readable = this.storage !== null;
    try {
      raw = this.storage?.getItem(this.key) ?? null;
    } catch {
      readable = false;
    }
    const parsed = raw === null ? null : parseStored(raw);
    if (parsed) {
      if (parsed.from === SCHEMA_VERSION) {
        this.lastRaw = raw;
        this.state = { data: parsed.data, status: { state: 'ok' } };
      } else {
        // The older value is kept beside the upgraded one, and stays in place if there is no room for both.
        this.uncopied = raw;
        this.save(parsed.data, { state: 'ok' });
      }
      return this.state!;
    }
    const seeded = await this.seed(this.now());
    if (!readable) {
      this.state = { data: seeded, status: { state: 'volatile', reason: 'unavailable' } };
      return this.state;
    }
    this.uncopied = raw;
    this.save(seeded, raw === null ? { state: 'ok' } : { state: 'recovered', backupKey: this.backupSlot(raw) });
    // save() has just set the state.
    return this.state!;
  }

  private save(data: AppData, status: StorageStatus): void {
    const raw = serialize(data);
    try {
      if (!this.storage) throw new Error('no storage');
      if (this.uncopied !== null) {
        this.storage.setItem(this.backupSlot(this.uncopied), this.uncopied);
        this.uncopied = null;
      }
      this.storage.setItem(this.key, raw);
      this.lastRaw = raw;
      this.state = { data, status };
    } catch {
      this.state = { data, status: { state: 'volatile', reason: this.storage ? 'quota' : 'unavailable' } };
    }
  }

  /** Where to copy a value aside: the first backup key that is free, so an earlier copy is never lost. */
  private backupSlot(value: string): string {
    let slot = `${this.key}:backup`;
    for (let n = 2; ; n += 1) {
      const held = this.storage?.getItem(slot) ?? null;
      if (held === null || held === value) return slot;
      slot = `${this.key}:backup:${n}`;
    }
  }

  /** Takes over what another tab saved. */
  private sync(): boolean {
    if (!this.state) return false;
    let raw: string | null;
    try {
      raw = this.storage?.getItem(this.key) ?? null;
    } catch {
      return false;
    }
    if (raw === null || raw === this.lastRaw) return false;
    // Unsaved changes in memory are not traded for the other tab's value.
    // Neither is a value from an older build still open in another tab, which would replace upgraded data.
    const parsed = this.state.status.state === 'volatile' ? null : parseStored(raw);
    if (!parsed || parsed.from !== SCHEMA_VERSION) {
      // What cannot be taken over is copied aside before the next save writes over it.
      this.uncopied = raw;
      return false;
    }
    this.lastRaw = raw;
    this.state = { data: parsed.data, status: this.state.status };
    return true;
  }

  private emit(events: MemoryEvent[]): void {
    if (this.state) for (const listener of this.listeners) listener(this.state, events);
  }
}
