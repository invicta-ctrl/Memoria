// Brings saved data from an earlier schema up to the current one. The result still goes through isAppData.
import { hardest, sessionLoad } from './rules';
import type { AppData, FuelDay, Note, WorkoutSession } from './types';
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

/** STEPS[0] takes version 1 to version 2, and so on. */
const STEPS = [toVersion2, toVersion3, toVersion4, toVersion5];

export const CURRENT_VERSION = STEPS.length + 1;

/** null for a version this build does not know. Damaged data may throw. */
export function migrate(version: number, data: AppData): AppData | null {
  if (!Number.isInteger(version) || version < 1 || version > CURRENT_VERSION) return null;
  return STEPS.slice(version - 1).reduce((value, step) => step(value), data);
}
