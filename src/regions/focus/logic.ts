// Focus's own derived values. The Kawing limit and the calendar items live in core/rules.ts.
import { addDays, daysBetween, fromDayKey, monthKey, weekStart } from '../../core/dates';
import type { CalendarItem } from '../../core/rules';
import type { DayKey, MatrixCell, Task } from '../../core/types';

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat('en-PH', options);
  return (day: DayKey) => formatter.format(fromDayKey(day));
};
export const shortDay = format({ month: 'short', day: 'numeric' });
export const longDay = format({ weekday: 'long', month: 'long', day: 'numeric' });
export const monthName = format({ month: 'long', year: 'numeric' });

export function dueLabel(due: DayKey, today: DayKey): string {
  if (due < today) return `Overdue since ${shortDay(due)}`;
  if (due === today) return 'Due today';
  return due === addDays(today, 1) ? 'Due tomorrow' : `Due ${shortDay(due)}`;
}

/** Earliest due first; tasks without a date last. */
export const byDue = (tasks: Task[]): Task[] => [...tasks].sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'));

/** The active task with the earliest due date, from any track, with the days left until it. */
export function nextDue(tasks: Task[], today: DayKey): { task: Task; days: number } | undefined {
  const task = byDue(tasks.filter((t) => t.status === 'active' && t.due))[0];
  return task && { task, days: daysBetween(today, task.due!) };
}

/** A project's state in words, from its active tasks. `late` says one of them is overdue. */
export function projectState(tasks: Task[], today: DayKey): { text: string; late: boolean } {
  const active = byDue(tasks.filter((t) => t.status === 'active'));
  if (!active.length) return { text: 'No active tasks', late: false };
  const due = active[0]?.due;
  return { text: `${active.length} active · ${due ? dueLabel(due, today) : 'No due date'}`, late: due !== undefined && due < today };
}

/** The cells of a Monday-first month view: null pads the first and last week. */
export function monthGrid(month: string): (DayKey | null)[] {
  const first = `${month}-01`;
  const next = `${monthKey(first, 1)}-01`;
  const cells: (DayKey | null)[] = [];
  for (let day = weekStart(first); day < next || cells.length % 7; day = addDays(day, 1)) cells.push(day >= first && day < next ? day : null);
  return cells;
}

/** The day to select after moving `offset` months: today when it is in that month, else the 1st. */
export function dayInMonth(selected: DayKey, offset: number, today: DayKey): DayKey {
  const month = monthKey(selected, offset);
  return today.startsWith(month) ? today : `${month}-01`;
}

export function itemsByDay(items: CalendarItem[]): Map<DayKey, CalendarItem[]> {
  const days = new Map<DayKey, CalendarItem[]>();
  for (const item of items) days.set(item.date, [...(days.get(item.date) ?? []), item]);
  return days;
}

export const STATUS_LABELS: Record<MatrixCell['status'], string> = { planned: 'Planned', cast: 'Cast', curing: 'Curing', tested: 'Tested' };

/** One mix at one age. The mean counts tested cylinders only: a strength left on a re-opened one is ignored. */
export function cylinderSummary(cells: MatrixCell[]): { tested: number; total: number; meanMpa: number | null; detail: string } {
  const tested = cells.filter((c) => c.status === 'tested');
  const strengths = tested.flatMap((c) => (c.strengthMpa === undefined ? [] : [c.strengthMpa]));
  const meanMpa = strengths.length ? Math.round((strengths.reduce((a, b) => a + b, 0) / strengths.length) * 10) / 10 : null;
  const open = [...new Set(cells.filter((c) => c.status !== 'tested').map((c) => c.status))];
  const detail = meanMpa !== null ? `${meanMpa.toFixed(1)} MPa` : open.length === 0 ? 'No strength' : open.length === 1 && open[0] ? STATUS_LABELS[open[0]] : 'Mixed';
  return { tested: tested.length, total: cells.length, meanMpa, detail };
}

/** Strength as typed: undefined when blank, null when it is not a number from 0 to 200. */
export function parseStrength(text: string): number | null | undefined {
  if (!text.trim()) return undefined;
  const value = Number(text);
  return value >= 0 && value <= 200 ? value : null;
}
