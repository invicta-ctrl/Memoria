// AppData as single records, so a save writes what changed and not everything. Each list row is stored under its
// list and a position; a new row takes a position between its neighbors, and the others keep theirs.
import type { AppData } from './types';

export interface StoredRow {
  /** The list, such as "body.meals", or a single value, such as "settings". */
  c: string;
  p: number;
  v: unknown;
}

export interface Change {
  puts: StoredRow[];
  gone: [string, number][];
}

/** Where each row of each list was saved. */
export type Layout = Record<string, { list: unknown[]; at: number[] }>;

export const SINGLES = ['settings', 'priority', 'core.access'];

type Tree = Record<string, unknown>;
const read = (data: unknown, path: string): unknown => path.split('.').reduce<unknown>((o, key) => (o as Tree | undefined)?.[key], data);
const put = (data: Tree, path: string, value: unknown) => {
  const keys = path.split('.');
  const last = keys.pop()!;
  const parent = keys.reduce<Tree>((o, key) => (o[key] ??= {}) as Tree, data);
  parent[last] = value;
};

/** What tells one row of a list from another. */
export const identity = (row: unknown): unknown => {
  const r = (row ?? {}) as Tree;
  return r.id ?? r.date ?? r.weekStart ?? r.month;
};

/** Positions for a list, keeping those of the rows that were there. */
function place(before: { list: unknown[]; at: number[] }, list: unknown[]): number[] {
  const same = new Map(before.list.map((row, i) => [row, before.at[i]!]));
  const kept = new Set(list);
  // An edited row is a new object with the same id, and stays where it was.
  const edited = new Map(before.list.flatMap((row, i) => (kept.has(row) ? [] : [[identity(row), before.at[i]!] as const])));
  const at: (number | undefined)[] = list.map((row) => {
    const known = same.get(row);
    if (known !== undefined) return known;
    const id = identity(row);
    const was = edited.get(id);
    edited.delete(id);
    return was;
  });
  for (let i = 0; i < at.length; i += 1) {
    if (at[i] !== undefined) continue;
    let end = i;
    while (end < at.length && at[end] === undefined) end += 1;
    const [left, right, count] = [at[i - 1], at[end], end - i];
    for (let k = 0; k < count; k += 1) {
      at[i + k] = left === undefined ? (right === undefined ? k : right - count + k) : right === undefined ? left + 1 + k : left + ((right - left) * (k + 1)) / (count + 1);
    }
  }
  const placed = at as number[];
  // A list in another order, or no room left between two neighbors.
  return placed.every((p, i) => i === 0 || p > placed[i - 1]!) ? placed : list.map((_, i) => i);
}

/** What to write to bring the saved rows from `before` to `data`. Without `before`, everything. */
export function difference(before: Layout | null, data: AppData, lists: string[]): { change: Change; layout: Layout } {
  const change: Change = { puts: [], gone: [] };
  const layout: Layout = {};
  for (const c of [...lists, ...SINGLES]) {
    const value = read(data, c);
    const list = lists.includes(c) ? (value as unknown[]) : [value];
    const old = before?.[c] ?? { list: [], at: [] };
    if (list === old.list) {
      layout[c] = old;
      continue;
    }
    const at = place(old, list);
    const saved = new Map(old.at.map((p, i) => [p, old.list[i]]));
    list.forEach((v, i) => { if (!saved.has(at[i]!) || saved.get(at[i]!) !== v) change.puts.push({ c, p: at[i]!, v }); });
    const now = new Set(at);
    for (const p of old.at) if (!now.has(p)) change.gone.push([c, p]);
    layout[c] = { list, at };
  }
  return { change, layout };
}

/** The rows, in order of list and position, as one value. It is not checked here. */
export function assemble(rows: StoredRow[], lists: string[]): { data: unknown; layout: Layout } {
  const layout: Layout = Object.fromEntries([...lists, ...SINGLES].map((c) => [c, { list: [], at: [] }]));
  for (const { c, p, v } of rows) {
    layout[c]?.list.push(v);
    layout[c]?.at.push(p);
  }
  const data: Tree = {};
  for (const c of lists) put(data, c, layout[c]!.list);
  for (const c of SINGLES) put(data, c, layout[c]!.list[0]);
  return { data, layout };
}
