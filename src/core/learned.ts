// What this device learned from use: which notes are opened together, and which suggested topics were turned down.
// Small, on this device only, and beside the app's data like the drafts are: a hint for the order of a list, never a record.
import { browserStorage } from './data-adapter';

export const LEARNED_KEY = 'memoria:learned';

const DAY_MS = 86_400_000;
/** Opening two notes in one sitting moves their bond this much of the way to 1. */
const STEP = 0.15;
/** What is left after a day without use: half in about five weeks. Worked out when read, so nothing runs in the background. */
const KEPT_PER_DAY = 0.98;
/** A pair grows again only after this long, so that a redraw or going back and forth counts as the one visit it is. */
const MOMENT_MS = 5 * 60_000;
/** A link is shown once it has grown twice (once is chance), while it was last used within this long or is still this
 * strong. Not by strength alone: a busy note's links are each trimmed small. */
const RECENT_MS = 34 * 86_400_000;
const STRONG = 0.25;
const MAX_BONDS = 300;
/** A note keeps this many learned links, and their strengths add up to this at most, so that a few busy notes do not
 * drown the rest and a new habit gently trims the old. */
const PER_NOTE = 32;
const TOTAL = 4;
const MAX_HIDDEN = 20;
const SITTING_MS = 30 * 60_000;
const SITTING_NOTES = 4;

/** `times`: how often it has grown. */
type Bond = [a: string, b: string, weight: number, at: number, times: number];
interface Learned { bonds: Bond[]; hidden: string[][] }

const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.every((id) => typeof id === 'string');
const isBond = (v: unknown): v is Bond => Array.isArray(v) && (v.length === 4 || v.length === 5) && typeof v[0] === 'string' && typeof v[1] === 'string' && v.slice(2).every(Number.isFinite);
/** A bond kept before its times were counted: one that was shown then had grown twice. */
const counted = (bond: Bond): Bond => (bond.length === 5 ? bond : [bond[0], bond[1], bond[2], bond[3], bond[2] >= STRONG ? 2 : 1]);

function read(): Learned {
  try {
    const value = JSON.parse(browserStorage()?.getItem(LEARNED_KEY) ?? '{}') as Partial<Record<keyof Learned, unknown>> | null;
    return {
      bonds: Array.isArray(value?.bonds) ? value.bonds.filter(isBond).map(counted) : [],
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

const sum = (bonds: Bond[], now: number) => bonds.reduce((total, bond) => total + left(bond, now), 0);

/** Holds the notes of one visit within their number of links and their total. `bonds` has the pairs just used first,
 * then the rest, strongest first: those past the number go, and what is over the total comes off the ones not just
 * used. Every note is measured against the same list, so their order changes nothing. */
function bounded(bonds: Bond[], ids: readonly string[], used: ReadonlySet<Bond>, now: number): Bond[] {
  const kept = new Map<Bond, number>();
  const dropped = new Set<Bond>();
  for (const id of ids) {
    const mine = bonds.filter((bond) => bond[0] === id || bond[1] === id);
    for (const bond of mine.slice(PER_NOTE)) dropped.add(bond);
    const older = mine.slice(0, PER_NOTE).filter((bond) => !used.has(bond));
    const spare = TOTAL - sum(mine.filter((bond) => used.has(bond)), now);
    const share = Math.min(1, Math.max(0, spare) / (sum(older, now) || 1));
    for (const bond of older) kept.set(bond, Math.min(kept.get(bond) ?? 1, share));
  }
  return bonds.flatMap((bond): Bond[] => {
    if (dropped.has(bond)) return [];
    const share = kept.get(bond) ?? 1;
    return [share < 1 ? [bond[0], bond[1], bond[2] * share, bond[3], bond[4]] : bond];
  });
}

let sitting: { id: string; at: number }[] = [];

/** A note was opened: it is tied to the few opened just before it. */
export function noteOpened(id: string, now = Date.now()): void {
  if (sitting.at(-1)?.id === id) return;
  // Either way in time, so that a clock set back ties nothing to a visit from later.
  const before = sitting.filter((o) => o.id !== id && Math.abs(now - o.at) < SITTING_MS);
  sitting = [...before, { id, at: now }].slice(-SITTING_NOTES);
  if (!before.length) return;
  const { bonds, hidden } = read();
  const pairs = new Map(bonds.map((bond) => [`${bond[0]} ${bond[1]}`, bond]));
  const used: Bond[] = [];
  for (const other of before) {
    const [a, b] = [id, other.id].sort() as [string, string];
    const old = pairs.get(`${a} ${b}`);
    pairs.delete(`${a} ${b}`);
    // Not twice in one moment, and not while its last time is still to come: the clock has been set back.
    if (old && now - old[3] < MOMENT_MS) used.push(old);
    else {
      const kept = old ? left(old, now) : 0;
      used.push([a, b, kept + STEP * (1 - kept), now, (old?.[4] ?? 0) + 1]);
    }
  }
  // The pairs just used stay whatever their strength, or a new one could never grow once the list is full.
  const all = [...used, ...[...pairs.values()].sort((x, y) => left(y, now) - left(x, now))];
  write({ bonds: bounded(all, [id, ...before.map((o) => o.id)], new Set(used), now).slice(0, MAX_BONDS), hidden });
}

/** The notes most often opened with this one, the strongest first. */
export function openedWith(id: string, now = Date.now()): string[] {
  return read().bonds
    .filter((bond) => (bond[0] === id || bond[1] === id) && bond[4] >= 2 && (now - bond[3] <= RECENT_MS || left(bond, now) >= STRONG))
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
