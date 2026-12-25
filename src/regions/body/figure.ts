// The segmented placeholder body: one ellipsoid per part, in metres, facing +z. The 3D rig and the flat
// fallback both draw from this list, so they cannot disagree. No three.js here.
import type { BodyMorph, MuscleGroup } from '../../core/types';

export interface Part {
  muscle: MuscleGroup | null;
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  /** Follows the waist slider. */
  waist?: boolean;
  /** Moves out with the shoulder slider. */
  arm?: boolean;
}

const one = (muscle: MuscleGroup | null, y: number, z: number, rx: number, ry: number, rz: number, more: Partial<Part> = {}): Part => ({ muscle, x: 0, y, z, rx, ry, rz, ...more });
const pair = (muscle: MuscleGroup | null, x: number, y: number, z: number, rx: number, ry: number, rz: number, more: Partial<Part> = {}): Part[] => [-x, x].map((at) => ({ muscle, x: at, y, z, rx, ry, rz, ...more }));

export const PARTS: Part[] = [
  one(null, 1.68, 0, 0.1, 0.12, 0.11),
  one(null, 1.54, 0, 0.05, 0.07, 0.05),
  one(null, 1.25, 0, 0.17, 0.22, 0.09, { waist: true }),
  ...pair('chest', 0.085, 1.36, 0.07, 0.09, 0.075, 0.05),
  one('core', 1.14, 0.065, 0.095, 0.15, 0.045, { waist: true }),
  one('back', 1.31, -0.07, 0.17, 0.17, 0.055),
  one(null, 0.98, 0, 0.15, 0.1, 0.09, { waist: true }),
  ...pair('glutes', 0.072, 0.94, -0.07, 0.08, 0.095, 0.06),
  ...pair('shoulders', 0.22, 1.42, 0, 0.075, 0.08, 0.075, { arm: true }),
  ...pair('biceps', 0.255, 1.23, 0.028, 0.045, 0.13, 0.04, { arm: true }),
  ...pair('triceps', 0.255, 1.23, -0.028, 0.045, 0.13, 0.04, { arm: true }),
  ...pair('forearms', 0.29, 0.96, 0, 0.042, 0.15, 0.042, { arm: true }),
  ...pair(null, 0.31, 0.76, 0, 0.03, 0.055, 0.025, { arm: true }),
  ...pair('quads', 0.095, 0.7, 0.03, 0.075, 0.22, 0.06),
  ...pair('hamstrings', 0.095, 0.7, -0.035, 0.07, 0.21, 0.05),
  ...pair(null, 0.095, 0.48, 0, 0.05, 0.05, 0.05),
  ...pair(null, 0.095, 0.28, 0.025, 0.04, 0.19, 0.035),
  ...pair('calves', 0.095, 0.3, -0.015, 0.055, 0.16, 0.055),
  ...pair(null, 0.095, 0.04, 0.045, 0.05, 0.035, 0.1),
];

/** A part's place and size under the monthly sliders. 0.5 on every slider leaves it as drawn. */
export function morphPart(part: Part, morph: BodyMorph): Pick<Part, 'x' | 'rx' | 'rz'> {
  const fat = (morph.bodyFat - 0.5) * 0.4;
  const girth = 1 + (part.muscle ? (morph.muscle - 0.5) * 0.4 : 0) + fat * 0.5;
  const waist = part.waist ? (morph.waist - 0.5) * 0.5 + fat * 0.5 : 0;
  const width = part.arm ? 1 + (morph.shoulders - 0.5) * 0.3 : 1;
  return { x: part.x * width, rx: part.rx * (girth + waist), rz: part.rz * (girth + waist) };
}

export const REFERENCE_HEIGHT_CM = 170;
