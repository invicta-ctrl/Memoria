import { describe, expect, it } from 'vitest';
import { parseHours, resetsOn, strip } from '../../src/regions/rhythm/logic';
import { apply, NOW, seed, TODAY } from './helpers';

describe('rhythm logic', () => {
  it('accepts only sleep hours from 0 to 24', () => {
    expect(parseHours('7.5')).toBe(7.5);
    expect(parseHours('0')).toBe(0);
    expect(parseHours('24')).toBe(24);
    for (const bad of ['', '  ', '-1', '24.5', 'eight']) expect(parseHours(bad)).toBeNull();
  });

  it('builds a strip of the asked length, ending today, with its share done', () => {
    const data = seed();
    const habits = data.rhythm.habits.map((h, i) => ({ ...h, history: i < 5 ? [TODAY] : [] }));
    const { days, percent } = strip({ ...data, rhythm: { ...data.rhythm, habits } }, TODAY, 7);
    expect(days).toHaveLength(7);
    expect(days.at(-1)).toMatchObject({ day: TODAY, share: 0.5 });
    expect(days.at(-1)?.text).toContain('5 of 10 done');
    expect(days[0]?.share).toBe(0);
    expect(percent).toBe(7); // 5 of 70 habit-days
  });

  it('handles having no habits', () => {
    const data = seed();
    const { days, percent } = strip({ ...data, rhythm: { ...data.rhythm, habits: [] } }, TODAY, 14);
    expect(percent).toBe(0);
    expect(days.every((d) => d.share === 0)).toBe(true);
  });

  it('counts the resets of one local day', () => {
    const before = seed();
    const after = apply(before, { type: 'reset.complete', minutes: 3 }, NOW);
    expect(resetsOn(after.rhythm.resets, TODAY)).toBe(resetsOn(before.rhythm.resets, TODAY) + 1);
    expect(resetsOn(after.rhythm.resets, '2000-01-01')).toBe(0);
  });
});
