// The open lift session: what it holds and what each press does to it. Pure; the screen keeps it as a draft on the device.
import type { AppData, SetLog } from '../../core/types';
import { inLimit, LIMITS } from '../../core/workouts';

export const SESSION_DRAFT = 'body:session';
const LEFT_OPEN_MS = 4 * 60 * 60 * 1000;

export interface LiftSet {
  reps?: number;
  /** Only for a set by time, which has no reps. */
  seconds?: number;
  loadKg?: number;
  /** When it was ticked. */
  at?: number;
}

export interface LiftItem {
  key: string;
  exerciseId: string;
  restSec: number;
  sets: LiftSet[];
}

export interface Lift {
  /** The id in the address it was started from. */
  startId: string;
  splitId?: string;
  workoutId?: string;
  title: string;
  startedAt: number;
  /** When Finish brought up the finish screen. */
  endedAt?: number;
  /** The exercise and set on screen. */
  item: number;
  set: number;
  /** When the rest, or a set by time, is over. */
  rest?: number;
  work?: number;
  effort?: number;
  note?: string;
  /** What the workout said when it was last read, to see that it was edited. */
  from: string;
  items: LiftItem[];
}

export type Place = Pick<Lift, 'item' | 'set'>;

interface WrittenItem {
  key: string;
  exerciseId: string;
  restSec: number;
  sets: number;
  reps?: number;
  seconds?: number;
  loadKg?: number;
}

export interface Written {
  startId: string;
  splitId?: string;
  workoutId?: string;
  title: string;
  items: WrittenItem[];
}

/** The id of a lift that starts from nothing. Exercises are added as it goes. */
export const FREE = 'free';
/** What marks an exercise added during the session, which no edit of the workout takes away. */
const ADDED = '+';

/** The lift that a row of the weekly split or a saved workout asks for. undefined when the id is neither. */
export function written(data: AppData, id: string): Written | undefined {
  if (id === FREE) return { startId: FREE, title: 'Lift', items: [] };
  const row = data.body.split.find((s) => s.id === id);
  if (row && row.type !== 'lift') return undefined;
  const workoutId = row ? row.workoutId : id;
  const workout = data.body.workouts.find((w) => w.id === workoutId);
  const rest = (own?: number) => own ?? workout?.restSec ?? data.settings.restSeconds;
  const seen = new Map<string, number>();
  const items: WrittenItem[] = workout
    ? workout.items.map(({ id: key, exerciseId, sets, reps, seconds, loadKg, restSec }) => ({ key, exerciseId, restSec: rest(restSec), sets, reps, seconds, loadKg }))
    : (row?.exercises ?? []).map(({ exerciseId, sets, reps, seconds, loadKg, restSec }) => {
        seen.set(exerciseId, (seen.get(exerciseId) ?? 0) + 1);
        return { key: `${exerciseId}#${seen.get(exerciseId)}`, exerciseId, restSec: rest(restSec), sets, reps: seconds === undefined ? reps : undefined, seconds, loadKg };
      });
  if (!items.length) return undefined;
  return { startId: id, splitId: row?.id, workoutId, title: workout?.name ?? row!.title, items };
}

const stamp = ({ title, items }: Written) => JSON.stringify([title, items]);
const asWritten = ({ reps, seconds, loadKg }: WrittenItem): LiftSet => (seconds === undefined ? { reps, loadKg } : { seconds, loadKg });

export function openLift(source: Written, now: number): Lift {
  const { startId, splitId, workoutId, title } = source;
  const items = source.items.map((item) => ({ key: item.key, exerciseId: item.exerciseId, restSec: item.restSec, sets: Array.from({ length: item.sets }, () => asWritten(item)) }));
  return { startId, splitId, workoutId, title, startedAt: now, item: 0, set: 0, from: stamp(source), items };
}

/**
 * The session after its workout was edited: every done set stays as it was, everything else is as now written.
 * An exercise that was taken out, or changed for another kind, stays with its done sets.
 */
export function refresh(lift: Lift, source: Written): Lift {
  const from = stamp(source);
  if (from === lift.from) return lift;
  const old = new Map(lift.items.map((item) => [item.key, item]));
  const items: LiftItem[] = source.items.map((planned) => {
    const was = old.get(planned.key);
    const same = was && was.exerciseId === planned.exerciseId && (was.sets[0]?.seconds === undefined) === (planned.seconds === undefined);
    if (same) old.delete(planned.key);
    const before = same ? was.sets : [];
    const sets = Array.from({ length: Math.max(planned.sets, before.length) }, (_, i) => {
      const set = before[i];
      if (set?.at !== undefined) return set;
      return i < planned.sets ? asWritten(planned) : undefined;
    }).filter((set) => set !== undefined);
    return { key: planned.key, exerciseId: planned.exerciseId, restSec: planned.restSec, sets };
  });
  for (const gone of old.values()) {
    if (gone.key.startsWith(ADDED)) {
      items.push(gone);
      continue;
    }
    const sets = gone.sets.filter((set) => set.at !== undefined);
    if (sets.length) items.push({ ...gone, key: `${gone.key}~`, sets });
  }
  const here = items.findIndex((item) => item.key === lift.items[lift.item]?.key);
  const item = Math.max(0, here);
  return { ...lift, title: source.title, from, items, item, set: here < 0 ? 0 : Math.max(0, Math.min(lift.set, items[item]!.sets.length - 1)) };
}

export const isLeft = (set: LiftSet): boolean => set.at === undefined;
export const anyDone = (lift: Lift): boolean => lift.items.some((item) => item.sets.some((set) => set.at !== undefined));

/** A number that cannot be saved. */
export const badSet = ({ reps, seconds, loadKg }: LiftSet): boolean =>
  (seconds === undefined ? !inLimit('reps', reps ?? Number.NaN) : !inLimit('seconds', seconds)) || (loadKg !== undefined && !inLimit('loadKg', loadKg));

/** The next set to do: in this exercise first, then in the next one that has sets left, going round. */
export function nextPlace(lift: Lift): Place | undefined {
  const here = lift.items[lift.item]?.sets ?? [];
  const after = here.findIndex((set, i) => i > lift.set && isLeft(set));
  const inHere = after >= 0 ? after : here.findIndex(isLeft);
  if (inHere >= 0) return { item: lift.item, set: inHere };
  for (let k = 1; k < lift.items.length; k += 1) {
    const item = (lift.item + k) % lift.items.length;
    const set = lift.items[item]!.sets.findIndex(isLeft);
    if (set >= 0) return { item, set };
  }
  return undefined;
}

const change = (lift: Lift, item: number, to: (item: LiftItem) => LiftItem): Lift => ({ ...lift, items: lift.items.map((own, i) => (i === item ? to(own) : own)) });
const edit = (lift: Lift, item: number, to: (set: LiftSet, index: number) => LiftSet): Lift => change(lift, item, (own) => ({ ...own, sets: own.sets.map(to) }));

/** What is typed for a set carries to the later sets of the exercise that are not done. */
export const typeSet = (lift: Lift, item: number, set: number, patch: Pick<LiftSet, 'reps' | 'seconds' | 'loadKg'>): Lift =>
  edit(lift, item, (own, i) => (i === set || (i > set && own.at === undefined) ? { ...own, ...patch } : own));

/** Ticks a set and rests, or not when nothing is left to rest for. Any set, in any order. */
export function tick(lift: Lift, item: number, set: number, now: number): Lift {
  const to = { ...edit(lift, item, (own, i) => (i === set ? { ...own, at: now } : own)), item, set, work: undefined };
  const next = nextPlace(to);
  const { restSec } = to.items[item]!;
  return { ...to, ...next, rest: next && restSec > 0 ? now + restSec * 1000 : undefined };
}

/** Takes a tick back. Its rest goes with it. */
export const untick = (lift: Lift, item: number, set: number): Lift => ({ ...edit(lift, item, (own, i) => (i === set ? { ...own, at: undefined } : own)), item, set, rest: undefined, work: undefined });

/** One more set, like the last one. */
export const addSet = (lift: Lift, item: number): Lift =>
  change(lift, item, (own) => {
    const { at: _, ...last } = own.sets.at(-1)!;
    return own.sets.length < LIMITS.sets[1] ? { ...own, sets: [...own.sets, last] } : own;
  });

/** Takes one set away, not the last one there is. */
export function dropSet(lift: Lift, item: number, set: number): Lift {
  if (lift.items[item]!.sets.length < 2) return lift;
  const to = change(lift, item, (own) => ({ ...own, sets: own.sets.filter((_, i) => i !== set) }));
  return lift.item === item ? { ...to, set: Math.min(lift.set, to.items[item]!.sets.length - 1) } : to;
}

/** Stays at a set that is still to do, and goes on to the next one from any other. */
const settle = (lift: Lift): Lift => {
  const here = lift.items[lift.item]?.sets[lift.set];
  return here && isLeft(here) ? lift : { ...lift, ...nextPlace(lift) };
};

/** Puts an exercise at the end, and goes to it when nothing else is left. */
export function addItem(lift: Lift, item: Omit<LiftItem, 'key'>, now: number): Lift {
  return settle({ ...lift, items: [...lift.items, { ...item, key: `${ADDED}${now.toString(36)}-${lift.items.length}` }] });
}

/** Takes an exercise out with its sets. The one under way stays under way, unless it is the one that goes. */
export function dropItem(lift: Lift, item: number): Lift {
  const items = lift.items.filter((_, i) => i !== item);
  if (item === lift.item) return settle({ ...lift, items, item: Math.min(item, Math.max(0, items.length - 1)), set: 0, rest: undefined, work: undefined });
  return { ...lift, items, item: item < lift.item ? lift.item - 1 : lift.item };
}

export const setRest = (lift: Lift, item: number, restSec: number): Lift => change(lift, item, (own) => ({ ...own, restSec }));

/** To the finish screen, or to a done set whose numbers cannot be saved. */
export function finish(lift: Lift, now: number): Lift {
  for (const [item, { sets }] of lift.items.entries()) {
    const set = sets.findIndex((s) => s.at !== undefined && badSet(s));
    if (set >= 0) return { ...lift, endedAt: undefined, item, set };
  }
  return { ...lift, endedAt: now, rest: undefined, work: undefined };
}

/** More or less of the rest that is running. */
export function shiftRest(lift: Lift, seconds: number, now: number): Lift {
  const rest = (lift.rest ?? now) + seconds * 1000;
  return { ...lift, rest: rest > now ? rest : undefined };
}

/** When each done set was marked. */
export const doneTimes = (lift: Lift): number[] => lift.items.flatMap((item) => item.sets.flatMap((set) => set.at ?? []));

/** Whole minutes from start to finish. Left open for more than 4 hours, it ended with its last done set. */
export function minutes(startedAt: number, endedAt: number, lastDone = endedAt): number {
  const end = endedAt - startedAt > LEFT_OPEN_MS ? lastDone : endedAt;
  return Math.min(1440, Math.max(1, Math.round((end - startedAt) / 60_000)));
}

/** What was lifted in all, in kg. */
export const volume = (sets: readonly SetLog[]): number => Math.round(sets.reduce((sum, s) => sum + (s.seconds === undefined ? s.reps * s.loadKg : 0), 0) * 10) / 10;

/** The exercises done heavier than ever before, with the new weight. The first time with one is not a best. */
export function bests(data: AppData, sets: readonly SetLog[]): { exerciseId: string; loadKg: number }[] {
  const heaviest = (list: readonly SetLog[], id: string) => Math.max(0, ...list.filter((s) => s.exerciseId === id).map((s) => s.loadKg));
  const before = data.body.sessions.flatMap((s) => s.sets);
  return [...new Set(sets.map((s) => s.exerciseId))].flatMap((exerciseId) => {
    const [was, loadKg] = [heaviest(before, exerciseId), heaviest(sets, exerciseId)];
    return was > 0 && loadKg > was ? [{ exerciseId, loadKg }] : [];
  });
}

/** The sets marked done, as they are saved. */
export const doneLogs = (lift: Lift): SetLog[] =>
  lift.items.flatMap(({ exerciseId, sets }) =>
    sets.filter((set) => set.at !== undefined).map(({ reps, seconds, loadKg }) => ({ exerciseId, reps: seconds === undefined ? reps! : 1, loadKg: loadKg ?? 0, ...(seconds === undefined ? {} : { seconds }) })),
  );

/** The kept session. null when there is none, or it is not one. */
export function parseLift(text: string): Lift | null {
  try {
    const lift = JSON.parse(text) as Lift;
    const shaped =
      typeof lift.startId === 'string' && typeof lift.title === 'string' && typeof lift.from === 'string' && typeof lift.startedAt === 'number' &&
      lift.items.every((item) => typeof item.key === 'string' && typeof item.exerciseId === 'string' && typeof item.restSec === 'number' && item.sets.every((set) => typeof set === 'object' && set !== null));
    // One that started from nothing may have no exercise yet.
    return shaped && (lift.items[lift.item]?.sets[lift.set] || (!lift.items.length && lift.startId === FREE)) ? lift : null;
  } catch {
    return null;
  }
}
