// Brings saved data from an earlier schema up to the current one. The result still goes through isAppData.
import { withMap } from './mind-map';
import { hardest, sessionLoad } from './rules';
import type { AppData, FuelDay, Habit, Note, WorkoutSession } from './types';
import { linkWorkouts } from './workouts';

/** Version 1 did not keep what a session added, or which day targets were chosen by hand. */
function toVersion2(data: AppData): AppData {
  const sessions: WorkoutSession[] = data.body.sessions.map((s) => ({ ...s, ...sessionLoad(s, data.body) }));
  const fuelDays: FuelDay[] = data.body.fuelDays.map((f) => {
    const fromSessions = hardest(...sessions.filter((s) => s.date === f.date).map((s) => s.intensity));
    // A level that the day's workouts do not explain was chosen by hand.
    return f.intensity === fromSessions ? f : { ...f, hand: f.intensity };
  });
  return { ...data, body: { ...data.body, sessions, fuelDays } };
}

/** A note as versions 1 and 2 kept it. */
interface OldNote extends Omit<Note, 'blocks'> {
  own: string;
  derived?: string;
  thoughts: { id: string; at: string; text: string }[];
}

/** Version 2 told the person's words from a machine's only by where they were. Now each text says whose it is. */
function toVersion3(data: AppData): AppData {
  const notes = (data.notes as unknown as OldNote[]).map(({ own, derived, thoughts, ...note }): Note => ({
    ...note,
    blocks: [
      { id: `${note.id}-1`, kind: 'original', by: 'me', text: own, at: note.createdAt },
      ...(derived ? [{ id: `${note.id}-2`, kind: 'derived', by: 'ai', text: derived, at: note.createdAt } as const] : []),
      ...thoughts.map((t) => ({ ...t, kind: 'thought', by: 'me' }) as const),
    ],
  }));
  return { ...data, notes };
}

/** Version 4 keeps what the person decided about the training plan. */
const toVersion4 = (data: AppData): AppData => ({ ...data, body: { ...data.body, plan: [] } });

/** Version 5 keeps saved workouts. The lift days already in the weekly plan become them. */
const toVersion5 = (data: AppData): AppData => ({ ...data, body: { ...data.body, ...linkWorkouts(data.body.split, data.settings.restSeconds) } });

/** The ten sample habits as version 5 named them, and what version 6 gave each. */
const SAMPLE_HABITS: Record<string, [old: string, add: Partial<Habit>]> = {
  'habit-sleep': ['Sleep 8 hours', { icon: 'moon' }],
  'habit-train': ['Train', { icon: 'barbell' }],
  'habit-fuel': ['Fuel to target', { icon: 'fork-knife' }],
  'habit-capture': ['Capture one note', { icon: 'note' }],
  'habit-deepwork': ['One deep work block', { icon: 'focus', days: [1, 2, 3, 4, 5] }],
  'habit-reset': ['Mental reset', { icon: 'wind' }],
  'habit-study': ['CELE review', { icon: 'study', target: 5, unit: 'problems', step: 1, days: [1, 2, 3, 4, 5, 6] }],
  'habit-water': ['Drink 3 liters', { icon: 'drop', label: 'Drink water', target: 3, unit: 'L', step: 0.25 }],
  'habit-read': ['Read 20 minutes', { icon: 'book', label: 'Read', target: 20, unit: 'min', step: 5 }],
  'habit-plan': ['Plan tomorrow', { icon: 'list' }],
};

/** Version 6 keeps amounts and skipped days. A sample habit that was renamed is left alone, and no history changes. */
function toVersion6(data: AppData): AppData {
  const habits = data.rhythm.habits.map((h): Habit => {
    const sample = SAMPLE_HABITS[h.id];
    return sample && sample[0] === h.label ? { ...h, ...sample[1] } : h;
  });
  return { ...data, rhythm: { ...data.rhythm, habits, logs: [] } };
}

/** Version 7 makes a topic of every [[link]] that names nothing else, and works out the map and its pillars again. */
const toVersion7 = (data: AppData): AppData => withMap({ ...data, topics: [], noteLinks: [] });

/**
 * Version 8 lets a voice note have no words yet, with the machine's words added when they come. Nothing saved before
 * changes: the number only keeps a build from before from showing such a note as an empty one and writing over it.
 */
const toVersion8 = (data: AppData): AppData => data;

/** Version 9 keeps living notes: pages of their own, their lines and history. Nothing that was there changes. */
// Pages a trial build saved under the number 8, before voice notes took it, are kept.
const addLiving = (data: AppData): AppData => ({ ...data, living: data.living ?? { pages: [], lines: [], changes: [] } });

/** STEPS[0] takes version 1 to version 2, and so on. */
const STEPS = [toVersion2, toVersion3, toVersion4, toVersion5, toVersion6, toVersion7, toVersion8, addLiving];

export const CURRENT_VERSION = STEPS.length + 1;

/** null for a version this build does not know. Damaged data may throw. */
export function migrate(version: number, data: AppData): AppData | null {
  if (!Number.isInteger(version) || version < 1 || version > CURRENT_VERSION) return null;
  return STEPS.slice(version - 1).reduce((value, step) => step(value), data);
}
