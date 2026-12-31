// Pulse's own derived values. Anything another region needs lives in core/rules.ts.
import { plannedOn } from '../../core/habits';
import { noteTitle } from '../../core/notes';
import { addDays, dayKey, fromDayKey, lastDays } from '../../core/dates';
import { consistency, habitsDoneOn, openLoops, SLEEP_GATE_HOURS, splitFor } from '../../core/rules';
import { href } from '../../core/router';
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

/** The open loops under the day they are due: by tomorrow, within a week, and the rest. */
export function loopGroups<T extends { due?: DayKey }>(loops: T[], today: DayKey): { label: string; loops: T[] }[] {
  const soon = addDays(today, 1);
  const week = addDays(today, 7);
  return [
    { label: 'By tomorrow', loops: loops.filter((l) => l.due && l.due <= soon) },
    { label: 'Next 7 days', loops: loops.filter((l) => l.due && l.due > soon && l.due <= week) },
    { label: 'Later', loops: loops.filter((l) => !l.due || l.due > week) },
  ].filter((group) => group.loops.length);
}

export interface RailItem {
  id: string;
  /** HH:MM, or a word for what has no time today. */
  time: string;
  /** Set for what is not today. */
  day?: string;
  title: string;
  note: string;
  area: 'body' | 'notes' | 'rhythm';
  /** done: it happened. due: its time passed unlogged. later: still to come. */
  state: 'done' | 'due' | 'later';
  /** Where pressing the row goes. */
  href: string;
  /** The split session its Log button opens the logger for. */
  log?: string;
}

const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const clock = (at: Date): string => `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;

/** Today in time order, split at now: sessions, meals and notes, then what has no time yet. */
export function rail(data: AppData, now: Date): { past: RailItem[]; ahead: RailItem[]; now: string } {
  const today = dayKey(now);
  const time = clock(now);
  const timed: RailItem[] = [];
  const sessions = data.body.sessions.filter((s) => s.date === today);
  const planned = splitFor(data, today);
  for (const s of planned) {
    const logged = sessions.some((done) => done.splitId === s.id);
    timed.push({ id: s.id, time: s.time, title: s.title, note: logged ? 'Logged' : s.time <= time ? 'Not logged' : 'Planned', area: 'body', href: href('body'), state: logged ? 'done' : s.time <= time ? 'due' : 'later', ...(logged ? {} : { log: s.id }) });
  }
  for (const s of sessions) if (!planned.some((p) => p.id === s.splitId)) timed.push({ id: s.id, time: clock(new Date(s.completedAt)), title: s.title, note: 'Logged', area: 'body', href: href('body'), state: 'done' });
  for (const m of data.body.meals) if (m.date === today) timed.push({ id: m.id, time: clock(new Date(m.at)), title: m.name, note: `${m.kcal} kcal, ${m.proteinG} g protein`, area: 'body', href: href('body', 'fuel'), state: 'done' });
  for (const n of data.notes) if (n.date === today) timed.push({ id: n.id, time: clock(new Date(n.createdAt)), title: n.private ? 'Private note' : noteTitle(n), note: n.source === 'voice' ? 'Voice note' : 'Note', area: 'notes', href: href('notes', n.id), state: 'done' });
  timed.sort((a, b) => a.time.localeCompare(b.time));

  const ahead = timed.filter((i) => i.time > time);
  const open = plannedOn(data, today).length - habitsDoneOn(data, today);
  if (open) ahead.push({ id: 'habits', time: 'Later', title: `${open} ${open === 1 ? 'habit' : 'habits'} still open`, note: 'No set time', area: 'rhythm', href: href('rhythm'), state: 'later' });
  const next = splitFor(data, addDays(today, 1))[0];
  if (next) ahead.push({ id: `next-${next.id}`, time: next.time, day: weekday.format(fromDayKey(addDays(today, 1))), title: next.title, note: 'Tomorrow', area: 'body', href: href('body'), state: 'later' });
  return { past: timed.filter((i) => i.time <= time), ahead, now: time };
}
