// Which motion of live.glb an exercise uses, what it holds, and how the figure is framed for it. No three, no React.
import type { Exercise } from '../core/types';

export type MotionId = 'squat' | 'bench' | 'deadlift' | 'press' | 'row' | 'pullup' | 'incline' | 'rdl' | 'lunge' | 'curl' | 'pushdown' | 'lateral' | 'plank' | 'stand';
export type Prop = 'barbell' | 'dumbbells' | 'bench' | 'bar' | 'cable';

/**
 * The part of the body a screen shows: from `bottom` to `top` and `width` across, as shares of the standing height,
 * with 0 at the feet. It is known before the model is, so the still picture and the 3D body are framed alike.
 */
export interface Frame { bottom: number; top: number; width: number }

const FULL: Frame = { bottom: -0.02, top: 1.06, width: 0.62 };
/** A barbell is wider than the body. */
const WIDE: Frame = { ...FULL, width: 1.15 };
/** From the thighs up, for arm work: the body is large and the hands stay in view. */
const UPPER: Frame = { bottom: 0.36, top: 1.06, width: 0.62 };

export const MOTIONS: Record<MotionId, { props: readonly Prop[]; frame: Frame }> = {
  squat: { props: ['barbell'], frame: WIDE },
  bench: { props: ['barbell', 'bench'], frame: WIDE },
  deadlift: { props: ['barbell'], frame: WIDE },
  press: { props: ['barbell'], frame: { bottom: 0.36, top: 1.3, width: 1.15 } },
  row: { props: ['barbell'], frame: WIDE },
  pullup: { props: ['bar'], frame: { ...FULL, top: 1.35 } },
  incline: { props: ['dumbbells', 'bench'], frame: WIDE },
  rdl: { props: ['barbell'], frame: WIDE },
  lunge: { props: ['dumbbells'], frame: { ...FULL, width: 0.9 } },
  curl: { props: ['dumbbells'], frame: UPPER },
  pushdown: { props: ['cable'], frame: UPPER },
  lateral: { props: ['dumbbells'], frame: { ...UPPER, width: 1.05 } },
  plank: { props: [], frame: WIDE },
  stand: { props: [], frame: FULL },
};

// The first rule that fits wins, so the narrower name stands before the wider one.
const WORDS: [RegExp, MotionId][] = [
  [/\b(rdls?|romanian|stiff legs? dead ?lifts?|stiff legged)\b/, 'rdl'],
  [/dead ?lift/, 'deadlift'],
  [/lunge|split squat/, 'lunge'],
  [/squat/, 'squat'],
  [/incline.*(press|bench)|(press|bench).*incline/, 'incline'],
  // Named like a motion and nothing like it.
  [/\b(leg|hamstring|nordic|wrist) (press|curls?)\b|upright row/, 'stand'],
  [/(push|press) ?downs?\b/, 'pushdown'],
  [/bench press|chest press|\bbench$/, 'bench'],
  [/(overhead|shoulder|military|strict) press|\bohp\b/, 'press'],
  [/\b(pull|chin) ?ups?\b/, 'pullup'],
  [/\brows?\b/, 'row'],
  [/\bcurls?\b/, 'curl'],
  [/\b(lateral|side|lat) raises?\b/, 'lateral'],
  [/\bplanks?\b/, 'plank'],
];

// "Back Squat 5x5" and "Pull-ups" as words only.
const words = (name: string) => name.toLowerCase().replace(/\d+\s*[x×]\s*\d+/g, ' ').replace(/[^a-z]+/g, ' ').trim();

/** By the sample ids first, then by words in the exercise's own name, else a quiet standing body. */
export function motionFor(exercise?: Pick<Exercise, 'id' | 'name'>): MotionId {
  if (!exercise) return 'stand';
  if (Object.hasOwn(MOTIONS, exercise.id)) return exercise.id as MotionId;
  const name = words(exercise.name);
  return WORDS.find(([pattern]) => pattern.test(name))?.[1] ?? 'stand';
}

/** The motion's equipment, with the barbell or dumbbells the name asks for instead of the usual ones. */
export function propsFor(motion: MotionId, name = ''): Prop[] {
  const said = words(name);
  const swap: Partial<Record<Prop, Prop>> = /\b(db|dumbbells?)\b/.test(said) ? { barbell: 'dumbbells' } : /\b(bb|barbell|ez bar)\b/.test(said) ? { dumbbells: 'barbell' } : {};
  return MOTIONS[motion].props.map((prop) => swap[prop] ?? prop);
}

// Where the body stands in the still pictures (still/*.webp, 760 x 1640): head on row 47, feet on row 1626.
const FEET = 1626;
const HEIGHT = 1626 - 47;

/** A frame in rows of the still picture: how many are shown, how many across, and the one in the middle. */
export const stillFrame = ({ bottom, top, width }: Frame) => ({
  rows: (top - bottom) * HEIGHT,
  cols: width * HEIGHT,
  mid: FEET - ((top + bottom) / 2) * HEIGHT,
});
