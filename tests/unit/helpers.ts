import type { Store } from '../../worker/owner';
import { vi } from 'vitest';
import type { Sql } from '../../worker/sync';
import { applyCommand, type Command, type CommandResult } from '../../src/core/commands';
import type { Aside, DeviceStore, Meta, Save, SyncRecord } from '../../src/core/device-store';
import type { StoredRow } from '../../src/core/rows';
import { createSeed } from '../../src/core/seed-data';
import type { AppData } from '../../src/core/types';

/** A Wednesday at noon, local time. */
export const NOW = new Date(2026, 2, 11, 12);
export const TODAY = '2026-03-11';

let ids = 0;
export const run = (data: AppData, command: Command, now = NOW): CommandResult => applyCommand(data, command, { now, newId: (prefix) => `${prefix}-t${(ids += 1)}` });

export function apply(data: AppData, command: Command, now = NOW): AppData {
  const result = run(data, command, now);
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
}

export const seed = (now = NOW) => createSeed(now);

export class MemoryStorage implements Storage {
  private readonly map = new Map<string, string>();
  quota = false;
  get length() { return this.map.size; }
  clear() { this.map.clear(); }
  getItem(key: string) { return this.map.get(key) ?? null; }
  key(index: number) { return [...this.map.keys()][index] ?? null; }
  removeItem(key: string) { this.map.delete(key); }
  setItem(key: string, value: string) {
    if (this.quota) throw new DOMException('full', 'QuotaExceededError');
    this.map.set(key, value);
  }
}

interface Database {
  exec(query: string): void;
  prepare(query: string): { all(...values: (string | number | null)[]): unknown[] };
}
// Imported this way because the app's type check does not know Node's modules.
const { DatabaseSync } = await vi.importActual<{ DatabaseSync: new (path: string) => Database }>('node:sqlite');

/** The Durable Object's small storage, as worker/owner.ts needs it. */
export function memory(): Store & { map: Map<string, unknown> } {
  const map = new Map<string, unknown>();
  return {
    map,
    get: <T>(key: string) => map.get(key) as T | undefined,
    put: (key, value) => void map.set(key, value),
    delete: (key) => map.delete(key),
    list: <T>({ prefix }: { prefix: string }) => [...map].filter(([key]) => key.startsWith(prefix)) as [string, T][],
  };
}

/** The SQLite of the Durable Object, as Node's own: what worker/sync.ts needs of it. */
export function sqlite(): Sql {
  const db = new DatabaseSync(':memory:');
  const made = new Map<string, ReturnType<Database['prepare']>>();
  return {
    all: (query, ...values) => {
      let statement = made.get(query);
      if (!statement) made.set(query, (statement = db.prepare(query)));
      return statement.all(...values) as Record<string, unknown>[];
    },
    atomic: (work) => {
      db.exec('BEGIN');
      try {
        const result = work();
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

/** The database, in memory and just as strict: rows are copied in and out, and a save is all or nothing. */
export class MemoryStore implements DeviceStore {
  rows = new Map<string, StoredRow>();
  now: Meta | null = null;
  asides: Aside[] = [];
  sync: SyncRecord | null = null;
  /** Rows written by each save. */
  wrote: number[] = [];
  quota = false;
  broken = false;
  private readonly listeners: (() => void)[] = [];

  private ready() {
    if (this.broken) throw new Error('no database');
  }
  private room() {
    this.ready();
    if (this.quota) throw new DOMException('full', 'QuotaExceededError');
  }
  async read() {
    this.ready();
    const rows = structuredClone([...this.rows.values()]).sort((a, b) => (a.c === b.c ? a.p - b.p : a.c < b.c ? -1 : 1));
    return { meta: this.now, rows, sync: structuredClone(this.sync) };
  }
  async meta() {
    this.ready();
    return this.now;
  }
  async save({ puts, gone, meta, expected, clear, aside, sync }: Save) {
    this.room();
    if (expected !== undefined && (this.now?.rev ?? 0) !== expected) return false;
    if (clear) this.rows.clear();
    for (const [c, p] of gone) this.rows.delete(`${c}|${p}`);
    for (const row of structuredClone(puts)) this.rows.set(`${row.c}|${row.p}`, row);
    if (aside) this.asides.push(aside);
    if (sync !== undefined) this.sync = structuredClone(sync);
    this.now = meta;
    this.wrote.push(puts.length);
    return true;
  }
  async setAside(aside: Aside) {
    this.room();
    this.asides.push(aside);
  }
  /** A copy's key is its place in the list. */
  async copies() {
    this.ready();
    return this.asides.map((aside, key) => ({ ...aside, key }));
  }
  async dropCopy(key: number) {
    this.ready();
    this.asides.splice(key, 1);
  }
  protectedOnce = 0;
  async protect() {
    this.protectedOnce += 1;
  }
  async space() {
    return { usedBytes: 2_400_000, kept: this.protectedOnce > 0 };
  }
  watch(listener: () => void) {
    this.listeners.push(listener);
  }
  /** What a message from another tab does. */
  tell() {
    for (const listener of this.listeners) listener();
  }
}
