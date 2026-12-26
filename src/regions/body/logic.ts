// Body's own pure rules: the lift draft, previous-session recall, the builder's lines and drafts, run pace and the week scrubber.
import { fromDayKey, weekStart } from '../../core/dates';
import { splitFor } from '../../core/rules';
import { formatClock } from '../../core/countdown';
import type { AppData, BodyMorph, BodySnapshot, DayKey, MuscleGroup, RunLog, SetLog, SplitSession, WorkoutItem, WorkoutSession } from '../../core/types';
import { LIMITS } from '../../core/workouts';
import { weekPlan, type WeekSession } from './plan';

export const MUSCLE_LABELS: Record<MuscleGroup, string> = { chest: 'Chest', back: 'Back', shoulders: 'Shoulders', biceps: 'Biceps', triceps: 'Triceps', forearms: 'Forearms', core: 'Core', glutes: 'Glutes', quads: 'Quads', hamstrings: 'Hamstrings', calves: 'Calves' };

/** "Dec 21" */
export const shortDate = (day: DayKey): string => fromDayKey(day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export interface DraftSet {
  exerciseId: string;
  /** Which exercise of the session, since one may be in it twice. */
  item: number;
  reps: string;
  /** Only for a set by time. */
  seconds?: string;
  loadKg: string;
  done: boolean;
}

/** One row per planned set, with exactly what was written. */
export function draftFor(session: SplitSession): DraftSet[] {
  return session.exercises.flatMap((planned, item) =>
    Array.from({ length: planned.sets }, () => ({ exerciseId: planned.exerciseId, item, reps: String(planned.reps), ...(planned.seconds === undefined ? {} : { seconds: String(planned.seconds) }), loadKg: String(planned.loadKg ?? 0), done: false })),
  );
}

export interface ShapeDraft {
  month: string;
  heightCm: string;
  weightKg: string;
  morph: BodyMorph;
}

/** The monthly shape as its form starts. Height and weight are blank until the person has saved them: none is made up. */
export const shapeDraft = (month: string, saved?: BodySnapshot): ShapeDraft => ({
  month,
  heightCm: String(saved?.heightCm ?? ''),
  weightKg: String(saved?.weightKg ?? ''),
  morph: saved?.morph ?? { bodyFat: 0.5, shoulders: 0.5, waist: 0.5, muscle: 0.5 },
});

/** The height the 3D figure is drawn at as it is. */
export const REFERENCE_HEIGHT_CM = 170;

/** A slider from 0 to 1 as a morph target of figure.glb: the middle is the body as drawn, the ends are -1 and 1. */
export const influence = (value: number): number => (value - 0.5) * 2;

/** A typed number, or NaN for a blank, which Number() would read as 0. */
export const typed = (text: string): number => (text.trim() ? Number(text) : Number.NaN);

/** The sets marked done. null when one of them has a number that cannot be saved. */
export function doneSets(draft: DraftSet[]): SetLog[] | null {
  const sets = draft.filter((s) => s.done).map((s) => ({ exerciseId: s.exerciseId, reps: typed(s.reps), loadKg: typed(s.loadKg), ...(s.seconds === undefined ? {} : { seconds: typed(s.seconds) }) }));
  return sets.every((s) => Number.isInteger(s.reps) && s.reps >= 1 && s.reps <= 1000 && s.loadKg >= 0 && s.loadKg <= 1000 && (s.seconds === undefined || (s.seconds >= 1 && s.seconds <= 3600))) ? sets : null;
}

/** The newest session that did an exercise, before a day when one is given. */
export function lastSession(data: AppData, exerciseId: string, before?: DayKey): WorkoutSession | undefined {
  return data.body.sessions
    .filter((s) => (!before || s.date < before) && s.sets.some((set) => set.exerciseId === exerciseId))
    .sort((a, b) => b.date.localeCompare(a.date) || b.completedAt.localeCompare(a.completedAt))[0];
}

const amount = (set: { reps?: number; seconds?: number }) => (set.seconds === undefined ? String(set.reps) : `${set.seconds} s`);

/** "6 x 60 kg, 6 x 60 kg" folded to "2 x 6 at 60 kg". Empty when the exercise was not done. */
export function recall(previous: WorkoutSession | undefined, exerciseId: string): string {
  const groups: { count: number; what: string; loadKg: number }[] = [];
  for (const set of previous?.sets.filter((s) => s.exerciseId === exerciseId) ?? []) {
    const last = groups.at(-1);
    if (last && last.what === amount(set) && last.loadKg === set.loadKg) last.count += 1;
    else groups.push({ count: 1, what: amount(set), loadKg: set.loadKg });
  }
  return groups.map((g) => `${g.count} × ${g.what}${g.loadKg ? ` at ${g.loadKg} kg` : ''}`).join(', ');
}

/** "Last time 20 kg: 10, 10, 10". Empty when there are no sets. */
export function lastLine(sets: SetLog[]): string {
  const [first] = sets;
  if (!first) return '';
  if (sets.some((s) => s.loadKg !== first.loadKg)) return `Last time: ${sets.map((s) => `${s.loadKg} kg × ${amount(s)}`).join(', ')}`;
  return `Last time${first.loadKg ? ` ${first.loadKg} kg` : ''}: ${sets.map(amount).join(', ')}`;
}

/** A closed exercise of the builder: "3 × 10 · 45 kg · rest 1:30". */
export const itemLine = (item: WorkoutItem, restSec: number): string =>
  [`${item.sets} × ${amount(item)}`, item.loadKg === undefined ? '' : `${item.loadKg} kg`, `rest ${formatClock(item.restSec ?? restSec)}`].filter(Boolean).join(' · ');

/** An exercise as it is added: 3 × 10 with no weight, or the numbers of the last logged sets. */
export function newItem(id: string, exerciseId: string, last: SetLog[]): WorkoutItem {
  const set = last.at(-1);
  const within = (key: 'sets' | 'reps' | 'seconds', n: number) => Math.min(LIMITS[key][1], Math.max(LIMITS[key][0], Math.round(n)));
  return {
    id,
    exerciseId,
    sets: set ? within('sets', last.length) : 3,
    ...(set?.seconds === undefined ? { reps: set ? within('reps', set.reps) : 10 } : { seconds: within('seconds', set.seconds) }),
    ...(set?.loadKg ? { loadKg: set.loadKg } : {}),
  };
}

/** What the builder holds before it is saved, and what its draft keeps. */
export interface WorkoutForm {
  name: string;
  restSec: number;
  items: WorkoutItem[];
  weekdays: number[];
}

/** A kept draft. null when there is none, or it is not one. Its numbers are checked on saving. */
export function parseForm(text: string): WorkoutForm | null {
  try {
    const form = JSON.parse(text) as WorkoutForm;
    const shaped = typeof form.name === 'string' && typeof form.restSec === 'number' && Array.isArray(form.weekdays) && form.weekdays.every((d) => typeof d === 'number') && Array.isArray(form.items);
    return shaped && form.items.every((i) => typeof i?.id === 'string' && typeof i.exerciseId === 'string' && typeof i.sets === 'number') ? form : null;
  } catch {
    return null;
  }
}

/** Seconds per km as "6:30 /km". */
export function formatPace(secPerKm: number): string {
  const whole = Math.round(secPerKm);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')} /km`;
}

/**
 * The pace to aim for today from last time's run. A run already logged under heat adjust is taken as it is,
 * so the slowdown is not counted twice.
 */
export function targetPace(previous: WorkoutSession | undefined, factor: number): number | undefined {
  const run = previous?.run;
  if (!run || run.distanceKm <= 0) return undefined;
  return (run.durationSec / run.distanceKm) * (run.heatAdjusted ? 1 : factor);
}

/** Every week on record plus this one, oldest first. */
export function weekOptions(data: AppData, today: DayKey): DayKey[] {
  const current = weekStart(today);
  return [...new Set([...data.body.weekly.map((w) => w.weekStart), current])].filter((w) => w <= current).sort();
}

const pad = (n: number) => String(n).padStart(2, '0');
export const clock = (date: Date): string => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

/** "31:40", or "1:02:05" from an hour. */
export function formatTime(seconds: number): string {
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), Math.round(seconds % 60)];
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** Seconds from "31:40", "1:02:05" or plain minutes such as "32". NaN when it is none of them. */
export function parseTime(text: string): number {
  const parts = text.trim().split(/[:.]/);
  if (parts.length > 3 || parts.some((p) => !/^\d{1,3}$/.test(p)) || parts.slice(1).some((p) => Number(p) > 59)) return Number.NaN;
  return parts.length === 1 ? Number(parts[0]) * 60 : parts.reduce((sum, p) => sum * 60 + Number(p), 0);
}

/** What a planned session holds, in a few words. */
export const detail = (s: SplitSession): string => (s.run ? `${s.run.distanceKm} km ${s.run.kind}` : s.type === 'lift' ? `${s.exercises.length} lifts` : 'Mat class');

/** What a logged session came to. */
export function outcome(s: WorkoutSession): string {
  const lifts = new Set(s.sets.map((set) => set.exerciseId)).size;
  const what = s.run ? `${s.run.distanceKm} km · ${formatTime(s.run.durationSec)}` : [lifts ? `${lifts} ${lifts === 1 ? 'lift' : 'lifts'}` : '', `${s.durationMin} min`].filter(Boolean).join(' · ');
  return s.effort ? `${what} · effort ${s.effort}` : what;
}

/** A run that is probably the same one: that day, about that far and, where both say so, about that time. */
export function sameRun(data: AppData, run: RunLog, date: DayKey, but?: string): WorkoutSession | undefined {
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  return data.body.sessions.find((s) => {
    if (s.id === but || s.date !== date || !s.run) return false;
    if (Math.abs(s.run.distanceKm - run.distanceKm) > Math.max(0.2, run.distanceKm * 0.05)) return false;
    return !s.run.start || !run.start || Math.abs(minutes(s.run.start) - minutes(run.start)) <= 20;
  });
}

export type TimelineItem = { id: string; time: string } & (
  | { kind: 'done'; session: WorkoutSession }
  | { kind: 'meals'; names: string[]; kcal: number }
  /** `next` is the first of the day that is not done. */
  | { kind: 'planned'; plan: WeekSession; next: boolean }
);

/** The day in time order: what was done, what was eaten and what is still set for it. */
export function timeline(data: AppData, today: DayKey): TimelineItem[] {
  const items: TimelineItem[] = [];
  for (const session of data.body.sessions.filter((s) => s.date === today)) {
    const planned = data.body.split.find((s) => s.id === session.splitId);
    items.push({ id: session.id, kind: 'done', session, time: session.run?.start ?? planned?.time ?? clock(new Date(session.completedAt)) });
  }
  // Meals logged in the same quarter of an hour are one entry.
  for (const meal of data.body.meals.filter((m) => m.date === today).sort((a, b) => a.at.localeCompare(b.at))) {
    const time = clock(new Date(meal.at));
    const last = items.at(-1);
    if (last?.kind === 'meals' && last.id.startsWith(`${time.slice(0, 2)}${Math.floor(Number(time.slice(3)) / 15)}`)) {
      last.names.push(meal.name);
      last.kcal += meal.kcal;
    } else items.push({ id: `${time.slice(0, 2)}${Math.floor(Number(time.slice(3)) / 15)}-${meal.id}`, kind: 'meals', time, names: [meal.name], kcal: meal.kcal });
  }
  const week = weekPlan(data, today);
  const left = splitFor(data, today).filter((s) => !data.body.sessions.some((done) => done.date === today && done.splitId === s.id));
  left.forEach((split, i) => {
    const plan = week.find((s) => s.split.id === split.id);
    if (plan && plan.state !== 'done') items.push({ id: split.id, kind: 'planned', plan, next: i === 0, time: split.time });
  });
  return items.sort((a, b) => a.time.localeCompare(b.time));
}
