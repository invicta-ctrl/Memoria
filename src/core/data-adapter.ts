// The one door to stored data. The UI only knows DataAdapter; Phase 1 adds a server beside DeviceAdapter, which
// keeps everything in the browser's database.
import type { applyCommand, Command, CommandContext, CommandError } from './commands';
import type { Aside, DeviceStore, KeptAside, Meta, Space, SyncRecord } from './device-store';
import { assemble, difference, type Layout, type StoredRow } from './rows';
import type { LocalSync } from './sync';
import type { AppData, MemoryEvent, ThemePreference } from './types';

export type StorageStatus =
  | { state: 'ok' }
  /** Saved data could not be read. It was copied aside and the app started empty. */
  | { state: 'recovered' }
  /** Changes live in memory only and are lost when the app closes. "newer" data is from a later version of the app. */
  | { state: 'volatile'; reason: 'unavailable' | 'quota' | 'newer' };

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
  /** Replaces saved data with what a new app starts with. */
  reset(): Promise<void>;
  /** Everything as the text of a backup file. */
  backup(): Promise<string>;
  /** Replaces everything with a backup file's contents. What was there is copied aside first. */
  restore(text: string): Promise<DispatchResult>;
  /** The kept copy of saved data that could not be read, as it was, or null. */
  damaged(): Promise<string | null>;
  /** Every kept copy, to read, to dismiss, and to keep again when a dismissal is undone. */
  copies(): Promise<KeptAside[]>;
  dropCopy(key: number): Promise<void>;
  keepCopy(aside: Aside): Promise<void>;
  /** How much room the saved data takes, and whether the browser promised to keep it. */
  space(): Promise<Space>;
  /** For the connection to the shared copy. */
  sync?: LocalSync;
}

/** Where everything was saved before it moved to the database. Read once, then left as it is until a later release. */
export const LEGACY_KEY = 'memoria:data';
/** Kept beside the database because the first paint cannot wait for it. */
export const THEME_KEY = 'memoria:theme';
/** The same as CURRENT_VERSION in migrate.ts, written here so that the upgrade steps stay out of the first load. */
export const SCHEMA_VERSION = 10;

export interface Stored {
  version: number;
  /** In a backup file: when it was made. */
  savedAt?: string;
  data: AppData;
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
  notes: 'id:string createdAt:string date:string blocks:array tags:array links:array handles:array',
  people: 'id:string name:string ring:string tags:array groups:array facts:array',
  topics: 'id:string name:string also:array createdAt:string',
  noteLinks: 'id:string noteId:string to:string state:string why:string at:string',
  events: 'id:string day:string kind:string refId:string',
  'body.exercises': 'id:string name:string primary:array secondary:array',
  'body.split': 'id:string weekday:number time:string type:string title:string exercises:array',
  'body.workouts': 'id:string name:string restSec:number items:array',
  'body.plan': 'id:string kind:string date:string',
  'body.sessions': 'id:string date:string type:string title:string sets:array muscles:object intensity:string',
  'body.usuals': 'id:string name:string kcal:number proteinG:number',
  'body.kitchen': 'id:string',
  'body.meals': 'id:string date:string name:string kcal:number proteinG:number',
  'body.fuelDays': 'date:string targetKcal:number',
  'body.weekly': 'weekStart:string sets:object',
  'body.monthly': 'month:string heightCm:number weightKg:number morph:object',
  'rhythm.habits': 'id:string label:string autoTick:array history:array',
  'rhythm.resets': 'id:string at:string minutes:number',
  'rhythm.logs': 'id:string habitId:string date:string',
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

export const LISTS = Object.keys(ROWS);

const SETTINGS = 'theme:string heatAdjust:boolean heatIndexC:number restSeconds:number proteinTargetG:number';
const PRIORITY = 'date:string title:string done:boolean';
const ACCESS = 'read:boolean write:boolean';
const hasBlocks = ({ blocks }: { blocks: unknown[] }) => blocks.length > 0 && blocks.every((block) => hasFields(block, 'id:string kind:string by:string text:string at:string'));

const hasFields = (row: unknown, fields: string) =>
  isObject(row) &&
  fields.split(' ').every((field) => {
    const [name = '', type] = field.split(':');
    const value = row[name];
    return type === 'array' ? Array.isArray(value) : type === 'object' ? isObject(value) : typeof value === type;
  });

/** Whether one shared row can be used, by the same rules as the whole of the data below. */
export function fitsRow(c: string, v: string): boolean {
  let row: unknown;
  try {
    row = JSON.parse(v);
  } catch {
    return false;
  }
  if (c === 'settings') return hasFields(row, SETTINGS);
  if (c === 'priority') return row === null || hasFields(row, PRIORITY);
  if (c === 'core.access') return hasFields(row, ACCESS);
  const fields = ROWS[c];
  // A list this app does not know is not read at all, so nothing in it can spoil anything.
  if (!fields) return true;
  if (!hasFields(row, fields)) return false;
  return c !== 'notes' || hasBlocks(row as { blocks: unknown[] });
}

/** A shape check, enough to keep a damaged or foreign value away from the UI. */
export function isAppData(value: unknown): value is AppData {
  if (!isObject(value)) return false;
  const at = (path: string) => path.split('.').reduce<unknown>((object, key) => (isObject(object) ? object[key] : undefined), value);
  return (
    hasFields(value.settings, SETTINGS) &&
    (value.priority === null || hasFields(value.priority, PRIORITY)) &&
    hasFields(at('core.access'), ACCESS) &&
    Object.entries(ROWS).every(([path, fields]) => {
      const list = at(path);
      return Array.isArray(list) && list.every((row) => hasFields(row, fields));
    }) &&
    (value.notes as { blocks: unknown[] }[]).every(hasBlocks)
  );
}

const serialize = (data: AppData, savedAt: string): string => JSON.stringify({ version: SCHEMA_VERSION, savedAt, data } satisfies Stored);

/** The theme saved last, read before the app renders so it does not flash. */
export function peekTheme(storage = browserStorage()): ThemePreference {
  try {
    const theme = storage?.getItem(THEME_KEY);
    if (theme === 'dark' || theme === 'light' || theme === 'system') return theme;
    const raw = storage?.getItem(LEGACY_KEY);
    let old: unknown;
    try {
      old = raw ? (JSON.parse(raw) as Stored).data.settings.theme : undefined;
    } catch {
      // A damaged value is set aside when the data opens.
    }
    return old === 'dark' || old === 'light' ? old : 'system';
  } catch {
    return 'dark';
  }
}

export interface DeviceOptions {
  store: DeviceStore;
  seed: (now: Date) => AppData | Promise<AppData>;
  /** The browser's small storage: the theme, and what was saved before the database. null when it is refused. */
  small?: Storage | null;
  now?: () => Date;
}

/** A command that ran, with what it was given, so that it can run again on what another tab saved. */
export interface Ran {
  command: Command;
  now: Date;
  ids: string[];
  /** On a synced device, the command as it waits to be sent; null for one that stays on the device. */
  waits?: Command | null;
}

/** What is known to be in the database. */
interface Saved {
  layout: Layout | null;
  meta: Meta;
  /** null while the device is not synced. */
  sync: SyncRecord | null;
}

const isFull = (error: unknown) => (error as { name?: string } | null)?.name === 'QuotaExceededError';
/** Half of what opening the app would load is the rules for changing things, so they load just after it. */
const loadRules = () => import('./commands').then((m) => m.applyCommand);
/** Upgrades and backups are read seldom, so their code loads then. */
const loadStored = () => import('./backup');
/** Only a synced device needs it, or one about to be. */
const loadSync = () => import('./sync');

/** Two tabs saving at once settle in a try or two. */
const TRIES = 8;

export class DeviceAdapter implements DataAdapter {
  private readonly store: DeviceStore;
  private readonly seed: DeviceOptions['seed'];
  private readonly small: Storage | null;
  private readonly now: () => Date;
  private readonly listeners = new Set<AdapterListener>();
  private state: AdapterState | null = null;
  /** null while the database cannot be used. Then nothing is written to it. */
  private saved: Saved | null = null;
  /** Ran, but not in the database yet. */
  private unsaved: Ran[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  private counter = 0;
  private asked = false;
  private rules: typeof applyCommand | null = null;
  private merge: typeof import('./sync') | null = null;
  /** A join under way: what it is made from, and what was done since, to run on its result. */
  private joining: { data: AppData; layout: Layout; rev: number; upto: number; ran: Ran[]; device: string } | null = null;
  /** Resets and restores, so that a round under way stops. */
  private resets = 0;

  constructor({ store, seed, small = browserStorage(), now = () => new Date() }: DeviceOptions) {
    this.store = store;
    this.seed = seed;
    this.small = small;
    this.now = now;
    store.watch(() => void this.run(() => this.follow()).catch(() => undefined));
  }

  load(): Promise<AdapterState> {
    return this.run(async () => {
      const state = await this.current();
      // Not waited for. A change that comes first waits for them itself.
      void this.ready().catch(() => undefined);
      return state;
    });
  }

  dispatch(command: Command): Promise<DispatchResult> {
    return this.run(async (): Promise<DispatchResult> => {
      let state = await this.current();
      try {
        await this.ready();
      } catch {
        return { ok: false, error: { code: 'unavailable', message: 'That could not be saved. Check the connection and try again.' } };
      }
      const ran: Ran = { command, now: this.now(), ids: [] };
      const first = this.apply(state.data, ran);
      if (!first.ok) return first;
      let result = first;
      let status: StorageStatus = state.status.state === 'volatile' ? state.status : { state: 'volatile', reason: 'unavailable' };

      try {
        for (let tries = 0; this.saved && tries < TRIES; tries += 1) {
          if (await this.write(result.data, [...this.unsaved, ran])) {
            // From the first change on there is something to lose.
            if (!this.asked) void this.store.protect().catch(() => undefined);
            this.asked = true;
            this.unsaved = [];
            this.set(result.data, state.status.state === 'recovered' ? state.status : { state: 'ok' });
            this.emit(result.events);
            return this.answer(result);
          }
          // Another tab saved first. What ran here runs again on top of that.
          state = await this.reload();
          await this.ready();
          const again = this.apply(state.data, ran);
          if (!again.ok) {
            this.emit([]);
            return again;
          }
          result = again;
        }
      } catch (error) {
        status = { state: 'volatile', reason: isFull(error) ? 'quota' : 'unavailable' };
      }
      this.unsaved.push(ran);
      this.set(result.data, status);
      this.emit(result.events);
      return this.answer(result);
    });
  }

  subscribe(listener: AdapterListener): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  reset(): Promise<void> {
    return this.run(async () => {
      await this.current();
      await this.replace(await this.seed(this.now()));
      this.emit([]);
    });
  }

  backup(): Promise<string> {
    return this.run(async () => {
      await this.current();
      await this.follow();
      return serialize(this.state!.data, this.now().toISOString());
    });
  }

  restore(text: string): Promise<DispatchResult> {
    return this.run(async (): Promise<DispatchResult> => {
      let parsed: ReturnType<typeof import('./backup').readBackup>;
      try {
        parsed = (await loadStored()).readBackup(text);
      } catch {
        return { ok: false, error: { code: 'unavailable', message: 'That could not be read. Check the connection and try again.' } };
      }
      if (!parsed.ok) return { ok: false, error: { code: 'invalid', message: parsed.message } };
      await this.current();
      await this.follow();
      try {
        await this.replace(parsed.data, this.aside('replaced', serialize(this.state!.data, this.now().toISOString())));
      } catch {
        return { ok: false, error: { code: 'unavailable', message: 'A copy of what is here now could not be kept, so nothing was changed.' } };
      }
      this.emit([]);
      return { ok: true, events: [] };
    });
  }

  copies = () => this.store.copies();
  dropCopy = (key: number) => this.store.dropCopy(key);
  keepCopy = ({ at, reason, text }: Aside) => this.store.setAside({ at, reason, text });

  damaged(): Promise<string | null> {
    return this.store.copies().then((all) => all.filter((a) => a.reason === 'unreadable').at(-1)?.text ?? null);
  }

  space(): Promise<Space> {
    return this.store.space();
  }

  readonly sync: LocalSync = {
    keep: (text) => this.run(async () => {
      const kept = await this.store.copies();
      if (!kept.some((a) => a.reason === 'upgraded' && a.text === text)) await this.store.setAside(this.aside('upgraded', text));
    }),
    count: () => this.run(async () => {
      await this.current();
      await this.follow();
      return this.saved?.sync?.outbox.length ?? 0;
    }),
    peek: () => this.run(async () => {
      await this.current();
      await this.follow();
      this.merge ??= await loadSync();
      await this.ready();
      if (!this.saved || this.unsaved.length) return null;
      const { layout, meta: { rev }, sync } = this.saved;
      const [data, resets] = [this.state!.data, this.resets];
      if (sync) return { data, layout: layout!, base: this.merge.stale(sync) ? null : this.merge.lay(layout!, sync.undo), record: sync, rev, device: sync.device, resets };
      // Until it is taken, a join is made from the same data, however often it has to be tried.
      if (this.joining?.upto !== rev) this.joining = { data, layout: layout!, rev, upto: rev, ran: [], device: crypto.randomUUID() };
      const join = this.joining;
      return { data: join.data, layout: join.layout, base: null, record: null, rev: join.rev, device: join.device, resets };
    }),
    retry: (c, id) => this.run(async () => {
      await this.current();
      await this.follow();
      if (!this.saved?.sync || this.unsaved.length) return;
      const { layout, meta: { rev }, sync } = this.saved;
      const meta = { version: SCHEMA_VERSION, rev: rev + 1 };
      const record: SyncRecord = {
        ...sync,
        rev: meta.rev,
        paused: sync.paused?.map((w) => (w.why && w.c === c && w.id === id ? { ...w, tries: 0 } : w)),
        unread: sync.unread?.map((u) => (u.c === c && String(u.p) === id ? { ...u, tries: 0 } : u)),
      };
      if (await this.store.save({ puts: [], gone: [], meta, expected: rev, sync: record })) this.saved = { layout, meta, sync: record };
    }),
    confirm: ({ device, seq, epoch, since, base, paused, unread }) => this.run(async () => {
      await this.current();
      await this.follow();
      if (!this.saved?.sync || this.saved.sync.device !== device || this.unsaved.length) return;
      const { layout, meta: { rev }, sync } = this.saved;
      const meta = { version: SCHEMA_VERSION, rev: rev + 1 };
      // Another tab may have got further meanwhile. Then only what was taken leaves the outbox.
      const further = !this.merge!.stale(sync) && sync.epoch === epoch && sync.since >= since;
      // What waits for its size is kept even so: a round that had nothing else to send ends where it began.
      const record = { ...sync, rev: meta.rev, outbox: sync.outbox.filter((w) => w.seq > seq), ...(paused ? { paused } : {}), ...(unread ? { unread } : {}), ...(further ? {} : { epoch, since, stale: false, undo: this.merge!.undoOf(base, layout!) }) };
      if (await this.store.save({ puts: [], gone: [], meta, expected: rev, sync: record })) this.saved = { layout, meta, sync: record };
    }),
    take: ({ rev, device, data, base, epoch, since, seq, outbox, paused, unread, aside }) => this.run(async () => {
      await this.current();
      await this.follow();
      const merge = this.merge!;
      if (!this.saved || this.unsaved.length) return false;
      const { layout: before, meta: { rev: now }, sync } = this.saved;
      let next = { data, outbox, seq, paused, lost: [] as unknown[] };
      if (now !== rev) {
        // Only a join goes on past a change: what was done meanwhile runs again on its result. Not when another tab
        // has joined meanwhile, whose result holds more than this one.
        const join = this.joining;
        const meanwhile = !sync ? (join?.rev === rev && join.upto === now ? join.ran : null) : sync.device === device && sync.epoch !== epoch ? sync.outbox.filter((w) => w.seq > seq) : null;
        if (aside?.reason !== 'joined' || !meanwhile) return false;
        next = merge.caughtUp(this.state!.data, base, meanwhile, seq, paused);
      }
      const { data: placed, layout } = merge.settle(base, next.data, before!, next.paused, unread);
      const meta = { version: SCHEMA_VERSION, rev: now + 1 };
      const record: SyncRecord = { device, epoch, since, rev: meta.rev, seq: next.seq, outbox: next.outbox, paused: next.paused, ...(unread ? { unread } : {}), undo: merge.undoOf(base, layout), ...merge.mark() };
      if (!(await this.store.save({ ...merge.between(before!, layout), meta, expected: now, sync: record, ...(aside ? { aside: this.aside(aside.reason, aside.text) } : {}) }))) return false;
      this.saved = { layout, meta, sync: record };
      this.joining = null;
      if (next.lost.length) await this.store.setAside(this.aside('conflict', JSON.stringify(next.lost))).catch(() => undefined);
      this.set(placed, { state: 'ok' });
      this.emit([]);
      return true;
    }),
  };

  private run<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private answer = (result: { events: MemoryEvent[]; id?: string }): DispatchResult => ({ ok: true, events: result.events, ...(result.id ? { id: result.id } : {}) });

  private async ready(): Promise<void> {
    this.rules ??= await loadRules();
    if (this.saved?.sync) this.merge ??= await loadSync();
  }

  /** The ids a command was given the first time are given again, so links to its records keep working. */
  private apply(data: AppData, ran: Ran) {
    let used = 0;
    const newId: CommandContext['newId'] = (prefix) => {
      used += 1;
      return (ran.ids[used - 1] ??= this.newId(prefix));
    };
    ran.waits = this.merge?.pin(ran.command, data, ran.now);
    // Nothing runs before ready().
    return this.rules!(data, ran.command, { now: ran.now, newId });
  }

  private newId(prefix: string): string {
    this.counter += 1;
    return `${prefix}-${this.now().getTime().toString(36)}-${this.counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }

  private aside = (reason: Aside['reason'], text: string): Aside => ({ at: this.now().toISOString(), reason, text });

  private set(data: AppData, status: StorageStatus): AdapterState {
    this.state = { data, status };
    try {
      if (status.state !== 'volatile' && this.small?.getItem(THEME_KEY) !== data.settings.theme) this.small?.setItem(THEME_KEY, data.settings.theme);
    } catch {
      // Only the first paint reads it.
    }
    return this.state;
  }

  /** Saves what changed, and on a synced device the commands that did it. False when another tab saved first. */
  private async write(data: AppData, ran: Ran[]): Promise<boolean> {
    const { layout: before, meta: { rev }, sync } = this.saved!;
    let { change, layout } = difference(before, data, LISTS);
    const meta = { version: SCHEMA_VERSION, rev: rev + 1 };
    let record: SyncRecord | null = sync;
    if (sync) {
      this.merge ??= await loadSync();
      ({ change, layout, record } = this.merge.written(before!, layout, change, sync, meta.rev, ran));
    }
    const wrote = await this.store.save({ ...change, meta, expected: rev, clear: !before, ...(record ? { sync: record } : {}) });
    if (wrote) {
      this.saved = { layout, meta, sync: record };
      if (!record && this.joining?.upto === rev) {
        this.joining.upto = meta.rev;
        this.joining.ran.push(...ran);
      }
    }
    return wrote;
  }

  /** Puts `data` in place of everything, whatever is there. */
  private async replace(data: AppData, aside?: Aside): Promise<void> {
    const { change, layout } = difference(null, data, LISTS);
    const meta = { version: SCHEMA_VERSION, rev: ((await this.store.meta())?.rev ?? 0) + 1 };
    // Sync goes off in the same step: what is put here must not reach the other devices by itself.
    await this.store.save({ ...change, meta, clear: true, sync: null, ...(aside ? { aside } : {}) });
    this.saved = { layout, meta, sync: null };
    this.unsaved = [];
    this.joining = null;
    this.resets += 1;
    this.set(data, { state: 'ok' });
  }

  private async current(): Promise<AdapterState> {
    return this.state ?? (await this.open());
  }

  /** Reads the database, moving in or upgrading what an earlier version saved. */
  private async open(): Promise<AdapterState> {
    for (let tries = 0; tries < TRIES; tries += 1) {
      let held: { meta: Meta | null; rows: StoredRow[]; sync: SyncRecord | null };
      try {
        held = await this.store.read();
      } catch {
        // No database. What was saved before it is shown, and nothing is written over it.
        const old = this.legacy();
        const parsed = old === null ? null : (await loadStored()).parseStored(old);
        return this.set(parsed?.data ?? (await this.seed(this.now())), { state: 'volatile', reason: 'unavailable' });
      }
      const state = await (held.meta?.version ? this.adopt(held.meta, held.rows, held.sync) : this.moveIn(held.meta?.rev ?? 0));
      if (state) return state;
    }
    this.saved = null;
    return this.set(await this.seed(this.now()), { state: 'volatile', reason: 'unavailable' });
  }

  /** Takes over what the database holds. null when another tab changed it meanwhile. */
  private async adopt(meta: Meta, rows: StoredRow[], kept: SyncRecord | null): Promise<AdapterState | null> {
    // Saved with another revision, an older app has written since, and what the shared copy held is not known.
    const sync = kept?.rev === meta.rev ? kept : null;
    if (meta.version > SCHEMA_VERSION) {
      this.saved = null;
      return this.set(await this.seed(this.now()), { state: 'volatile', reason: 'newer' });
    }
    const { data: raw, layout } = assemble(rows, LISTS);
    let data: AppData | null = null;
    // Loaded outside the try: code that did not arrive must not make good data look damaged.
    const migrate = meta.version === SCHEMA_VERSION ? null : (await loadStored()).migrate;
    try {
      const upgraded = migrate ? migrate(meta.version, raw as AppData) : (raw as AppData);
      if (upgraded && isAppData(upgraded)) data = upgraded;
    } catch {
      // Damaged, as below.
    }
    if (data && meta.version === SCHEMA_VERSION) {
      this.saved = { layout, meta, sync };
      return this.set(data, { state: 'ok' });
    }
    const aside = this.aside(data ? 'upgraded' : 'unreadable', JSON.stringify({ version: meta.version, data: raw }));
    return this.fill(data ?? (await this.seed(this.now())), meta.rev, data ? { state: 'ok' } : { state: 'recovered' }, aside, sync);
  }

  /** An empty database: what was saved before it moves in, is read back and compared, and only then counts. */
  private async moveIn(rev: number): Promise<AdapterState | null> {
    const raw = this.legacy();
    if (raw === null) return this.fill(await this.seed(this.now()), rev, { state: 'ok' });
    const parsed = (await loadStored()).parseStored(raw);
    if (!parsed) return this.fill(await this.seed(this.now()), rev, { state: 'recovered' }, this.aside('unreadable', raw));

    const { change, layout } = difference(null, parsed.data, LISTS);
    const moving = { version: 0, rev: rev + 1 };
    try {
      if (!(await this.store.save({ ...change, meta: moving, expected: rev, clear: true }))) return null;
      const back = await this.store.read();
      if (back.meta?.rev !== moving.rev) return null;
      if (back.rows.length !== change.puts.length || JSON.stringify(assemble(back.rows, LISTS).data) !== JSON.stringify(assemble(change.puts, LISTS).data)) throw new Error('What was read back differs.');
      const meta = { version: SCHEMA_VERSION, rev: moving.rev + 1 };
      if (!(await this.store.save({ puts: [], gone: [], meta, expected: moving.rev }))) return null;
      this.saved = { layout, meta, sync: null };
      return this.set(parsed.data, { state: 'ok' });
    } catch (error) {
      // The old copy is untouched, and the next opening tries again.
      this.saved = null;
      return this.set(parsed.data, { state: 'volatile', reason: isFull(error) ? 'quota' : 'unavailable' });
    }
  }

  private async fill(data: AppData, rev: number, status: StorageStatus, aside?: Aside, sync?: SyncRecord | null): Promise<AdapterState | null> {
    const { change, layout } = difference(null, data, LISTS);
    const meta = { version: SCHEMA_VERSION, rev: rev + 1 };
    // The rows are new but the outbox still waits: everything is taken again, and the outbox runs on that.
    const record = sync ? { ...sync, rev: meta.rev, since: 0, undo: [], stale: true } : null;
    try {
      if (!(await this.store.save({ ...change, meta, expected: rev, clear: true, ...(aside ? { aside } : {}), ...(record ? { sync: record } : {}) }))) return null;
      this.saved = { layout, meta, sync: record };
      return this.set(data, status);
    } catch (error) {
      this.saved = null;
      return this.set(data, { state: 'volatile', reason: isFull(error) ? 'quota' : 'unavailable' });
    }
  }

  private legacy(): string | null {
    try {
      return this.small?.getItem(LEGACY_KEY) ?? null;
    } catch {
      return null;
    }
  }

  /** Takes over what another tab saved, with what is unsaved here on top. */
  private async reload(): Promise<AdapterState> {
    const mine = this.state;
    this.state = null;
    const theirs = await this.open();
    if (!this.unsaved.length) return theirs;
    let { data } = theirs;
    let refused = false;
    for (const ran of this.unsaved) {
      const result = this.apply(data, ran);
      if (result.ok) data = result.data;
      else refused = true;
    }
    // A change that no longer fits is not dropped without a trace.
    if (refused && mine) await this.store.setAside(this.aside('conflict', serialize(mine.data, this.now().toISOString()))).catch(() => undefined);
    return this.set(data, theirs.status);
  }

  /** Looks whether another tab saved, and shows it. Unsaved changes wait for the next save, which brings both together. */
  private async follow(): Promise<void> {
    if (!this.state || !this.saved || this.unsaved.length) return;
    const meta = await this.store.meta().catch(() => null);
    if (!meta || meta.rev === this.saved.meta.rev) return;
    await this.reload();
    this.emit([]);
  }

  private emit(events: MemoryEvent[]): void {
    if (this.state) for (const listener of this.listeners) listener(this.state, events);
  }
}
