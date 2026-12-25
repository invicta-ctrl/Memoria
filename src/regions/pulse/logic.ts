// Pulse's own derived values. Anything another region needs lives in core/rules.ts.
import { addDays, fromDayKey, lastDays } from '../../core/dates';
import { consistency, openLoops, SLEEP_GATE_HOURS } from '../../core/rules';
import type { AppData, DayKey } from '../../core/types';
import type { StripDay } from '../../components';

/** Hours as typed, or null. An empty field is not zero hours. */
export function parseHours(text: string): number | null {
  const hours = Number(text);
  return text.trim() && hours >= 0 && hours <= 24 ? hours : null;
}

export const shortDay = (day: DayKey): string => fromDayKey(day).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });

export function dueLabel(due: DayKey, today: DayKey): string {
  if (due < today) return `Overdue since ${shortDay(due)}`;
  if (due === today) return 'Due today';
  return due === addDays(today, 1) ? 'Due tomorrow' : `Due ${shortDay(due)}`;
}

/** What the narrowed screen keeps: the priority and anything due by tomorrow, three at most. */
export function essentialLoops(data: AppData, today: DayKey) {
  const soon = addDays(today, 1);
  return openLoops(data, today).filter((loop) => loop.id === 'priority' || (loop.due !== undefined && loop.due <= soon)).slice(0, 3);
}

export interface Strip {
  label: string;
  summary: string;
  days: StripDay[];
}

export function strips(data: AppData, today: DayKey, count = 14): Strip[] {
  const days = lastDays(today, count);
  const habits = consistency(data, today, count);
  const done = habits.reduce((sum, d) => sum + d.done, 0);
  const total = habits.reduce((sum, d) => sum + d.total, 0);
  const slept = days.map((day) => ({ day, hours: data.sleep.find((s) => s.date === day)?.hours }));
  const trained = days.map((day) => ({ day, sessions: data.body.sessions.filter((s) => s.date === day).length }));
  return [
    {
      label: 'Habits',
      summary: `${total ? Math.round((done / total) * 100) : 0}% done`,
      days: habits.map((d) => ({ day: d.day, share: d.total ? d.done / d.total : 0, text: `${shortDay(d.day)}: ${d.done} of ${d.total} habits` })),
    },
    {
      label: 'Sleep',
      summary: `${slept.filter((s) => (s.hours ?? 0) >= SLEEP_GATE_HOURS).length} of ${count} nights at ${SLEEP_GATE_HOURS} h`,
      days: slept.map(({ day, hours }) => ({ day, share: (hours ?? 0) / SLEEP_GATE_HOURS, text: `${shortDay(day)}: ${hours === undefined ? 'no sleep logged' : `${hours} h slept`}` })),
    },
    {
      label: 'Training',
      summary: `${trained.filter((t) => t.sessions).length} of ${count} days`,
      days: trained.map(({ day, sessions }) => ({ day, share: sessions ? 1 : 0, text: `${shortDay(day)}: ${sessions} ${sessions === 1 ? 'session' : 'sessions'}` })),
    },
  ];
}
