import { describe, expect, it } from 'vitest';
import { autoTier, cortexPoint, dotShare, isBrain, leastDot, lensOf, nearest, ownLines, positions, recordHref, tierFor, treemap } from '../../src/regions/mind/logic';
import { brainPlaces } from '../../src/regions/mind/brain';
import { memoryNodes } from '../../src/core/rules';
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

  const records = memoryNodes(mind);
  const whole = brainPlaces(mind, '2026-03-11');

  it('place every record, inside the drawn area: the whole brain by its place, the areas together', () => {
    for (const layout of ['cortex', 'clusters'] as const) {
      const places = positions(records, layout, whole);
      expect(places.size).toBe(records.length);
      for (const [x, y] of places.values()) {
        expect(Math.abs(x)).toBeLessThan(1.95);
        expect(Math.abs(y)).toBeLessThan(1.65);
      }
    }
    for (const { id } of records) expect(positions(records, 'cortex', whole).get(id)).toEqual(whole.get(id)!.at);
  });

  it('draws fewer records larger, and many lines fainter', () => {
    expect([1, 500, 5000, 100_000].map((n) => Number(dotShare(n).toFixed(2)))).toEqual([1.3, 1, 0.45, 0.4]);
    expect([0, 200, 201, 1000, 1001].map(leastDot)).toEqual([9, 9, 6, 6, 4]);
  });

  it('draws no line at rest, and a picked or found record’s own', () => {
    const edges = ['a>b', 'b>c', 'c>d'].map((id) => ({ id, source: id[0]!, target: id[2]!, kind: 'links' as const }));
    const drawn = (selected: string | null, lit: Set<string> | null) => ownLines(edges, selected, lit, null).map((e) => e.id);
    expect(drawn(null, null)).toEqual([]);
    expect(drawn('b', null)).toEqual(['a>b', 'b>c']);
    expect(drawn(null, new Set(['d']))).toEqual(['c>d']);
    // Many matches would bring the wall of lines back.
    expect(drawn(null, new Set(['a', 'b', 'c', 'd', '1', '2', '3', '4', '5']))).toEqual([]);
    // A live signal's path shows too.
    expect(ownLines(edges, null, null, new Set(['a'])).map((e) => e.id)).toEqual(['a>b']);
  });

  it('draws cortex points with finite numbers', () => {
    expect([...cortexPoint(0, 0), ...cortexPoint(1, 1)].every(Number.isFinite)).toBe(true);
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
