// What this device learned from use: which notes are opened together, and which suggested topics were turned down.
// Small, on this device only, and beside the app's data like the drafts are: a hint for the order of a list, never a record.
import { browserStorage } from './data-adapter';

export const LEARNED_KEY = 'memoria:learned';

const DAY_MS = 86_400_000;
/** Opening two notes in one sitting moves their bond this much of the way to 1. */
const STEP = 0.15;
/** What is left after a day without use: half in about five weeks. Worked out when read, so nothing runs in the background. */
const KEPT_PER_DAY = 0.98;
/** Shown from the second time. One visit is chance. */
const SHOWN = 0.25;
const MAX_BONDS = 300;
const MAX_HIDDEN = 20;
const SITTING_MS = 30 * 60_000;
const SITTING_NOTES = 4;

type Bond = [a: string, b: string, weight: number, at: number];
interface Learned { bonds: Bond[]; hidden: string[][] }

const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.every((id) => typeof id === 'string');
const isBond = (v: unknown): v is Bond => Array.isArray(v) && v.length === 4 && typeof v[0] === 'string' && typeof v[1] === 'string' && Number.isFinite(v[2]) && Number.isFinite(v[3]);

function read(): Learned {
  try {
    const value = JSON.parse(browserStorage()?.getItem(LEARNED_KEY) ?? '{}') as Partial<Record<keyof Learned, unknown>> | null;
    return {
      bonds: Array.isArray(value?.bonds) ? value.bonds.filter(isBond) : [],
      hidden: Array.isArray(value?.hidden) ? value.hidden.filter(isIds) : [],
    };
  } catch {
    return { bonds: [], hidden: [] };
  }
}

function write(next: Learned): void {
  try {
    browserStorage()?.setItem(LEARNED_KEY, JSON.stringify(next));
  } catch {
    // Storage is full or blocked: nothing is learned, and nothing else changes.
  }
}

const left = ([, , weight, at]: Bond, now: number) => weight * KEPT_PER_DAY ** (Math.max(0, now - at) / DAY_MS);

let sitting: { id: string; at: number }[] = [];

/** A note was opened: it is tied to the few opened just before it. */
export function noteOpened(id: string, now = Date.now()): void {
  if (sitting.at(-1)?.id === id) return;
  const before = sitting.filter((o) => o.id !== id && now - o.at < SITTING_MS);
  sitting = [...before, { id, at: now }].slice(-SITTING_NOTES);
  if (!before.length) return;
  const { bonds, hidden } = read();
  const pairs = new Map(bonds.map((bond) => [`${bond[0]} ${bond[1]}`, bond]));
  const used: Bond[] = [];
  for (const other of before) {
    const [a, b] = [id, other.id].sort() as [string, string];
    const old = pairs.get(`${a} ${b}`);
    const kept = old ? left(old, now) : 0;
    pairs.delete(`${a} ${b}`);
    used.push([a, b, kept + STEP * (1 - kept), now]);
  }
  // The pairs just used stay whatever their strength, or a new one could never grow once the list is full.
  write({ bonds: [...used, ...[...pairs.values()].sort((x, y) => left(y, now) - left(x, now))].slice(0, MAX_BONDS), hidden });
}

/** The notes most often opened with this one, the strongest first. */
export function openedWith(id: string, now = Date.now()): string[] {
  return read().bonds
    .filter((bond) => (bond[0] === id || bond[1] === id) && left(bond, now) >= SHOWN)
    .sort((x, y) => left(y, now) - left(x, now))
    .map(([a, b]) => (a === id ? b : a));
}

/** A suggested topic was turned down. It stays away while at least half of its notes are the same. */
export function hideGroup(noteIds: string[]): void {
  const { bonds, hidden } = read();
  write({ bonds, hidden: [...hidden, noteIds].slice(-MAX_HIDDEN) });
}

export function showGroupAgain(noteIds: string[]): void {
  const { bonds, hidden } = read();
  const key = noteIds.join();
  write({ bonds, hidden: hidden.filter((ids) => ids.join() !== key) });
}

export function isHidden(noteIds: string[]): boolean {
  return read().hidden.some((ids) => {
    const set = new Set(ids);
    return noteIds.filter((id) => set.has(id)).length * 2 >= noteIds.length;
  });
}

/** After a reset or a restore, when the notes are other notes. */
export function forgetLearned(): void {
  sitting = [];
  try {
    browserStorage()?.removeItem(LEARNED_KEY);
  } catch {
    // Nothing was kept either.
  }
}
