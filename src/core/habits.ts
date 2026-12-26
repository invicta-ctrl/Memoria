// Rhythm's rules that the first screen needs: which days a habit counts, how far along it is and its streak. Pure.
// The rest are in habit-stats.ts, so that only Rhythm loads them.
import { addDays, lastDays, weekday } from './dates';
import type { AppData, DayKey, Habit, HabitLog, MemoryEventKind, RhythmState, SleepLog } from './types';

/** The sleep habit is met from this many hours. */
export const SLEEP_GATE_HOURS = 8;

/** Built once for each saved list, so that walking years of days never scans one. */
const memo = <K extends object, V>(make: (key: K) => V) => {
  const kept = new WeakMap<K, V>();
  return (key: K): V => {
    let value = kept.get(key);
    if (value === undefined) kept.set(key, (value = make(key)));
    return value;
  };
};
export const earlier = (a: DayKey | undefined, b: DayKey | undefined) => (a === undefined || (b !== undefined && b < a) ? b : a);

export const historyOf = memo((habit: Habit) => ({ days: new Set(habit.history), first: habit.history.reduce<DayKey | undefined>(earlier, undefined) }));
const logsOf = memo((logs: HabitLog[]) => {
  const byId = new Map<string, HabitLog>();
  const first = new Map<string, DayKey>();
  for (const log of logs) {
    byId.set(log.id, log);
    first.set(log.habitId, earlier(first.get(log.habitId), log.date)!);
  }
  return { byId, first };
});
const hoursOf = memo((sleep: SleepLog[]) => new Map(sleep.map((s) => [s.date, s.hours])));

export const logId = (habitId: string, day: DayKey) => `${habitId}:${day}`;
export const habitLog = (data: AppData, habitId: string, day: DayKey): HabitLog | undefined => logsOf(data.rhythm.logs).byId.get(logId(habitId, day));
export const ticksFrom = (habit: Habit, kind: MemoryEventKind): boolean => habit.autoTick.includes(kind);

/** The first day it counts. Undefined while nothing says it ever started. */
export const habitStart = (data: AppData, habit: Habit): DayKey | undefined => habit.startedOn ?? earlier(historyOf(habit).first, logsOf(data.rhythm.logs).first.get(habit.id));

/** Started and not yet put away on that day. A habit that never started counts from `today`. */
export const active = (data: AppData, habit: Habit, day: DayKey, today: DayKey) => day >= (habitStart(data, habit) ?? today) && !(habit.archivedOn && day >= habit.archivedOn);
export const onWeekday = (habit: Habit, day: DayKey) => !habit.days || habit.days.includes(weekday(day));

export interface HabitDay {
  planned: boolean;
  done: boolean;
  skipped: boolean;
  amount?: number;
  target?: number;
  unit?: string;
  /** 0 to 1, and 1 when done. */
  share: number;
}

export function habitDay(data: AppData, habit: Habit, day: DayKey, today: DayKey = day): HabitDay {
  const log = habitLog(data, habit.id, day);
  const done = historyOf(habit).days.has(day);
  const skipped = !done && log?.skipped === true;
  const planned = active(data, habit, day, today) && (done || (onWeekday(habit, day) && !skipped));
  // The sleep habit shows the sleep log against its gate, and takes no target of its own.
  const sleeps = ticksFrom(habit, 'sleep.logged');
  const target = sleeps ? SLEEP_GATE_HOURS : habit.target;
  const unit = sleeps ? 'h' : habit.unit;
  const recorded = sleeps ? hoursOf(data.sleep).get(day) : log?.amount;
  const amount = target === undefined ? undefined : (recorded ?? (done ? target : undefined));
  const share = done ? 1 : target === undefined ? 0 : Math.min(1, (amount ?? 0) / target);
  return { planned, done, skipped, share, ...(amount === undefined ? {} : { amount }), ...(target === undefined ? {} : { target }), ...(unit === undefined ? {} : { unit }) };
}

/** The habits that count that day. */
export const plannedOn = (data: AppData, day: DayKey, today: DayKey = day): Habit[] => data.rhythm.habits.filter((h) => habitDay(data, h, day, today).planned);

/** True when done, false when missed, null for a day that neither adds nor breaks. */
export type DayState = (day: DayKey) => boolean | null;

/** Days in a row up to today. Today does not break it while it is open. */
export function current(from: DayKey, today: DayKey, state: DayState): number {
  let count = 0;
  for (let day = today; day >= from; day = addDays(day, -1)) {
    const done = state(day);
    if (done) count += 1;
    else if (done === false && day !== today) break;
  }
  return count;
}

export const ofHabit = (data: AppData, habit: Habit, today: DayKey): DayState => (day) => {
  const { planned, done } = habitDay(data, habit, day, today);
  return planned ? done : null;
};

export const habitStreak = (data: AppData, habit: Habit, today: DayKey): number => current(habitStart(data, habit) ?? today, today, ofHabit(data, habit, today));
export const habitsDoneOn = (data: AppData, day: DayKey): number => plannedOn(data, day).filter((h) => historyOf(h).days.has(day)).length;

/** Habits done out of habits planned on each of the last `days` days, oldest first. */
export function consistency(data: AppData, today: DayKey, days: number): { day: DayKey; done: number; total: number }[] {
  return lastDays(today, days).map((day) => {
    const planned = plannedOn(data, day, today);
    return { day, done: planned.filter((h) => historyOf(h).days.has(day)).length, total: planned.length };
  });
}

/** The longest run of days that any one habit is on right now. */
export const bestStreak = (data: AppData, today: DayKey): number => Math.max(0, ...data.rhythm.habits.filter((h) => !h.archivedOn).map((h) => habitStreak(data, h, today)));

/* Changes */

/** The habit's history with the day added or taken out. */
export const withDay = (habit: Habit, day: DayKey, done: boolean): Habit =>
  done === habit.history.includes(day) ? habit : { ...habit, history: done ? [...habit.history, day].sort() : habit.history.filter((d) => d !== day) };

/** Ticks the habits that this kind of event ticks, for a day, and takes a skip of that day back. */
export function tickDay(rhythm: RhythmState, kind: MemoryEventKind, day: DayKey): RhythmState {
  const ids = new Set(rhythm.habits.flatMap((h) => (ticksFrom(h, kind) ? [logId(h.id, day)] : [])));
  return {
    ...rhythm,
    habits: rhythm.habits.map((h) => (ticksFrom(h, kind) ? withDay(h, day, true) : h)),
    // What ticks itself counts no amount, so its record holds nothing but the skip.
    logs: rhythm.logs.filter((l) => !(l.skipped && ids.has(l.id))),
  };
}
