// The open lift session: what it holds and what each press does to it. Pure; the screen keeps it as a draft on the device.
import type { AppData, SetLog } from '../../core/types';
import { inLimit } from '../../core/workouts';

export const SESSION_DRAFT = 'body:session';
const LEFT_OPEN_MS = 4 * 60 * 60 * 1000;

export interface LiftSet {
  reps?: number;
  /** Only for a set by time, which has no reps. */
  seconds?: number;
  loadKg?: number;
  /** When it was marked done. */
  at?: number;
  skipped?: boolean;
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
  /** When the last set or End brought up the finish screen. */
  endedAt?: number;
  /** The exercise and set on screen. */
  item: number;
  set: number;
  /** When the rest, or a set by time, is over. */
  rest?: number;
  work?: number;
  effort?: number;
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

/** The lift that a row of the weekly split or a saved workout asks for. undefined when the id is neither. */
export function written(data: AppData, id: string): Written | undefined {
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
      return i < planned.sets ? { ...asWritten(planned), skipped: set?.skipped } : undefined;
    }).filter((set) => set !== undefined);
    return { key: planned.key, exerciseId: planned.exerciseId, restSec: planned.restSec, sets };
  });
  for (const gone of old.values()) {
    const sets = gone.sets.filter((set) => set.at !== undefined);
    if (sets.length) items.push({ ...gone, key: `${gone.key}~`, sets });
  }
  const here = items.findIndex((item) => item.key === lift.items[lift.item]?.key);
  const item = Math.max(0, here);
  return { ...lift, title: source.title, from, items, item, set: here < 0 ? 0 : Math.min(lift.set, items[item]!.sets.length - 1) };
}

export const isLeft = (set: LiftSet): boolean => set.at === undefined && !set.skipped;
export const anyDone = (lift: Lift): boolean => lift.items.some((item) => item.sets.some((set) => set.at !== undefined));

/** A number that cannot be saved. */
export const badSet = ({ reps, seconds, loadKg }: LiftSet): boolean =>
  (seconds === undefined ? !inLimit('reps', reps ?? Number.NaN) : !inLimit('seconds', seconds)) || (loadKg !== undefined && !inLimit('loadKg', loadKg));

/** The next set to do: in this exercise first, then in the next one that has sets left, going round. */
export function nextPlace(lift: Lift): Place | undefined {
  const here = lift.items[lift.item]!.sets;
  const after = here.findIndex((set, i) => i > lift.set && isLeft(set));
  const inHere = after >= 0 ? after : here.findIndex((set, i) => i !== lift.set && isLeft(set));
  if (inHere >= 0) return { item: lift.item, set: inHere };
  for (let k = 1; k < lift.items.length; k += 1) {
    const item = (lift.item + k) % lift.items.length;
    const set = lift.items[item]!.sets.findIndex(isLeft);
    if (set >= 0) return { item, set };
  }
  return undefined;
}

/** Opens an exercise, at its first set left when none is named. */
export const goTo = (lift: Lift, item: number, set?: number): Lift => ({ ...lift, item, set: set ?? Math.max(0, lift.items[item]!.sets.findIndex(isLeft)), work: undefined });

const edit = (lift: Lift, change: (set: LiftSet, index: number) => LiftSet): Lift => ({
  ...lift,
  items: lift.items.map((item, i) => (i === lift.item ? { ...item, sets: item.sets.map(change) } : item)),
});

/** What is typed for this set carries to the later sets of the exercise that are not done. */
export const typeSet = (lift: Lift, patch: Pick<LiftSet, 'reps' | 'seconds' | 'loadKg'>): Lift =>
  edit(lift, (set, i) => (i === lift.set || (i > lift.set && set.at === undefined) ? { ...set, ...patch } : set));

export const undoSet = (lift: Lift): Lift => edit(lift, (set, i) => (i === lift.set ? { ...set, at: undefined, skipped: undefined } : set));

/** To the finish screen, or to a done set whose numbers cannot be saved. */
export function finish(lift: Lift, now: number): Lift {
  for (const [item, { sets }] of lift.items.entries()) {
    const set = sets.findIndex((s) => s.at !== undefined && badSet(s));
    if (set >= 0) return goTo({ ...lift, endedAt: undefined }, item, set);
  }
  return { ...lift, endedAt: now, rest: undefined, work: undefined };
}

/** On to the next set. After the last one, to the finish screen if anything was done. */
function move(lift: Lift, now: number): Lift {
  const next = nextPlace(lift);
  if (next) return { ...lift, ...next, work: undefined };
  return anyDone(lift) ? finish(lift, now) : { ...lift, work: undefined };
}

/** Whether marking this set done starts a rest: not after the last set of all. */
export const restsAfter = (lift: Lift): boolean => lift.items[lift.item]!.restSec > 0 && nextPlace(lift) !== undefined;

export function markDone(lift: Lift, now: number): Lift {
  const rest = restsAfter(lift) ? now + lift.items[lift.item]!.restSec * 1000 : undefined;
  return move({ ...edit(lift, (set, i) => (i === lift.set ? { ...set, at: now, skipped: undefined } : set)), rest }, now);
}

export const skipSet = (lift: Lift, now: number): Lift => move(edit(lift, (set, i) => (i === lift.set ? { ...set, skipped: true } : set)), now);

/** More or less of the rest that is running. */
export function shiftRest(lift: Lift, seconds: number, now: number): Lift {
  const rest = (lift.rest ?? now) + seconds * 1000;
  return { ...lift, rest: rest > now ? rest : undefined };
}

export const lastDoneAt = (lift: Lift): number | undefined => {
  const times = lift.items.flatMap((item) => item.sets.flatMap((set) => set.at ?? []));
  return times.length ? Math.max(...times) : undefined;
};

/** Whole minutes from start to finish. Left open for more than 4 hours, it ended with its last done set. */
export function minutes(startedAt: number, endedAt: number, lastDone = endedAt): number {
  const end = endedAt - startedAt > LEFT_OPEN_MS ? lastDone : endedAt;
  return Math.min(1440, Math.max(1, Math.round((end - startedAt) / 60_000)));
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
    return shaped && lift.items[lift.item]?.sets[lift.set] ? lift : null;
  } catch {
    return null;
  }
}
