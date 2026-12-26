// What a set of weighted sets looks like on the still figure: how strongly each muscle shows, and the three labels. Home and the profile.
import { MUSCLE_GROUPS, type MuscleGroup, type MuscleSets } from '../core/types';
import type { Label, Lit, View } from '../figure/layers';

// Muscles that side of the figure cannot show plainly, so a label would point at nothing.
const HIDDEN: Record<View, readonly MuscleGroup[]> = { front: ['back', 'triceps', 'glutes', 'hamstrings'], back: ['chest', 'biceps', 'core', 'quads'] };

/** Each muscle as a share of the most worked one, and the most worked three seen from that side with their sets. */
export function onFigure(sets: Partial<MuscleSets>, view: View): { lit: Lit; labels: Label[] } {
  const worked = MUSCLE_GROUPS.filter((m) => (sets[m] ?? 0) > 0);
  const most = Math.max(...worked.map((m) => sets[m]!));
  return {
    lit: Object.fromEntries(worked.map((m) => [m, sets[m]! / most])),
    labels: worked
      .filter((m) => !HIDDEN[view].includes(m))
      .sort((a, b) => sets[b]! - sets[a]!)
      .slice(0, 3)
      .map((m) => ({ muscle: m, text: `${m[0]!.toUpperCase()}${m.slice(1)}, ${sets[m]} ${sets[m] === 1 ? 'set' : 'sets'}` })),
  };
}
