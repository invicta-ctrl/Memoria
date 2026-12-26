// Saved workouts: the limits of their numbers, how long one takes, and the weekly split written from one.
import type { Exercise, PlannedExercise, SplitSession, Workout, WorkoutItem } from './types';

export const LIMITS = { sets: [1, 20], reps: [1, 1000], seconds: [5, 3600], restSec: [0, 900], loadKg: [0, 1000] } as const;

export type Limit = keyof typeof LIMITS;

/** Weights may have a fraction. Every other number is whole. */
export const inLimit = (key: Limit, n: number): boolean => (key === 'loadKg' ? Number.isFinite(n) : Number.isInteger(n)) && n >= LIMITS[key][0] && n <= LIMITS[key][1];

/** What the time estimate assumes. A warm-up is not counted. */
const SECONDS_PER_REP = 4;
/** The least time to change over from one exercise to the next. */
const CHANGEOVER_SEC = 60;

/** Each set's work, the exercise's rest between its sets, and between two exercises the rest of the one just done. */
export function totalSeconds({ restSec, items }: Pick<Workout, 'restSec' | 'items'>): number {
  return items.reduce((total, item, i) => {
    const rest = item.restSec ?? restSec;
    const work = item.sets * (item.seconds ?? (item.reps ?? 0) * SECONDS_PER_REP);
    return total + work + Math.max(0, item.sets - 1) * rest + (i < items.length - 1 ? Math.max(rest, CHANGEOVER_SEC) : 0);
  }, 0);
}

/** "About 25 min" or "About 1 h 5 min". Empty when there is no set. */
export function timeLabel(workout: Pick<Workout, 'restSec' | 'items'>): string {
  if (!workout.items.some((item) => item.sets > 0)) return '';
  const minutes = Math.max(1, Math.round(totalSeconds(workout) / 60));
  const [h, m] = [Math.floor(minutes / 60), minutes % 60];
  return `About ${[h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ')}`;
}

/** Why a workout cannot be saved, or null when it can. */
export function routineProblem(exercises: Exercise[], { name, restSec, items }: Pick<Workout, 'name' | 'restSec' | 'items'>, weekdays: number[]): string | null {
  if (!name.trim()) return 'Name the workout.';
  if (!items.length) return 'Add at least one exercise.';
  if (!inLimit('restSec', restSec)) return 'Rest goes from 0:00 to 15:00.';
  if (new Set(items.map((i) => i.id)).size !== items.length || items.some((i) => !i.id)) return 'That workout is not complete.';
  for (const item of items) {
    if (!exercises.some((e) => e.id === item.exerciseId)) return 'That exercise is not on the list.';
    if ((item.reps === undefined) === (item.seconds === undefined)) return 'Each exercise needs reps or seconds.';
    const numbers = [['sets', item.sets], ['reps', item.reps], ['seconds', item.seconds], ['restSec', item.restSec], ['loadKg', item.loadKg]] as const;
    if (numbers.some(([key, n]) => n !== undefined && !inLimit(key, n))) return 'Check the numbers: one of them is out of range.';
  }
  if (new Set(weekdays).size !== weekdays.length || weekdays.some((d) => !(Number.isInteger(d) && d >= 0 && d <= 6))) return 'Pick each day once.';
  return null;
}

/** The fields of an item and no others, without a rest that only repeats the workout's. */
export const cleanItem = ({ id, exerciseId, sets, reps, seconds, loadKg, restSec }: WorkoutItem, workoutRest: number): WorkoutItem => ({
  id,
  exerciseId,
  sets,
  ...(reps === undefined ? {} : { reps }),
  ...(seconds === undefined ? {} : { seconds }),
  ...(loadKg === undefined ? {} : { loadKg }),
  ...(restSec === undefined || restSec === workoutRest ? {} : { restSec }),
});

/** A workout's exercises as a row of the weekly split holds them. */
export const plannedFrom = ({ items }: Workout): PlannedExercise[] =>
  items.map(({ exerciseId, sets, reps, seconds, loadKg, restSec }) => ({
    exerciseId,
    sets,
    reps: reps ?? 1,
    ...(seconds === undefined ? {} : { seconds }),
    ...(loadKg === undefined ? {} : { loadKg }),
    ...(restSec === undefined ? {} : { restSec }),
  }));

/** Makes a saved workout of every lift row in a weekly split. Rows with one title and the same exercises share it. */
export function linkWorkouts(split: SplitSession[], restSeconds: number): { split: SplitSession[]; workouts: Workout[] } {
  const workouts: Workout[] = [];
  const ids = new Map<string, string>();
  const restSec = Math.min(LIMITS.restSec[1], Math.max(0, Math.round(restSeconds)));
  const linked = split.map((row) => {
    if (row.type !== 'lift' || !row.exercises.length) return row;
    const same = JSON.stringify([row.title, row.exercises.map((e) => [e.exerciseId, e.sets, e.reps, e.loadKg])]);
    let id = ids.get(same);
    if (!id) {
      id = `workout-${row.id}`;
      ids.set(same, id);
      workouts.push({ id, name: row.title, restSec, items: row.exercises.map((e, i) => ({ id: `${id}-${i + 1}`, ...e })) });
    }
    return { ...row, workoutId: id };
  });
  return { split: linked, workouts };
}
