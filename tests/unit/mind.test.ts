import { describe, expect, it } from 'vitest';
import { autoTier, cortexPoint, isBrain, lensOf, nearest, positions, recordHref, silhouette, tierFor, treemap } from '../../src/regions/mind/logic';
import { mindByPillar } from '../../src/core/rules';
import { PILLARS } from '../../src/core/types';
import { seed } from './helpers';

const strong = { webgl: true, caveat: false, cores: 8, memoryGb: 8 };

describe('the quality tier', () => {
  it('follows what the device can draw', () => {
    expect(autoTier(strong)).toBe('full');
    expect(autoTier({ webgl: true, caveat: false })).toBe('full');
    expect(autoTier({ ...strong, cores: 4 })).toBe('light');
    expect(autoTier({ ...strong, memoryGb: 2 })).toBe('light');
    expect(autoTier({ ...strong, saveData: true })).toBe('light');
    expect(autoTier({ ...strong, caveat: true })).toBe('flat');
    expect(autoTier({ ...strong, webgl: false })).toBe('flat');
  });

  it('takes a manual choice, but never 3D without WebGL', () => {
    expect(tierFor('full', 'flat', true)).toBe('full');
    expect(tierFor('auto', 'light', true)).toBe('light');
    expect(tierFor('full', 'full', false)).toBe('flat');
  });
});

describe('the layouts', () => {
  const { mind } = seed();

  it('place every node, inside the drawn area, and keep it there when others arrive', () => {
    for (const layout of ['cortex', 'clusters'] as const) {
      const places = positions(mind.nodes, layout);
      expect(places.size).toBe(mind.nodes.length);
      for (const [x, y] of places.values()) {
        expect(Math.abs(x)).toBeLessThan(1.95);
        expect(Math.abs(y)).toBeLessThan(1.35);
      }
    }
    const [first] = mind.nodes;
    expect(positions(mind.nodes.slice(0, 1), 'cortex').get(first!.id)).toEqual(positions(mind.nodes, 'cortex').get(first!.id));
  });

  it('draws the silhouette and cortex points with finite numbers', () => {
    expect(silhouette(100)).toHaveLength(100);
    expect([...silhouette(100).flat(), ...cortexPoint(0, 0), ...cortexPoint(1, 1)].every(Number.isFinite)).toBe(true);
  });

  it('picks the nearest node within reach of a tap', () => {
    const dots = [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 10, y: 0 }];
    expect(nearest(dots, 8, 0)).toBe('b');
    expect(nearest(dots, 100, 100)).toBeNull();
  });
});

describe('the treemap', () => {
  it('fills the box without gaps, larger values larger, and gives small ones room', () => {
    const tiles = treemap([{ key: 'a', value: 40 }, { key: 'b', value: 20 }, { key: 'c', value: 1 }, { key: 'd', value: 0 }]);
    const area = Object.fromEntries(tiles.map((t) => [t.key, t.w * t.h]));
    expect(tiles.map((t) => t.key).sort()).toEqual(['a', 'b', 'c']);
    expect(tiles.reduce((sum, t) => sum + t.w * t.h, 0)).toBeCloseTo(10_000);
    expect(area.a).toBeGreaterThan(area.b!);
    expect(area.c).toBeGreaterThan(1000);
  });

  it('keeps the sample pillars tappable and readable on a phone', () => {
    const groups = mindByPillar(seed().mind);
    const sizes = treemap(PILLARS.map((key) => ({ key, value: groups[key].length }))).map((t) => [t.key, Math.round(t.w * 3.58), Math.round(t.h * 3.2), groups[t.key].length]);
    console.log(JSON.stringify(sizes));
    for (const [, w, h] of sizes) expect(Math.min(w as number, h as number)).toBeGreaterThanOrEqual(64);
  });

  it('handles nothing and one', () => {
    expect(treemap([])).toEqual([]);
    expect(treemap([{ key: 'a', value: 3 }])).toEqual([{ key: 'a', x: 0, y: 0, w: 100, h: 100 }]);
  });
});

describe('links', () => {
  const { mind } = seed();
  const find = (id: string) => mind.nodes.find((n) => n.id === id)!;

  it('leads from a node to its record', () => {
    expect(recordHref(find('note:note-1'), mind)).toBe('#/notes/note-1');
    expect(recordHref(find('hub:body'), mind)).toBe('#/body');
    const task = mind.nodes.find((n) => n.kind === 'task')!;
    expect(recordHref(task, mind)).toBe(`#/focus/task/${task.refId}`);
    expect(recordHref({ ...task, refId: undefined }, mind)).toBe('#/focus');
    const person = mind.nodes.find((n) => n.kind === 'person')!;
    expect(recordHref(person, mind)).toBe(`#/network/person/${person.refId}`);
    // A finished workout has no screen of its own: the logger for its split would save a new one.
    expect(recordHref(mind.nodes.find((n) => n.kind === 'workout')!, mind)).toBe('#/body');
    const thought = mind.nodes.find((n) => n.kind === 'thought')!;
    expect(recordHref(thought, mind)).toMatch(/^#\/notes\/note-\d+$/);
    expect(recordHref(mind.nodes.find((n) => n.kind === 'tag')!, mind)).toBeNull();
  });

  it('reads the lens from the path', () => {
    expect(lensOf([])).toBe('field');
    expect(lensOf(['treemap'])).toBe('treemap');
    expect(lensOf(['nonsense'])).toBe('field');
    expect(lensOf(['brain'])).toBe('field');
    expect([isBrain(['brain']), isBrain([]), isBrain(['treemap'])]).toEqual([true, false, false]);
  });
});
