// The words and small sums of Focus's screens. The rules are in core/focus.ts; the Kawing limit and the calendar
// items in core/rules.ts.
import { addDays, daysBetween, fromDayKey, monthKey, weekStart } from '../../core/dates';
import { finishedOn } from '../../core/focus';
import type { CalendarItem } from '../../core/rules';
import type { DayKey, MatrixCell, Task } from '../../core/types';

const format = (locale: string, options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat(locale, options);
  return (day: DayKey) => formatter.format(fromDayKey(day));
};
export const shortDay = format('en-PH', { month: 'short', day: 'numeric' });
export const longDay = format('en-PH', { weekday: 'long', month: 'long', day: 'numeric' });
export const monthName = format('en-PH', { month: 'long', year: 'numeric' });
const weekdayLong = format('en-US', { weekday: 'long' });
const weekdayShort = format('en-US', { weekday: 'short' });
const dayMonth = format('en-GB', { day: 'numeric', month: 'short' });
export const dueDate = format('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

/** A day as said from today: "today", "tomorrow", "Thursday", "14 Dec". */
export function dayWord(day: DayKey, today: DayKey): string {
  const away = daysBetween(today, day);
  if (away === 0) return 'today';
  if (Math.abs(away) === 1) return away > 0 ? 'tomorrow' : 'yesterday';
  return Math.abs(away) < 7 ? weekdayLong(day) : dayMonth(day);
}

/** The line under a task's name: who has it, when it is due and how far it is. */
export function taskLine(task: Task, project: string | undefined, today: DayKey): { text: string; late: boolean } {
  const who = task.delegateTo ? `With ${task.delegateTo}` : (project ?? '');
  const finished = finishedOn(task);
  const late = task.status === 'active' && task.due !== undefined && task.due < today;
  const when = task.status === 'done' ? `finished ${finished === undefined ? '' : finished === today ? clock.format(new Date(task.completedAt!)) : dayWord(finished, today)}`.trim()
    : task.status === 'parked' ? 'parked'
      : task.due && (late ? `was due ${dayWord(task.due, today)}` : dayWord(task.due, today));
  const amount = task.status !== 'done' && task.target !== undefined ? `${task.amount ?? 0} of ${task.target}` : undefined;
  return { text: [who, when, amount].filter(Boolean).join(', '), late };
}

/** Under the title of a task's own sheet: "due Monday, in 2 days". */
export function dueSentence(task: Task, today: DayKey): string {
  const finished = finishedOn(task);
  if (task.status === 'done') return finished ? `finished ${dayWord(finished, today)}` : 'finished';
  if (task.status === 'parked') return 'parked';
  if (!task.due) return 'no due date';
  const away = daysBetween(today, task.due);
  const more = Math.abs(away) < 2 ? '' : away > 0 ? `, in ${away} days` : `, ${-away} days ago`;
  return `${away < 0 ? 'was due' : 'due'} ${dayWord(task.due, today)}${more}`;
}

/** The next day something is due from today on; with nothing ahead, the oldest day missed. */
export function nextDay(tasks: Task[], today: DayKey): DayKey | undefined {
  const days = byDue(tasks.filter((t) => t.status === 'active' && t.due)).map((t) => t.due!);
  return days.find((d) => d >= today) ?? days[0];
}

/** A project's next due day, at the side of its row. */
export function sideDue(tasks: Task[], today: DayKey): string | undefined {
  const due = nextDay(tasks, today);
  if (!due) return undefined;
  if (due <= today) return due === today ? 'Due today' : 'Overdue';
  if (due === addDays(today, 1)) return 'Tomorrow';
  return daysBetween(today, due) < 7 ? weekdayShort(due) : dayMonth(due);
}

/** "1 problem", "5 problems". The unit is the person's own word, so only a plain English plural is undone. */
export const unitFor = (unit: string, n: number): string => (n === 1 && unit.length > 3 ? unit.replace(/(?<=ch|sh|x|ss)es$|(?<=[^s])s$/, '') : unit);

/** Earliest due first; tasks without a date last. */
export const byDue = (tasks: Task[]): Task[] => [...tasks].sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'));

/** The newest finish first. */
export const byFinish = (tasks: Task[]): Task[] => [...tasks].sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));

/** The day's list: overdue and then by due date, then what has none, then what was finished today. */
export const todayList = (tasks: Task[], today: DayKey): Task[] => [
  ...byDue(tasks.filter((t) => t.status === 'active')),
  ...byFinish(tasks.filter((t) => finishedOn(t) === today)),
];

/** The active task with the earliest due date, from any track, with the days left until it. */
export function nextDue(tasks: Task[], today: DayKey): { task: Task; days: number } | undefined {
  const task = byDue(tasks.filter((t) => t.status === 'active' && t.due))[0];
  return task && { task, days: daysBetween(today, task.due!) };
}

export const weekOf = (day: DayKey): DayKey[] => Array.from({ length: 7 }, (_, i) => addDays(weekStart(day), i));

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
