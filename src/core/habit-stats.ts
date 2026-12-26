// Rhythm's lists, best runs, full days and success rate. Pure.
import { addDays } from './dates';
import { active, current, earlier, habitDay, habitStart, historyOf, ofHabit, plannedOn, type DayState } from './habits';
import type { AppData, DayKey, Habit } from './types';

/** What that day's list shows: the planned ones and the skipped ones, in saved order. */
export const shownOn = (data: AppData, day: DayKey, today: DayKey = day): Habit[] =>
  data.rhythm.habits.filter((h) => {
    const state = habitDay(data, h, day, today);
    return state.planned || (state.skipped && active(data, h, day, today));
  });

function longest(from: DayKey, today: DayKey, state: DayState): number {
  let run = 0;
  let best = 0;
  for (let day = from; day <= today; day = addDays(day, 1)) {
    const done = state(day);
    if (done) best = Math.max(best, (run += 1));
    else if (done === false && day !== today) run = 0;
  }
  return best;
}

/** The longest run, of the days from `since` on when that is given. */
export function habitBest(data: AppData, habit: Habit, today: DayKey, since?: DayKey): number {
  const start = habitStart(data, habit) ?? today;
  return longest(since && since > start ? since : start, today, ofHabit(data, habit, today));
}

/** The first day any habit counts. */
export const firstHabitDay = (data: AppData, today: DayKey): DayKey => data.rhythm.habits.reduce<DayKey>((first, h) => earlier(first, habitStart(data, h))!, today);

const ofAll = (data: AppData, today: DayKey): DayState => (day) => {
  const planned = plannedOn(data, day, today);
  return planned.length ? planned.every((h) => historyOf(h).days.has(day)) : null;
};

/** At least one habit planned, and all of them done. */
export const fullDay = (data: AppData, day: DayKey, today: DayKey = day): boolean => ofAll(data, today)(day) === true;
export const fullDayStreak = (data: AppData, today: DayKey): number => current(firstHabitDay(data, today), today, ofAll(data, today));
export function fullDayBest(data: AppData, today: DayKey, since?: DayKey): number {
  const first = firstHabitDay(data, today);
  return longest(since && since > first ? since : first, today, ofAll(data, today));
}

/** Habits done out of habits planned over the last `days` days, or everything, for one habit or all. */
export function successRate(data: AppData, today: DayKey, days: number | null, habitId?: string): { done: number; planned: number; percent: number } {
  const habits = data.rhythm.habits.filter((h) => !habitId || h.id === habitId);
  const first = firstHabitDay(data, today);
  const window = days === null ? first : addDays(today, 1 - days);
  let done = 0;
  let planned = 0;
  for (let day = window > first ? window : first; day <= today; day = addDays(day, 1)) {
    for (const habit of habits) {
      const state = habitDay(data, habit, day, today);
      if (!state.planned) continue;
      planned += 1;
      if (state.done) done += 1;
    }
  }
  return { done, planned, percent: planned ? Math.round((done / planned) * 100) : 0 };
}
