import type { DayKey } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

/** "Good morning", by the hour. */
export const greeting = (hour: number): string => (hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening');

/** The local calendar day of a date. */
export const dayKey = (date: Date): DayKey => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Local noon of a day, so that adding days is safe across clock changes. */
export function fromDayKey(day: DayKey): Date {
  const [y = 1970, m = 1, d = 1] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

/** A real calendar day written as YYYY-MM-DD. */
export const isDayKey = (value: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(value) && dayKey(fromDayKey(value)) === value;

export function addDays(day: DayKey, days: number): DayKey {
  const date = fromDayKey(day);
  date.setDate(date.getDate() + days);
  return dayKey(date);
}

/** How many days `to` is after `from`; negative when it is before. */
export const daysBetween = (from: DayKey, to: DayKey): number => Math.round((fromDayKey(to).getTime() - fromDayKey(from).getTime()) / 86_400_000);

/** 0 is Sunday. */
export const weekday = (day: DayKey): number => fromDayKey(day).getDay();

/** The Monday of the day's week. */
export const weekStart = (day: DayKey): DayKey => addDays(day, -((weekday(day) + 6) % 7));

/** The last `count` days ending at `day`, oldest first. */
export const lastDays = (day: DayKey, count: number): DayKey[] => Array.from({ length: count }, (_, i) => addDays(day, i - count + 1));

/** YYYY-MM, `offset` months away from the day's month. */
export function monthKey(day: DayKey, offset = 0): string {
  const date = fromDayKey(day);
  date.setDate(1);
  date.setMonth(date.getMonth() + offset);
  return dayKey(date).slice(0, 7);
}
