// The words and small sums of Rhythm's screens. The rules themselves are in core/habits.ts.
import { dayKey, fromDayKey } from '../../core/dates';
import { round2 } from '../../core/habit-commands';
import { habitDay, plannedOn, ticksFrom, type HabitDay } from '../../core/habits';
import type { AppData, DayKey, Habit, ResetSession } from '../../core/types';

export const RESET_MINUTES = [1, 3, 5, 10] as const;

/** Typed sleep hours, or null when the field does not hold a number from 0 to 24. */
export function parseHours(text: string): number | null {
  const hours = text.trim() ? Number(text) : NaN;
  return hours >= 0 && hours <= 24 ? hours : null;
}

export const resetsOn = (resets: ResetSession[], day: DayKey): number => resets.filter((r) => dayKey(new Date(r.at)) === day).length;

export const resetsText = (count: number): string => (count === 0 ? 'No resets yet today' : `${count} ${count === 1 ? 'reset' : 'resets'} today`);

const part = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat('en-US', options);
  return (day: DayKey) => format.format(fromDayKey(day));
};
export const weekdayName = part({ weekday: 'long' });
const monthName = part({ month: 'long' });
const monthShort = part({ month: 'short' });
const number = (day: DayKey) => fromDayKey(day).getDate();

/** "Wednesday, 23 December" */
export const longDay = (day: DayKey): string => `${weekdayName(day)}, ${number(day)} ${monthName(day)}`;
/** "Tuesday 22" */
export const shortDay = (day: DayKey): string => `${weekdayName(day)} ${number(day)}`;
/** "21 to 27 Dec", or "28 Dec to 3 Jan". */
export const spanText = (from: DayKey, to: DayKey): string => `${number(from)}${monthShort(from) === monthShort(to) ? '' : ` ${monthShort(from)}`} to ${number(to)} ${monthShort(to)}`;

export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const WORDS = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** What the all-done heading says under it. */
export const allDoneText = (done: number, inARow: number): string =>
  `${done} of ${count(done, 'habit')}${inARow > 1 ? `, ${WORDS[inARow - 2] ?? inARow} full days in a row` : ''}`;

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Every day", "Mon to Sat" or "Mon, Wed, Fri", the week starting on Monday. */
export function daysText(days: number[] | undefined): string {
  if (!days || days.length === 7) return 'Every day';
  const order = days.map((d) => (d + 6) % 7).sort((a, b) => a - b);
  const names = order.map((d) => DAY[(d + 1) % 7]!);
  const run = order.length > 2 && order.at(-1)! - order[0]! === order.length - 1;
  return run ? `${names[0]} to ${names.at(-1)}` : names.join(', ');
}

/** The line under a habit's name. */
export function subtitle(habit: Habit, state: HabitDay): string {
  if (state.skipped) return `${daysText(habit.days)}, skipped`;
  if (ticksFrom(habit, 'sleep.logged')) return state.amount === undefined ? 'From your sleep log' : `${state.amount} h, from your sleep log`;
  if (ticksFrom(habit, 'workout.completed')) return 'From your workouts';
  if (ticksFrom(habit, 'meal.logged')) return 'From your meals';
  if (ticksFrom(habit, 'note.captured')) return 'From Notes';
  if (ticksFrom(habit, 'task.completed')) return 'From Focus';
  if (ticksFrom(habit, 'reset.completed')) return habit.detail || 'From a mental reset';
  if (state.target === undefined) return daysText(habit.days);
  // A long unit is left to the habit's own screen.
  const unit = state.unit && state.unit.length <= 4 ? ` ${state.unit}` : '';
  return `${daysText(habit.days)}, ${state.done ? `${state.amount}${unit} done` : `${state.amount ?? 0} of ${state.target}${unit}`}`;
}

/** What one tap on the row's round button adds: a step, or what is left when that is less. */
export const tapStep = (step: number, amount: number, target: number): number => round2(Math.min(step, target - amount));

/** The share of a day's planned habits that are done, or null when none was planned. */
export function dayShare(data: AppData, day: DayKey, today: DayKey): { share: number | null; done: number; planned: number } {
  const planned = plannedOn(data, day, today);
  const done = planned.filter((h) => habitDay(data, h, day, today).done).length;
  return { done, planned: planned.length, share: planned.length ? done / planned.length : null };
}
