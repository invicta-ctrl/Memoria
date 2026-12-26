import { describe, expect, it } from 'vitest';
import { habitDay } from '../../src/core/habits';
import { allDoneText, daysText, dayShare, longDay, parseHours, resetsOn, resetsText, shortDay, spanText, subtitle, tapStep } from '../../src/regions/rhythm/logic';
import { apply, NOW, seed, TODAY } from './helpers';

const line = (id: string, data = seed()) => {
  const habit = data.rhythm.habits.find((h) => h.id === id)!;
  return subtitle(habit, habitDay(data, habit, TODAY));
};

describe('rhythm logic', () => {
  it('accepts only sleep hours from 0 to 24', () => {
    expect(parseHours('7.5')).toBe(7.5);
    expect(parseHours('0')).toBe(0);
    expect(parseHours('24')).toBe(24);
    for (const bad of ['', '  ', '-1', '24.5', 'eight']) expect(parseHours(bad)).toBeNull();
  });

  it('counts the resets of one local day', () => {
    const before = seed();
    const after = apply(before, { type: 'reset.complete', minutes: 3 }, NOW);
    expect(resetsOn(after.rhythm.resets, TODAY)).toBe(resetsOn(before.rhythm.resets, TODAY) + 1);
    expect(resetsOn(after.rhythm.resets, '2000-01-01')).toBe(0);
  });

  it('says how many resets there were in words', () => {
    expect(resetsText(0)).toBe('No resets yet today');
    expect(resetsText(1)).toBe('1 reset today');
    expect(resetsText(2)).toBe('2 resets today');
  });

  it('names days and spans of days', () => {
    expect([longDay('2026-12-23'), shortDay('2026-12-22')]).toEqual(['Wednesday, 23 December', 'Tuesday 22']);
    expect([spanText('2026-12-21', '2026-12-27'), spanText('2026-12-28', '2027-01-03')]).toEqual(['21 to 27 Dec', '28 Dec to 3 Jan']);
    expect([undefined, [1, 2, 3, 4, 5, 6], [1, 3, 5], [0, 6], [0, 1]].map(daysText)).toEqual(['Every day', 'Mon to Sat', 'Mon, Wed, Fri', 'Sat, Sun', 'Mon, Sun']);
  });

  it('says where a habit stands on the line under its name', () => {
    expect(line('habit-water')).toBe('Every day, 1.75 of 3 L');
    expect(line('habit-study')).toBe('Mon to Sat, 4 of 5');
    expect(line('habit-sleep')).toBe('7.5 h, from your sleep log');
    expect(line('habit-train')).toBe('From your workouts');
    expect(line('habit-plan')).toBe('Every day');
    expect(line('habit-water', apply(seed(), { type: 'habit.toggle', habitId: 'habit-water' }))).toBe('Every day, 3 L done');
    expect(line('habit-plan', apply(seed(), { type: 'habit.skip', habitId: 'habit-plan', skipped: true }))).toBe('Every day, skipped');
  });

  it('adds a step in one tap, and never more than what is left', () => {
    expect([tapStep(0.25, 1.75, 3), tapStep(5, 18, 20)]).toEqual([0.25, 2]);
  });

  it('gives a day its share of what was planned, and none when nothing was', () => {
    const data = seed();
    expect(dayShare(data, TODAY, TODAY)).toMatchObject({ done: 0, share: 0 });
    expect(dayShare({ ...data, rhythm: { ...data.rhythm, habits: [] } }, TODAY, TODAY)).toEqual({ done: 0, planned: 0, share: null });
  });

  it('counts the full days in a row in words', () => {
    expect(allDoneText(9, 3)).toBe('9 of 9 habits, three full days in a row');
    expect(allDoneText(1, 1)).toBe('1 of 1 habit');
    expect(allDoneText(2, 12)).toBe('2 of 2 habits, 12 full days in a row');
  });
});
