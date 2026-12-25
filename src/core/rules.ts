// Product rules and the values derived from stored data. Regions read these instead of re-deriving.
import { addDays, lastDays, weekday, weekStart } from './dates';
import { MUSCLE_GROUPS } from './types';
import type { AppData, DayIntensity, DayKey, FuelTarget, MuscleGroup, MuscleSets, SetLog, Exercise, SleepLog, Task } from './types';

/** Kawing & Co. may hold at most this many active tasks. Delegated ones count. */
export const KAWING_ACTIVE_LIMIT = 4;
/** Below this the UI narrows to essentials. */
export const LOW_SLEEP_HOURS = 6.5;
/** The sleep habit is met from this many hours. */
export const SLEEP_GATE_HOURS = 8;
export const FUEL_TARGETS: Record<DayIntensity, FuelTarget> = { rest: 1500, moderate: 1750, heavy: 2000 };
/** A muscle with fewer weighted sets than this in a week is neglected. */
export const NEGLECTED_SETS = 4;

export const emptyMuscleSets = (): MuscleSets => Object.fromEntries(MUSCLE_GROUPS.map((m) => [m, 0])) as MuscleSets;

/** Weighted sets per muscle: a primary muscle counts 1 per set, a secondary one 0.5. */
export function muscleSets(sets: SetLog[], exercises: Exercise[]): Partial<MuscleSets> {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const total: Partial<MuscleSets> = {};
  for (const set of sets) {
    const exercise = byId.get(set.exerciseId);
    for (const muscle of exercise?.primary ?? []) total[muscle] = (total[muscle] ?? 0) + 1;
    for (const muscle of exercise?.secondary ?? []) total[muscle] = (total[muscle] ?? 0) + 0.5;
  }
  return total;
}

/** Sets counted for runs and BJJ, which log no lifting sets. */
export const CARDIO_MUSCLES: Record<'run' | 'bjj', Partial<MuscleSets>> = {
  run: { quads: 2, hamstrings: 2, calves: 2, glutes: 1 },
  bjj: { core: 3, back: 2, forearms: 2, shoulders: 1, glutes: 1 },
};

/** 0 (nothing) to 4 (most), for the --heat-* ramp. */
export const heatLevel = (sets: number): 0 | 1 | 2 | 3 | 4 => (sets <= 0 ? 0 : sets < NEGLECTED_SETS ? 1 : sets < 9 ? 2 : sets < 15 ? 3 : 4);

export function weekSets(data: AppData, day: DayKey): MuscleSets {
  const start = weekStart(day);
  return data.body.weekly.find((w) => w.weekStart === start)?.sets ?? emptyMuscleSets();
}

export const neglectedMuscles = (sets: MuscleSets): MuscleGroup[] => MUSCLE_GROUPS.filter((m) => sets[m] < NEGLECTED_SETS);

/** Muscle XP: ten points for every weighted set ever recorded in a weekly snapshot. */
export function muscleXp(data: AppData): MuscleSets {
  const xp = emptyMuscleSets();
  for (const week of data.body.weekly) for (const muscle of MUSCLE_GROUPS) xp[muscle] += Math.round(week.sets[muscle] * 10);
  return xp;
}

/** The most recent earlier session of the same split day, for previous-session recall. */
export function previousSession(data: AppData, splitId: string, before?: DayKey) {
  return data.body.sessions.filter((s) => s.splitId === splitId && (!before || s.date < before)).sort((a, b) => b.date.localeCompare(a.date))[0];
}

export const splitFor = (data: AppData, day: DayKey) => data.body.split.filter((s) => s.weekday === weekday(day)).sort((a, b) => a.time.localeCompare(b.time));

export const fuelTarget = (data: AppData, day: DayKey): FuelTarget => data.body.fuelDays.find((f) => f.date === day)?.targetKcal ?? FUEL_TARGETS.rest;

export function fuelTotals(data: AppData, day: DayKey): { kcal: number; proteinG: number } {
  return data.body.meals.filter((m) => m.date === day).reduce((t, m) => ({ kcal: t.kcal + m.kcal, proteinG: t.proteinG + m.proteinG }), { kcal: 0, proteinG: 0 });
}

export const latestSleep = (data: AppData): SleepLog | undefined => [...data.sleep].sort((a, b) => a.date.localeCompare(b.date)).at(-1);

export const isLowSleep = (data: AppData): boolean => (latestSleep(data)?.hours ?? Infinity) < LOW_SLEEP_HOURS;

/** Consecutive done days ending today, or yesterday when today is still open. */
export function streak(history: DayKey[], today: DayKey): number {
  const done = new Set(history);
  let day = done.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (done.has(day)) {
    count += 1;
    day = addDays(day, -1);
  }
  return count;
}

/** Share of habits done on each of the last `days` days, oldest first. */
export function consistency(data: AppData, today: DayKey, days: number): { day: DayKey; done: number; total: number }[] {
  const habits = data.rhythm.habits;
  return lastDays(today, days).map((day) => ({ day, done: habits.filter((h) => h.history.includes(day)).length, total: habits.length }));
}

export const habitsDoneOn = (data: AppData, day: DayKey): number => data.rhythm.habits.filter((h) => h.history.includes(day)).length;

export function tasksInTrack(data: AppData, track: 'academic' | 'kawing' | 'astral'): Task[] {
  const ids = new Set(data.focus.projects.filter((p) => p.track === track).map((p) => p.id));
  return data.focus.tasks.filter((t) => ids.has(t.projectId));
}

export const kawingActiveCount = (data: AppData): number => tasksInTrack(data, 'kawing').filter((t) => t.status === 'active').length;

/** Unfinished things: today's priority and every active task. */
export function openLoops(data: AppData, today: DayKey): { id: string; title: string; due?: DayKey }[] {
  const priority = data.priority && data.priority.date === today && !data.priority.done && !data.priority.taskId ? [{ id: 'priority', title: data.priority.title }] : [];
  const tasks = data.focus.tasks.filter((t) => t.status === 'active').sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'));
  return [...priority, ...tasks.map(({ id, title, due }) => ({ id, title, ...(due ? { due } : {}) }))];
}

export interface CalendarItem {
  id: string;
  date: DayKey;
  kind: 'deadline' | 'workout' | 'planned' | 'note';
  title: string;
}

/** Task deadlines, done and planned workouts, and dated notes between two days inclusive. */
export function calendarItems(data: AppData, from: DayKey, to: DayKey, today: DayKey): CalendarItem[] {
  const inRange = (day: DayKey) => day >= from && day <= to;
  const items: CalendarItem[] = [];
  for (const t of data.focus.tasks) if (t.due && inRange(t.due) && t.status !== 'parked') items.push({ id: t.id, date: t.due, kind: 'deadline', title: t.title });
  for (const s of data.body.sessions) if (inRange(s.date)) items.push({ id: s.id, date: s.date, kind: 'workout', title: s.title });
  for (let day = from > today ? from : today; day <= to; day = addDays(day, 1)) {
    for (const s of splitFor(data, day)) {
      if (!data.body.sessions.some((done) => done.date === day && done.splitId === s.id)) items.push({ id: `${s.id}:${day}`, date: day, kind: 'planned', title: s.title });
    }
  }
  for (const n of data.notes) if (inRange(n.date)) items.push({ id: n.id, date: n.date, kind: 'note', title: n.own.split('\n')[0] ?? '' });
  return items.sort((a, b) => a.date.localeCompare(b.date));
}
