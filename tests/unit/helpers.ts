import { applyCommand, type Command, type CommandResult } from '../../src/core/commands';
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
