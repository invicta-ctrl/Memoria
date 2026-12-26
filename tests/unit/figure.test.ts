import { describe, expect, it } from 'vitest';
import { MUSCLE_GROUPS, type MuscleGroup } from '../../src/core/types';
import { bestView, layers, PICTURE_SHARE, placeLabels, type Placed } from '../../src/figure/layers';

const parts = (...args: Parameters<typeof layers>) => layers(...args).map((l) => l.part);

describe('the still figure', () => {
  it('draws the plain figure, then only the lit muscles that side can show', () => {
    expect(parts('light', 'front', {})).toEqual(['figure']);
    expect(parts('light', 'front', { chest: 1, glutes: 1, core: 0 })).toEqual(['figure', 'chest']);
    expect(parts('light', 'back', { chest: 1, glutes: 0.5 })).toEqual(['figure', 'glutes']);
    expect(layers('light', 'front', { chest: 0.35 }).map((l) => l.opacity)).toEqual([1, 0.35]);
  });

  it('takes every file from the theme on screen', () => {
    for (const theme of ['light', 'dark'] as const) {
      for (const view of ['front', 'back'] as const) {
        const all = Object.fromEntries(MUSCLE_GROUPS.map((m) => [m, 1]));
        const drawn = layers(theme, view, all);
        // A file in its own right for each, and never inlined into the script.
        for (const { src, part } of drawn) {
          expect(src, part).toContain(`${theme}-${view}-${part}`);
          expect(src).not.toMatch(/^data:/);
        }
        // Each side has the plain figure and nine muscles.
        expect(drawn).toHaveLength(10);
      }
    }
  });

  it('picks the side that shows most of the muscles', () => {
    expect(bestView([])).toBe('front');
    expect(bestView(['chest', 'triceps'])).toBe('front');
    expect(bestView(['hamstrings', 'glutes', 'quads'])).toBe('back');
  });
});

/** Whether two straight lines cross, each from its dot to the label column. */
const cross = (a: Placed, b: Placed) => {
  const side = (ax: number, ay: number, bx: number, by: number, x: number, y: number) => Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax));
  const of = (l: Placed) => [l.x, l.y, PICTURE_SHARE, l.at] as const;
  return side(...of(a), b.x, b.y) !== side(...of(a), PICTURE_SHARE, b.at) && side(...of(b), a.x, a.y) !== side(...of(b), PICTURE_SHARE, a.at);
};

describe('labels', () => {
  it('stay in the box, clear of each other, with lines that never cross', () => {
    for (const crop of ['full', 'torso', 'legs'] as const) {
      for (const view of ['front', 'back'] as const) {
        const gap = crop === 'full' ? 0.099 : crop === 'torso' ? 0.188 : 0.175;
        for (const a of MUSCLE_GROUPS) for (const b of MUSCLE_GROUPS) for (const c of MUSCLE_GROUPS) {
          if (new Set([a, b, c]).size < 3) continue;
          const placed = placeLabels(view, [a, b, c].map((muscle: MuscleGroup) => ({ muscle, text: muscle })), crop);
          const where = `${crop} ${view} ${a} ${b} ${c}`;
          placed.forEach((label, i) => {
            expect(label.at, where).toBeGreaterThanOrEqual(0.04);
            expect(label.at, where).toBeLessThanOrEqual(0.96);
            expect(label.x, where).toBeLessThan(PICTURE_SHARE);
            if (i) expect(label.at - placed[i - 1]!.at, where).toBeGreaterThanOrEqual(gap);
            for (const other of placed.slice(i + 1)) expect(cross(label, other), where).toBe(false);
          });
        }
      }
    }
  });

  it('are at most three, and none for a muscle that side or crop does not show', () => {
    const four = (['chest', 'biceps', 'core', 'quads'] as const).map((muscle) => ({ muscle, text: muscle }));
    expect(placeLabels('front', four, 'full')).toHaveLength(3);
    expect(placeLabels('back', [{ muscle: 'chest', text: 'Chest' }], 'full')).toEqual([]);
    expect(placeLabels('front', [{ muscle: 'quads', text: 'Quads' }], 'torso')).toEqual([]);
  });
});
