import type { StripDay } from '../../components/DayStrip';
import { dayKey, fromDayKey } from '../../core/dates';
import { consistency } from '../../core/rules';
import type { AppData, DayKey, ResetSession } from '../../core/types';

export const RESET_MINUTES = [1, 3, 5, 10] as const;

/** Typed sleep hours, or null when the field does not hold a number from 0 to 24. */
export function parseHours(text: string): number | null {
  const hours = text.trim() ? Number(text) : NaN;
  return hours >= 0 && hours <= 24 ? hours : null;
}

export const dayLabel = (day: DayKey): string => fromDayKey(day).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

/** The bars of a consistency strip and the share of all habit-days done in it, as a whole percent. */
export function strip(data: AppData, today: DayKey, count: number): { days: StripDay[]; percent: number } {
  const rows = consistency(data, today, count);
  const done = rows.reduce((sum, r) => sum + r.done, 0);
  const total = rows.reduce((sum, r) => sum + r.total, 0);
  return {
    percent: total ? Math.round((done / total) * 100) : 0,
    days: rows.map((r) => ({ day: r.day, share: r.total ? r.done / r.total : 0, text: `${dayLabel(r.day)}: ${r.done} of ${r.total} done` })),
  };
}

export const resetsOn = (resets: ResetSession[], day: DayKey): number => resets.filter((r) => dayKey(new Date(r.at)) === day).length;

export const resetsText = (count: number): string => (count === 0 ? 'No resets yet today.' : `${count} ${count === 1 ? 'reset' : 'resets'} today.`);

/** The habit with the longest running streak, the first on the list in a tie. Nothing while none has one. */
export const bestStreak = <T extends { days: number }>(habits: T[]): T | undefined =>
  habits.reduce<T | undefined>((top, h) => (h.days > (top?.days ?? 0) ? h : top), undefined);
