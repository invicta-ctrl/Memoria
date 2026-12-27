// Focus's rules: a day's and a project's share, what was finished and when, and the sample thesis row. Pure.
// Only Focus loads them.
import { dayKey, daysBetween } from './dates';
import { current, earlier } from './habits';
import type { AppData, DayKey, Project, Task } from './types';

/** The day a task was finished, or undefined while it is not. */
export const finishedOn = (task: Task): DayKey | undefined => (task.status === 'done' && task.completedAt ? dayKey(new Date(task.completedAt)) : undefined);

/** What was due that day. Parked tasks are set aside, and the last saved due date is the one that counts. */
export const dueOn = (tasks: Task[], day: DayKey): Task[] => tasks.filter((t) => t.due === day && t.status !== 'parked');

/** Out of all that was due that day, how much was finished by the end of it. The share is null when nothing was due. */
export function dayShare(tasks: Task[], day: DayKey): { done: number; due: number; share: number | null } {
  const due = dueOn(tasks, day);
  const done = due.filter((t) => (finishedOn(t) ?? '9999') <= day).length;
  return { done, due: due.length, share: due.length ? done / due.length : null };
}

/** Finished out of all the tasks that are not parked. */
export function projectShare(tasks: Task[]): { done: number; total: number; share: number } {
  const counted = tasks.filter((t) => t.status !== 'parked');
  const done = counted.filter((t) => t.status === 'done').length;
  return { done, total: counted.length, share: counted.length ? done / counted.length : 0 };
}

export const overdue = (tasks: Task[], today: DayKey): Task[] => tasks.filter((t) => t.status === 'active' && t.due !== undefined && t.due < today);

/** The tasks finished from `from` to `to`, both included; without them, any day. */
export const finishedBetween = (tasks: Task[], from?: DayKey, to?: DayKey): Task[] =>
  tasks.filter((t) => {
    const day = finishedOn(t);
    return day !== undefined && (!from || day >= from) && (!to || day <= to);
  });

/** Of the finished tasks that had a due date, the percent finished by it, or null when none had one. */
export function onTime(finished: Task[]): number | null {
  const dated = finished.filter((t) => t.due);
  return dated.length ? Math.round((dated.filter((t) => finishedOn(t)! <= t.due!).length / dated.length) * 100) : null;
}

/** The first day anything was finished. */
export const firstFinish = (tasks: Task[]): DayKey | undefined => tasks.reduce<DayKey | undefined>((first, t) => earlier(first, finishedOn(t)), undefined);

/** Days in a row, up to today, with something finished. Today does not break it while it is open. */
export function finishingStreak(tasks: Task[], today: DayKey): number {
  const days = new Set(tasks.map(finishedOn));
  return current(firstFinish(tasks) ?? today, today, (day) => days.has(day));
}

/**
 * How many tasks were finished in each month of the year. null is a month before the first finish, or one still
 * to come.
 */
export function finishedByMonth(tasks: Task[], year: number, today: DayKey): (number | null)[] {
  const first = firstFinish(tasks)?.slice(0, 7);
  const days = tasks.flatMap((t) => finishedOn(t) ?? []);
  return Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, '0')}`;
    if (!first || month < first || month > today.slice(0, 7)) return null;
    return days.filter((d) => d.startsWith(month)).length;
  });
}

/* The thesis */

const THESIS = 'rca-thesis';

/** The sample's thesis records as seed-data.ts writes them: title, status and the days from creation to due. */
const SAMPLE_THESIS: Record<string, [title: string, status: Task['status'], days: number]> = {
  'task-rca-1': ['Cure the next cylinder batch', 'active', 11],
  'task-rca-2': ['Draft the methodology section', 'active', 23],
  'task-rca-3': ['Prepare the cylinder moulds', 'done', 7],
};

/** A sample record nobody changed: its title, status and due date are the sample's, and it went to nobody. */
function untouched(task: Task): boolean {
  const sample = SAMPLE_THESIS[task.id];
  if (!sample || !task.due) return false;
  const [title, status, days] = sample;
  return task.title === title && task.status === status && !task.delegateTo && task.target === undefined && daysBetween(dayKey(new Date(task.createdAt)), task.due) === days;
}

/**
 * The one exception to the set-aside thesis (core/visible.ts): Focus shows it from untouched sample records only.
 * null, so no row at all, as soon as anything in the project was made or changed by the person.
 */
export function sampleThesis(data: AppData): { project: Project; tasks: Task[] } | null {
  const project = data.focus.projects.find((p) => p.id === THESIS);
  const tasks = data.focus.tasks.filter((t) => t.projectId === THESIS);
  const both = ['task-rca-1', 'task-rca-2'].every((id) => tasks.some((t) => t.id === id));
  return project && both && tasks.every(untouched) ? { project, tasks } : null;
}
