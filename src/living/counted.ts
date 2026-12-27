// The lines that need no model: counted from the saved data, offline and over the limit too.
import type { AppData, DayKey } from '../core/types';
import type { LivingPage, Passage } from './types';

export interface Counted {
  /** For a project: its tasks still open, and the next day one is due. */
  openTasks?: number;
  nextDue?: DayKey;
  notes: number;
  since?: DayKey;
  last?: DayKey;
}

/** `passages` are the ones the page is about, oldest first. */
export function counted(page: LivingPage, data: Pick<AppData, 'focus'>, passages: Passage[], today: DayKey): Counted {
  const found: Counted = { notes: new Set(passages.map((p) => p.source)).size };
  if (passages.length) {
    found.since = passages[0]!.date;
    found.last = passages.at(-1)!.date;
  }
  if (page.kind === 'project' && page.ref) {
    const open = data.focus.tasks.filter((t) => t.projectId === page.ref && t.status === 'active');
    found.openTasks = open.length;
    // An overdue task is still the next one due, and is said as such by its date.
    const due = open.flatMap((t) => t.due ?? []).sort();
    found.nextDue = due.find((day) => day >= today) ?? due.at(-1);
  }
  return found;
}
