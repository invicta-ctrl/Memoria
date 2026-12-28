import { describe, expect, it } from 'vitest';
import { addDays, weekStart } from '../../src/core/dates';
import type { AppData, DayKey, WorkoutSession } from '../../src/core/types';
import { kmWeeks, lastWeekSets, lifts, paceOf, proteinWeek, runsOf, sleepWeek, yearSoFar } from '../../src/regions/body/progress';
import { seed, TODAY } from './helpers';

const session = (date: DayKey, more: Partial<WorkoutSession> = {}): WorkoutSession =>
  ({ id: `s-${date}`, date, completedAt: `${date}T09:00:00.000Z`, type: 'lift', title: 'Upper', sets: [], durationMin: 60, muscles: {}, intensity: 'moderate', ...more });
const ran = (date: DayKey, distanceKm: number, durationSec: number) => session(date, { type: 'run', run: { distanceKm, durationSec, heatAdjusted: false } });
const having = (sessions: WorkoutSession[]): AppData => { const data = seed(); return { ...data, body: { ...data.body, sessions } }; };
const set = (exerciseId: string, loadKg: number, reps = 8) => ({ exerciseId, reps, loadKg });

describe('the last seven days', () => {
  it('adds up the sets of today and the six days before, and no others', () => {
    const data = having([session(TODAY, { muscles: { chest: 3 } }), session(addDays(TODAY, -6), { muscles: { chest: 2, back: 1 } }), session(addDays(TODAY, -7), { muscles: { chest: 9 } }), session(addDays(TODAY, 1), { muscles: { chest: 9 } })]);
    expect(lastWeekSets(data, TODAY)).toMatchObject({ chest: 5, back: 1, quads: 0 });
  });

  it('leaves a night with no log and a day with no meal empty, not zero', () => {
    const data = { ...having([]), sleep: [] };
    data.body = { ...data.body, meals: [] };
    expect(sleepWeek(data, TODAY)).toHaveLength(7);
    expect(sleepWeek(data, TODAY).at(-1)).toEqual({ day: TODAY, value: null });
    expect(proteinWeek(data, TODAY).every((d) => d.value === null)).toBe(true);
  });
});

describe('lifts', () => {
  const [first, second] = seed().body.exercises;
  it('takes the heaviest set of each session, oldest first, and needs two sessions for a line', () => {
    const data = having([
      session(TODAY, { sets: [set(first!.id, 60), set(first!.id, 65, 6)] }),
      session(addDays(TODAY, -7), { sets: [set(first!.id, 62.5), set(second!.id, 40)] }),
    ]);
    expect(lifts(data)).toEqual([{ id: first!.id, name: first!.name, reps: 6, loads: [62.5, 65], since: addDays(TODAY, -7) }]);
  });

  it('leaves out sets without a weight and exercises that are gone', () => {
    const days = [TODAY, addDays(TODAY, -7)];
    expect(lifts(having(days.map((d) => session(d, { sets: [set(first!.id, 0), set('gone', 50)] }))))).toEqual([]);
  });
});

describe('runs', () => {
  const data = having([ran(addDays(TODAY, -7), 5, 1800), session(TODAY), ran(TODAY, 10, 3900)]);
  it('lists them newest first with their pace', () => {
    expect(runsOf(data).map((r) => [r.date, paceOf(r)])).toEqual([[TODAY, 390], [addDays(TODAY, -7), 360]]);
  });

  it('adds the km of eight weeks, this one last', () => {
    const weeks = kmWeeks(data, TODAY);
    expect(weeks).toHaveLength(8);
    expect(weeks.at(-1)).toEqual({ day: weekStart(TODAY), value: 10 });
    expect(weeks.at(-2)!.value).toBe(5);
    expect(weeks[0]!.value).toBe(0);
  });
});

describe('the year so far', () => {
  it('counts each day once, and only this year up to today', () => {
    const start = `${TODAY.slice(0, 4)}-01-01`;
    const year = yearSoFar(having([
      session(start, { sets: [set('a', 100, 10)] }), { ...ran(start, 4.2, 1500), id: 'b' }, ran(TODAY, 5, 1800), session(addDays(start, -1)), session(addDays(TODAY, 1)),
    ]), TODAY);
    expect(year).toMatchObject({ trained: 2, sessions: 3, km: 9.2, tonnes: 1 });
    expect(year.days.get(start)).toBe(2);
    expect(yearSoFar(having([]), start)).toMatchObject({ trained: 0, passed: 1, sessions: 0, km: 0, tonnes: 0 });
  });
});
