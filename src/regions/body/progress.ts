// What Body's charts are drawn from: counted from what was logged, nothing estimated.
import { addDays, daysBetween, lastDays, weekStart } from '../../core/dates';
import { MUSCLE_GROUPS, type AppData, type DayKey, type MuscleSets, type RunLog, type SetLog, type WorkoutSession } from '../../core/types';

/** What the last seven days worked, in weighted sets. */
export function lastWeekSets(data: AppData, today: DayKey): MuscleSets {
  const from = addDays(today, -6);
  const sets = Object.fromEntries(MUSCLE_GROUPS.map((m) => [m, 0])) as MuscleSets;
  for (const s of data.body.sessions) if (s.date >= from && s.date <= today) for (const m of MUSCLE_GROUPS) sets[m] += s.muscles[m] ?? 0;
  return sets;
}

/** The hours slept on each of the last seven days. null for a night with no log. */
export const sleepWeek = (data: AppData, today: DayKey): { day: DayKey; value: number | null }[] =>
  lastDays(today, 7).map((day) => ({ day, value: data.sleep.find((s) => s.date === day)?.hours ?? null }));

/** The protein eaten on each of the last seven days. null for a day with no meal. */
export const proteinWeek = (data: AppData, today: DayKey): { day: DayKey; value: number | null }[] =>
  lastDays(today, 7).map((day) => {
    const meals = data.body.meals.filter((m) => m.date === day);
    return { day, value: meals.length ? meals.reduce((sum, m) => sum + m.proteinG, 0) : null };
  });

export interface Lift { id: string; name: string; reps: number; loads: number[]; since: DayKey }
/** The lifts done most often with a weight, and the heaviest weight of each of their last eight sessions, oldest first. */
export function lifts(data: AppData, count = 4): Lift[] {
  const found = new Map<string, { day: DayKey; load: number; reps: number }[]>();
  for (const s of [...data.body.sessions].sort((a, b) => a.date.localeCompare(b.date))) {
    const best = new Map<string, { load: number; reps: number }>();
    for (const set of s.sets) if (set.loadKg > 0 && set.loadKg > (best.get(set.exerciseId)?.load ?? 0)) best.set(set.exerciseId, { load: set.loadKg, reps: set.reps });
    for (const [id, set] of best) found.set(id, [...(found.get(id) ?? []), { day: s.date, ...set }]);
  }
  return [...found]
    .filter(([, all]) => all.length > 1)
    .sort(([, a], [, b]) => b.length - a.length || b.at(-1)!.load - a.at(-1)!.load)
    .slice(0, count)
    .flatMap(([id, all]) => {
      const name = data.body.exercises.find((e) => e.id === id)?.name;
      const last = all.slice(-8);
      return name ? [{ id, name, reps: last.at(-1)!.reps, loads: last.map((x) => x.load), since: last[0]!.day }] : [];
    });
}

export interface Past { session: WorkoutSession; sets: SetLog[]; load: number }
/** Every session that did an exercise, newest first, with its sets and the heaviest of them. */
export const history = (data: AppData, exerciseId: string): Past[] =>
  data.body.sessions
    .flatMap((session) => {
      const sets = session.sets.filter((s) => s.exerciseId === exerciseId);
      return sets.length ? [{ session, sets, load: Math.max(...sets.map((s) => s.loadKg)) }] : [];
    })
    .sort((a, b) => b.session.date.localeCompare(a.session.date) || b.session.completedAt.localeCompare(a.session.completedAt));

export type Run = WorkoutSession & { run: RunLog };
/** Every run, newest first. */
export const runsOf = (data: AppData): Run[] =>
  data.body.sessions.filter((s): s is Run => Boolean(s.run)).sort((a, b) => b.date.localeCompare(a.date) || b.completedAt.localeCompare(a.completedAt));

/** Seconds per km. */
export const paceOf = ({ run }: Run): number => run.durationSec / run.distanceKm;

/** Km run in each of the last eight weeks, this one last. */
export function kmWeeks(data: AppData, today: DayKey): { day: DayKey; value: number }[] {
  const monday = weekStart(today);
  return Array.from({ length: 8 }, (_, i) => {
    const day = addDays(monday, (i - 7) * 7);
    const end = addDays(day, 6);
    return { day, value: Math.round(runsOf(data).filter((s) => s.date >= day && s.date <= end).reduce((sum, s) => sum + s.run.distanceKm, 0) * 10) / 10 };
  });
}

export interface YearSoFar {
  /** Sessions on each day that has one. */
  days: Map<DayKey, number>;
  trained: number;
  passed: number;
  sessions: number;
  km: number;
  tonnes: number;
}
/** The year so far: the days trained, and what they came to. */
export function yearSoFar(data: AppData, today: DayKey): YearSoFar {
  const start = `${today.slice(0, 4)}-01-01`;
  const own = data.body.sessions.filter((s) => s.date >= start && s.date <= today);
  const days = new Map<DayKey, number>();
  for (const s of own) days.set(s.date, (days.get(s.date) ?? 0) + 1);
  return {
    days,
    trained: days.size,
    passed: daysBetween(start, today) + 1,
    sessions: own.length,
    km: Math.round(own.reduce((sum, s) => sum + (s.run?.distanceKm ?? 0), 0) * 10) / 10,
    tonnes: Math.round(own.reduce((sum, s) => sum + s.sets.reduce((total, x) => total + x.loadKg * x.reps, 0), 0) / 100) / 10,
  };
}
