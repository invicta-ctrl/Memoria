// Which pose picture stands for an exercise or a session, and where its file is. No React here.
// The rule is section 8 of docs/looks/figure/poses.md: the light is baked into a picture, so a pose stands for an
// exercise only when it tells the truth about its muscles.
import type { Exercise, MuscleGroup, SessionType } from '../core/types';
import type { Theme } from './layers';
import data from './poses.json';

export type PictureId = keyof typeof data;
export type PoseId = Exclude<PictureId, 'front' | 'back'>;

export interface Picture {
  /** Pixels of the file. */
  w: number;
  h: number;
  /** Pixels for each metre, the same for every picture. */
  ppm: number;
  /** The row of the floor. Pictures side by side stand on it. */
  floorRow: number;
  /** The muscles in full light. */
  full?: string[];
}

export const PICTURES: Record<PictureId, Picture> = data;

/** What the body is doing, for a screen reader. In the order of section 1: an earlier pose wins a tie. */
const MOMENTS: Record<PoseId, string> = {
  run: 'mid-stride in a run',
  squat: 'at the bottom of a squat',
  bench: 'pressing a bar from a flat bench',
  press: 'holding a bar overhead',
  pullup: 'at the top of a pull-up',
  deadlift: 'at the start of a deadlift',
  curl: 'curling two dumbbells',
  lunge: 'at the bottom of a lunge',
  plank: 'holding a plank with a weight on the back',
  row: 'rowing a bar, bent over',
  rdl: 'at the bottom of a Romanian deadlift',
  bjj: 'in a technical stand-up',
  pushdown: 'pushing a cable bar down',
  lateral: 'raising two dumbbells to the sides',
};
const IDS = Object.keys(MOMENTS) as PoseId[];
const list = new Intl.ListFormat('en', { type: 'conjunction' });
/** The picture in words: the moment, then what the exercise works. Without a pose, the standing figure's. */
export function poseWords(id: PoseId | null, muscles: readonly MuscleGroup[]): string {
  return `${id ? `Figure ${MOMENTS[id]}.` : 'Body figure.'}${muscles.length ? ` Works ${list.format(muscles)}.` : ''}`;
}

// The first rule that fits wins, so the narrower name stands before the wider one (motions.ts of feat/live-figure).
const WORDS: [RegExp, PoseId | null][] = [
  [/\b(rdls?|romanian|stiff legs? dead ?lifts?|stiff legged)\b/, 'rdl'],
  [/dead ?lift/, 'deadlift'],
  [/lunge|split squat/, 'lunge'],
  [/squat/, 'squat'],
  [/incline.*(press|bench)|(press|bench).*incline/, 'bench'],
  // Named like a motion and nothing like it.
  [/\b(leg|hamstring|nordic|wrist) (press|curls?)\b|upright row/, null],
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

/** The pose of an exercise, or null when only the standing figure is honest about it. */
export function poseFor(exercise?: Pick<Exercise, 'id' | 'name' | 'primary'>): PoseId | null {
  const first = exercise?.primary[0];
  if (!exercise || !first) return null;
  const lights = (id: PoseId) => (PICTURES[id].full ?? []) as MuscleGroup[];
  // By its own id (the sample exercises), then by the words of its name, kept only if the picture lights what it works first.
  const own = exercise.id === 'incline' ? 'bench' : (IDS as string[]).includes(exercise.id) ? (exercise.id as PoseId) : undefined;
  const named = own ?? WORDS.find(([pattern]) => pattern.test(words(exercise.name)))?.[1];
  if (named && named !== 'run' && named !== 'bjj' && lights(named).includes(first)) return named;
  // By muscles: everything the picture lights in full is primary here, the first primary among them.
  const fit = IDS.filter((id) => id !== 'run' && id !== 'bjj' && lights(id).includes(first) && lights(id).every((m) => exercise.primary.includes(m)));
  return fit.sort((a, b) => lights(b).length - lights(a).length)[0] ?? null;
}

/** A run or a class has a picture of its own; a lift takes its first exercise's. */
export const sessionPose = (type: SessionType, first?: Parameters<typeof poseFor>[0]): PoseId | null => (type === 'lift' ? poseFor(first) : type);

/**
 * The picture of a whole workout, on its card and on Home: of the first exercise whose pose lights the tagged muscle
 * in full, else of the first that has a pose. Without either, the standing figure, described by the first exercise.
 */
export function workoutPose<E extends Pick<Exercise, 'id' | 'name' | 'primary'>>(exercises: readonly (E | undefined)[], tag?: MuscleGroup): { exercise: E | undefined; pose: PoseId | null } {
  const posed = exercises.flatMap((exercise) => {
    const pose = poseFor(exercise);
    return pose ? [{ exercise, pose }] : [];
  });
  return posed.find(({ pose }) => tag && PICTURES[pose].full?.includes(tag)) ?? posed[0] ?? { exercise: exercises[0], pose: null };
}

// ?no-inline as for the layers. Only the theme on screen is ever asked for.
const FILES = import.meta.glob<string>('./poses/{light,dark}-*.webp', { eager: true, query: '?no-inline', import: 'default' });
export const poseFile = (theme: Theme, id: PoseId): string => FILES[`./poses/${theme}-${id}.webp`]!;
