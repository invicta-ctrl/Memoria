import { describe, expect, it } from 'vitest';
import { dueLabel, essentialLoops, parseHours, shortDay, strips } from '../../src/regions/pulse/logic';
import { apply, seed, TODAY } from './helpers';

describe('pulse', () => {
  it('reads typed hours, and never takes an empty field for zero', () => {
    expect(['', ' ', 'x', '-1', '25'].map(parseHours)).toEqual([null, null, null, null, null]);
    expect(['0', '6.5', '24'].map(parseHours)).toEqual([0, 6.5, 24]);
  });

  it('words a due date relative to today', () => {
    expect(dueLabel('2026-03-10', TODAY)).toBe(`Overdue since ${shortDay('2026-03-10')}`);
    expect(dueLabel(TODAY, TODAY)).toBe('Due today');
    expect(dueLabel('2026-03-12', TODAY)).toBe('Due tomorrow');
    expect(dueLabel('2026-03-20', TODAY)).toBe(`Due ${shortDay('2026-03-20')}`);
  });

  it('keeps only the priority and what is due by tomorrow, three at most', () => {
    const data = apply(seed(), { type: 'priority.set', title: 'Call the lab' });
    const loops = essentialLoops(data, TODAY);
    expect(loops[0]).toMatchObject({ id: 'priority', title: 'Call the lab' });
    expect(loops.length).toBeLessThanOrEqual(3);
    expect(loops.slice(1).every((l) => l.due !== undefined && l.due <= '2026-03-12')).toBe(true);
    expect(loops.length).toBeGreaterThan(1);
  });

  it('builds three 14-day strips that end today', () => {
    const result = strips(seed(), TODAY);
    expect(result.map((s) => s.label)).toEqual(['Habits', 'Sleep', 'Training']);
    for (const strip of result) {
      expect(strip.days).toHaveLength(14);
      expect(strip.days.at(-1)?.day).toBe(TODAY);
    }
  });

  it('says when a night was not logged', () => {
    const data = { ...seed(), sleep: [] };
    const sleep = strips(data, TODAY)[1]!;
    expect(sleep.summary).toBe('0 of 14 nights at 8 h');
    expect(sleep.days[0]?.text).toContain('no sleep logged');
  });
});
