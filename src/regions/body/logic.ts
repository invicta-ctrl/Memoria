// Body's own pure rules: the lift draft, previous-session recall, run pace and the week scrubber.
import { addDays, fromDayKey, weekStart } from '../../core/dates';
import type { AppData, DayKey, MuscleGroup, SetLog, SplitSession, WorkoutSession } from '../../core/types';

export const MUSCLE_LABELS: Record<MuscleGroup, string> = { chest: 'Chest', back: 'Back', shoulders: 'Shoulders', biceps: 'Biceps', triceps: 'Triceps', forearms: 'Forearms', core: 'Core', glutes: 'Glutes', quads: 'Quads', hamstrings: 'Hamstrings', calves: 'Calves' };

/** "Dec 21" */
export const shortDate = (day: DayKey): string => fromDayKey(day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export interface DraftSet {
  exerciseId: string;
  reps: string;
  loadKg: string;
  done: boolean;
}

/** One row per planned set, filled with last time's numbers where there are any. */
export function draftFor(session: SplitSession, previous?: WorkoutSession): DraftSet[] {
  return session.exercises.flatMap((planned) => {
    const last = previous?.sets.filter((s) => s.exerciseId === planned.exerciseId) ?? [];
    return Array.from({ length: planned.sets }, (_, i) => {
      const from = last[i] ?? last.at(-1);
      return { exerciseId: planned.exerciseId, reps: String(from?.reps ?? planned.reps), loadKg: String(from?.loadKg ?? planned.loadKg ?? 0), done: false };
    });
  });
}

/** A typed number, or NaN for a blank, which Number() would read as 0. */
export const typed = (text: string): number => (text.trim() ? Number(text) : Number.NaN);

/** The sets marked done. null when one of them has a number that cannot be saved. */
export function doneSets(draft: DraftSet[]): SetLog[] | null {
  const sets = draft.filter((s) => s.done).map((s) => ({ exerciseId: s.exerciseId, reps: typed(s.reps), loadKg: typed(s.loadKg) }));
  return sets.every((s) => Number.isInteger(s.reps) && s.reps >= 1 && s.reps <= 1000 && s.loadKg >= 0 && s.loadKg <= 1000) ? sets : null;
}

/** "6 x 60 kg, 6 x 60 kg" folded to "2 x 6 at 60 kg". Empty when the exercise was not done. */
export function recall(previous: WorkoutSession | undefined, exerciseId: string): string {
  const groups: { count: number; reps: number; loadKg: number }[] = [];
  for (const set of previous?.sets.filter((s) => s.exerciseId === exerciseId) ?? []) {
    const last = groups.at(-1);
    if (last && last.reps === set.reps && last.loadKg === set.loadKg) last.count += 1;
    else groups.push({ count: 1, reps: set.reps, loadKg: set.loadKg });
  }
  return groups.map((g) => `${g.count} × ${g.reps}${g.loadKg ? ` at ${g.loadKg} kg` : ''}`).join(', ');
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

/** The sessions of the split already logged in the week of `today`, by split id. */
export function doneThisWeek(data: AppData, today: DayKey): Set<string> {
  const start = weekStart(today);
  const end = addDays(start, 6);
  return new Set(data.body.sessions.flatMap((s) => (s.splitId && s.date >= start && s.date <= end ? [s.splitId] : [])));
}
