// Which pictures make up the still figure, and where things sit on them (README.md beside this). No React here.
import { MUSCLE_GROUPS, type MuscleGroup } from '../core/types';

export type View = 'front' | 'back';
export type Crop = 'full' | 'torso' | 'legs';
export type Theme = 'light' | 'dark';
/** How strongly each muscle shows, 0 to 1. */
export type Lit = Partial<Record<MuscleGroup, number>>;
export interface Label {
  muscle: MuscleGroup;
  /** Short. What follows a comma goes on a second line. */
  text: string;
}

/** The standing front and back: 600 pixels for each metre, as every pose (poses.json has the same numbers). */
export const SIZE = { width: 494, height: 1066 };
/**
 * The band of the picture each crop keeps, from top to bottom as shares of its height. A crop keeps the whole width,
 * so no picture is ever wider than its box.
 */
export const CROPS: Record<Crop, { top: number; bottom: number }> = {
  full: { top: 0, bottom: 1 },
  torso: { top: 0, bottom: 0.53 },
  legs: { top: 0.43, bottom: 1 },
};

// ?no-inline: the smallest layers are under Vite's inline limit, and a picture inside the script would weigh on every screen.
const FILES = import.meta.glob<string>('./still/{light,dark}-*.webp', { eager: true, query: '?no-inline', import: 'default' });

/** The plain figure, then one layer for each lit muscle that can be seen from that side. */
export function layers(theme: Theme, view: View, lit: Lit): { part: MuscleGroup | 'figure'; src: string; opacity: number }[] {
  return (['figure', ...MUSCLE_GROUPS] as const).flatMap((part) => {
    const src = FILES[`./still/${theme}-${view}-${part}.webp`];
    const opacity = part === 'figure' ? 1 : Math.min(1, lit[part] ?? 0);
    return src && opacity > 0 ? [{ part, src, opacity }] : [];
  });
}

// The side each muscle is plain to see from. Front triceps, for one, is only a sliver.
const PLAIN: Record<View, readonly MuscleGroup[]> = {
  front: ['chest', 'shoulders', 'biceps', 'forearms', 'core', 'quads', 'calves'],
  back: ['back', 'shoulders', 'triceps', 'forearms', 'glutes', 'hamstrings', 'calves'],
};

/** The side that shows most of these muscles; the front when it is even. */
export function bestView(muscles: readonly MuscleGroup[]): View {
  const count = (view: View) => muscles.filter((m) => PLAIN[view].includes(m)).length;
  return count('back') > count('front') ? 'back' : 'front';
}

/** The middle of each muscle on the figure's left side of the picture, from README.md. */
const SPOTS: Record<View, Partial<Record<MuscleGroup, [number, number]>>> = {
  front: { chest: [0.38, 0.24], back: [0.3, 0.3], shoulders: [0.21, 0.22], biceps: [0.23, 0.3], forearms: [0.21, 0.37], core: [0.4, 0.36], quads: [0.38, 0.61], calves: [0.36, 0.78] },
  back: { back: [0.4, 0.27], shoulders: [0.2, 0.22], triceps: [0.24, 0.28], forearms: [0.21, 0.39], core: [0.31, 0.36], glutes: [0.39, 0.47], quads: [0.3, 0.6], hamstrings: [0.39, 0.61], calves: [0.37, 0.77] },
};

/** The picture's share of the width when it has labels; the rest is theirs. */
export const PICTURE_SHARE = 0.66;

export interface Placed extends Label {
  /** The dot on the muscle, as shares of the whole box. */
  x: number;
  y: number;
  /** The height the line ends at, where the label stands. */
  at: number;
}

/** Up to three labels beside the picture, top to bottom, each at its muscle's height or pushed just clear of the next. */
export function placeLabels(view: View, labels: readonly Label[], crop: Crop): Placed[] {
  const { top, bottom } = CROPS[crop];
  const placed = labels
    .flatMap((label) => {
      const spot = SPOTS[view][label.muscle];
      if (!spot) return [];
      // The labels are on the right, so the dot is on the mirrored side.
      const y = (spot[1] - top) / (bottom - top);
      return y >= 0 && y <= 1 ? [{ ...label, x: (1 - spot[0]) * PICTURE_SHARE, y, at: y }] : [];
    })
    .slice(0, 3)
    // Top to bottom, and of two dots at about one height the one nearer the labels goes first, so that no two lines
    // cross (the unit test tries every three muscles).
    .sort((a, b) => a.y - b.y - (0.15 / (bottom - top)) * (a.x - b.x));
  // Two lines of small text on a box 256 px wide, which is what a 320 px phone leaves.
  const gap = 0.1 / (bottom - top);
  placed.forEach((label, i) => { label.at = Math.max(label.at, i ? placed[i - 1]!.at + gap : gap / 2); });
  for (let i = placed.length - 1; i >= 0; i -= 1) placed[i]!.at = Math.min(placed[i]!.at, (placed[i + 1]?.at ?? 1 + gap / 2) - gap);
  return placed;
}
