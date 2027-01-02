// Months as plain numbers (January 1970 is 0), so that a period is two numbers the drawing can compare.

/** A note with no date is in no month. */
export const NO_MONTH = -1;

const monthAt = (ms: number) => {
  const d = new Date(ms);
  return (d.getUTCFullYear() - 1970) * 12 + d.getUTCMonth();
};

/**
 * A date before 1970, or past the end of next month, is taken for a wrong one: the note counts as undated, so that
 * one of them cannot stretch time out to the year 9999 and squeeze the real months into nothing.
 */
export function monthOf(ms: number, now = Date.now()): number {
  if (!ms || !Number.isFinite(ms) || ms < 0) return NO_MONTH;
  const month = monthAt(ms);
  return month <= monthAt(now) + 1 ? month : NO_MONTH;
}

const NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthName = (month: number): string => `${NAMES[((month % 12) + 12) % 12]} ${1970 + Math.floor(month / 12)}`;

/** What the time strip counts in: months, or weeks when the records cover less than a year. */
export type Unit = 'month' | 'week';
const DAY = 86_400_000;
/** Weeks since the one starting Monday 29 December 1969. */
const weekAt = (ms: number) => Math.floor((ms / DAY + 3) / 7);

/** The month or week of a date, with the same dates left out as for months. */
export function binOf(ms: number, unit: Unit, now = Date.now()): number {
  const month = monthOf(ms, now);
  return unit === 'month' || month === NO_MONTH ? month : weekAt(ms);
}

export function binName(bin: number, unit: Unit): string {
  if (unit === 'month') return monthName(bin);
  const monday = new Date((bin * 7 - 3) * DAY);
  return `${monday.getUTCDate()} ${NAMES[monday.getUTCMonth()]} ${monday.getUTCFullYear()}`;
}

/** Weeks when the dated records span fewer than twelve months: a few bars say little. */
export function unitFor(dates: Iterable<number>, now = Date.now()): Unit {
  let first = Infinity, last = -Infinity;
  for (const date of dates) {
    const month = monthOf(date, now);
    if (month === NO_MONTH) continue;
    if (month < first) first = month;
    if (month > last) last = month;
  }
  return last >= first && last - first + 1 < 12 ? 'week' : 'month';
}

/** A chosen stretch of time, both ends included, in whichever unit the strip counts. */
export type Period = readonly [from: number, to: number];
export const within = (month: number, period: Period | null): boolean => !period || (month >= period[0] && month <= period[1]);

export interface History { first: number; counts: number[]; undated: number }

/** Notes per month, from the first month that has one to the last, the empty ones included. */
export function history(months: ArrayLike<number>): History {
  let first = Infinity, last = -Infinity, undated = 0;
  for (let i = 0; i < months.length; i++) {
    const m = months[i]!;
    if (m < 0) {
      undated++;
      continue;
    }
    if (m < first) first = m;
    if (m > last) last = m;
  }
  if (last < first) return { first: 0, counts: [], undated };
  const counts = new Array<number>(last - first + 1).fill(0);
  for (let i = 0; i < months.length; i++) if (months[i]! >= 0) counts[months[i]! - first]!++;
  return { first, counts, undated };
}
