import { describe, expect, it } from 'vitest';
import type { Command } from '../../src/core/commands';
import { readBackup } from '../../src/core/backup';
import { isAppData, SCHEMA_VERSION } from '../../src/core/data-adapter';
import { fullDay, fullDayBest, fullDayStreak, habitBest, shownOn, successRate } from '../../src/core/habit-stats';
import { bestStreak, consistency, habitDay, habitsDoneOn, habitStart, habitStreak, plannedOn } from '../../src/core/habits';
import { migrate } from '../../src/core/migrate';
import type { AppData, Habit, HabitLog } from '../../src/core/types';
import { apply, run, seed, TODAY } from './helpers';

// TODAY is Wednesday, 11 March 2026.
const habit = (more: Partial<Habit> = {}): Habit => ({ id: 'h', label: 'Habit', detail: '', autoTick: [], history: [], startedOn: '2026-03-01', ...more });
const water = (more: Partial<Habit> = {}) => habit({ label: 'Water', target: 3, unit: 'L', step: 0.25, ...more });
const data = (habits: Habit[], logs: HabitLog[] = []): AppData => ({ ...seed(), events: [], sleep: [], rhythm: { habits, logs, resets: [] } });
const only = (d: AppData) => d.rhythm.habits[0]!;
const on = (d: AppData, day = TODAY) => habitDay(d, only(d), day, TODAY);
const log = (d: AppData, day = TODAY) => d.rhythm.logs.find((l) => l.id === `h:${day}`);
const refused = (d: AppData, command: Command) => expect(run(d, command).ok, JSON.stringify(command)).toBe(false);
const add = (by: number, date?: string) => ({ type: 'habit.add', habitId: 'h', by, ...(date ? { date } : {}) }) as const;
const skip = (skipped = true, date?: string) => ({ type: 'habit.skip', habitId: 'h', skipped, ...(date ? { date } : {}) }) as const;
const toggle = (date?: string) => ({ type: 'habit.toggle', habitId: 'h', ...(date ? { date } : {}) }) as const;

describe('amounts', () => {
  it('is done from the target, and not done once an amount takes it under again', () => {
    let d = apply(data([water()]), add(2.75));
    expect(on(d)).toMatchObject({ done: false, amount: 2.75, target: 3, unit: 'L', share: 2.75 / 3 });
    d = apply(d, add(0.25));
    expect(only(d).history).toEqual([TODAY]);
    expect(on(d)).toMatchObject({ done: true, share: 1 });
    d = apply(d, add(-0.25));
    expect([only(d).history, log(d)?.amount]).toEqual([[], 2.75]);
  });

  it('rounds to 2 decimals, never goes under 0, and drops an empty record', () => {
    let d = apply(data([water()]), add(0.1));
    d = apply(d, add(0.2));
    expect(log(d)?.amount).toBe(0.3);
    d = apply(d, add(-5));
    expect(d.rhythm.logs).toEqual([]);
  });

  it('comes out the same from two devices in either order', () => {
    const start = data([water()]);
    const one = apply(apply(start, add(2)), add(1.25));
    const two = apply(apply(start, add(1.25)), add(2));
    expect(one.rhythm).toEqual(two.rhythm);
    expect(log(one)?.amount).toBe(3.25);
    expect(only(one).history).toEqual([TODAY]);
  });

  it('counts an older done day without an amount as the full target', () => {
    const d = data([water({ history: ['2026-03-10'] })]);
    expect(on(d, '2026-03-10')).toMatchObject({ done: true, amount: 3, share: 1 });
    const less = apply(d, add(-1, '2026-03-10'));
    expect([log(less, '2026-03-10')?.amount, only(less).history]).toEqual([2, []]);
  });

  it('takes a typed amount', () => {
    const d = apply(data([water()]), { type: 'habit.set', habitId: 'h', amount: 3.5 });
    expect(on(d)).toMatchObject({ done: true, amount: 3.5 });
    expect(apply(d, { type: 'habit.set', habitId: 'h', amount: 0 }).rhythm.logs).toEqual([]);
  });

  it('refuses what has no amount, no number, or is out of range', () => {
    const d = data([water(), habit({ id: 'plain', label: 'Plain' })]);
    for (const by of [0, NaN, Infinity]) refused(d, add(by));
    for (const amount of [-1, 100_001, NaN]) refused(d, { type: 'habit.set', habitId: 'h', amount });
    refused(d, { type: 'habit.add', habitId: 'plain', by: 1 });
    refused(d, { type: 'habit.set', habitId: 'plain', amount: 1 });
    refused(d, { type: 'habit.add', habitId: 'nobody', by: 1 });
    refused(d, add(1, '2026-03-12'));
  });

  it('shows the sleep log against its gate', () => {
    const d = { ...data([habit({ autoTick: ['sleep.logged'] })]), sleep: [{ date: TODAY, hours: 6, quality: 'ok' as const }] };
    expect(on(d)).toEqual({ planned: true, done: false, skipped: false, amount: 6, target: 8, unit: 'h', share: 0.75 });
    const long = apply(d, { type: 'sleep.log', hours: 8.5, quality: 'sharp' });
    expect(on(long)).toMatchObject({ done: true, amount: 8.5, share: 1 });
    refused(d, add(1));
  });
});

describe('toggle and skip', () => {
  it('sets the amount to the target when done and clears it when undone', () => {
    let d = apply(apply(data([water()]), add(1)), toggle());
    expect([log(d)?.amount, only(d).history]).toEqual([3, [TODAY]]);
    d = apply(d, toggle());
    expect([d.rhythm.logs, only(d).history]).toEqual([[], []]);
    refused(d, { type: 'habit.toggle', habitId: 'nobody' });
  });

  it('skips a habit that is not done, and an amount or a tick takes the skip back', () => {
    const d = apply(data([water()]), skip());
    expect(on(d)).toMatchObject({ planned: false, skipped: true });
    expect(shownOn(d, TODAY).map((h) => h.id)).toEqual(['h']);
    expect(plannedOn(d, TODAY)).toEqual([]);
    expect(on(apply(d, skip(false))).planned).toBe(true);
    for (const next of [apply(d, add(0.25)), apply(d, toggle()), apply(d, { type: 'habit.set', habitId: 'h', amount: 1 })]) {
      expect(on(next)).toMatchObject({ planned: true, skipped: false });
    }
  });

  it('takes the skip back when a habit ticks itself', () => {
    const d = apply(data([habit({ autoTick: ['reset.completed'] })]), skip());
    const after = apply(d, { type: 'reset.complete', minutes: 3 });
    expect([only(after).history, after.rhythm.logs]).toEqual([[TODAY], []]);
  });

  it('refuses a skip of a done day, or of a day it is not planned for', () => {
    refused(data([habit({ history: [TODAY] })]), skip());
    refused(data([habit({ days: [1] })]), skip());
    refused(data([habit()]), skip(true, '2026-02-28'));
    refused(data([habit({ archivedOn: TODAY })]), skip());
  });
});

describe('which days count', () => {
  it('counts from the start, on its weekdays, until it is archived, and any day done anyway', () => {
    const d = data([habit({ days: [1, 3], archivedOn: '2026-03-16', history: ['2026-03-06'] })]);
    const planned = (day: string) => on(d, day).planned;
    expect([planned('2026-02-23'), planned('2026-03-04'), planned('2026-03-05'), planned('2026-03-06'), planned('2026-03-16')]).toEqual([false, true, false, true, false]);
  });

  it('takes its start from what was saved, and from today when nothing was', () => {
    const d = data([habit({ startedOn: undefined, history: ['2026-03-05'] })], [{ id: 'h:2026-03-03', habitId: 'h', date: '2026-03-03', skipped: true }]);
    expect(habitStart(d, only(d))).toBe('2026-03-03');
    const none = data([habit({ startedOn: undefined })]);
    expect(habitStart(none, only(none))).toBeUndefined();
    expect([on(none, '2026-03-10').planned, on(none).planned]).toEqual([false, true]);
  });

  it('keeps a streak over skipped and unplanned days, across a month and a year end', () => {
    // Monday to Friday. 28 and 29 December are a weekend's neighbors; 1 January is skipped.
    const d = data(
      [habit({ startedOn: '2025-12-29', days: [1, 2, 3, 4, 5], history: ['2025-12-29', '2025-12-30', '2025-12-31', '2026-01-02', '2026-01-05'] })],
      [{ id: 'h:2026-01-01', habitId: 'h', date: '2026-01-01', skipped: true }],
    );
    expect(habitStreak(d, only(d), '2026-01-06')).toBe(5);
    expect(habitStreak(d, only(d), '2026-01-07')).toBe(0);
    expect(habitBest(d, only(d), '2026-01-07')).toBe(5);
    const march = data([habit({ startedOn: '2026-02-27', history: ['2026-02-27', '2026-02-28', '2026-03-01'] })]);
    expect(habitStreak(march, only(march), '2026-03-02')).toBe(3);
  });

  it('has full days only when something was planned and all of it was done', () => {
    const d = data([
      habit({ id: 'a', label: 'A', days: [1, 2, 3], history: ['2026-03-02', '2026-03-03', '2026-03-09', '2026-03-10'] }),
      habit({ id: 'b', label: 'B', days: [1, 2, 3], startedOn: '2026-03-03', history: ['2026-03-03', '2026-03-09', '2026-03-10'] }),
    ]);
    expect([fullDay(d, '2026-03-02'), fullDay(d, '2026-03-04'), fullDay(d, '2026-03-05')]).toEqual([true, false, false]);
    expect(fullDayStreak(d, TODAY)).toBe(2);
    expect(fullDayBest(d, TODAY)).toBe(2);
    expect(bestStreak(d, TODAY)).toBe(2);
  });

  it('rates habits done out of habits planned, never before the first one started', () => {
    const d = data([habit({ startedOn: '2026-03-10', history: ['2026-03-10'] }), habit({ id: 'b', label: 'B', startedOn: '2026-03-11' })]);
    expect(successRate(d, TODAY, 30)).toEqual({ done: 1, planned: 3, percent: 33 });
    expect(successRate(d, TODAY, null)).toEqual({ done: 1, planned: 3, percent: 33 });
    expect(successRate(d, TODAY, 1)).toEqual({ done: 0, planned: 2, percent: 0 });
    expect(successRate(d, TODAY, null, 'h')).toEqual({ done: 1, planned: 2, percent: 50 });
    expect(successRate(data([]), TODAY, null)).toEqual({ done: 0, planned: 0, percent: 0 });
    expect(consistency(d, TODAY, 3)).toEqual([{ day: '2026-03-09', done: 0, total: 0 }, { day: '2026-03-10', done: 1, total: 1 }, { day: TODAY, done: 0, total: 2 }]);
    expect(habitsDoneOn(d, '2026-03-10')).toBe(1);
  });
});

describe('new, edited and archived habits', () => {
  const save = (more: object) => ({ type: 'habit.save', habit: { label: 'Stretch', icon: 'leaf', ...more } }) as Command;
  const amount = { target: 10, unit: ' min ', step: 5 };

  it('adds a habit that starts today', () => {
    const d = apply(data([]), save({ ...amount, label: '  Stretch  ', days: [3, 1] }));
    expect(only(d)).toMatchObject({ label: 'Stretch', detail: '', icon: 'leaf', target: 10, unit: 'min', step: 5, days: [1, 3], startedOn: TODAY, history: [], autoTick: [] });
    expect(on(d, '2026-03-09').planned).toBe(false);
    expect(only(apply(data([]), save({ days: [0, 1, 2, 3, 4, 5, 6] }))).days).toBeUndefined();
  });

  it('keeps history, records and what ticks it through an edit, and judges only today again', () => {
    const before = data([water({ history: ['2026-03-10'] })], [{ id: `h:${TODAY}`, habitId: 'h', date: TODAY, amount: 2 }]);
    const lower = apply(before, save({ id: 'h', label: 'Water', target: 2, unit: 'L', step: 0.5 }));
    expect(only(lower).history).toEqual(['2026-03-10', TODAY]);
    const higher = apply(lower, save({ id: 'h', label: 'Water', target: 4, unit: 'L', step: 0.5 }));
    expect([only(higher).history, higher.rhythm.logs]).toEqual([['2026-03-10'], before.rhythm.logs]);
    const plain = apply(before, save({ id: 'h', label: 'Water' }));
    expect(only(plain)).toEqual({ id: 'h', label: 'Water', detail: '', autoTick: [], history: ['2026-03-10'], startedOn: '2026-03-01', icon: 'leaf' });
  });

  it('refuses a habit that cannot be right', () => {
    const d = data([habit({ label: 'Read' }), habit({ id: 'sleep', label: 'Sleep', autoTick: ['sleep.logged'] })]);
    for (const wrong of [
      { label: ' ' }, { label: 'x'.repeat(61) }, { label: 'read' }, { icon: 'rocket' },
      { target: 3 }, { unit: 'L', step: 1 }, { ...amount, target: 0 }, { ...amount, target: 100_001 }, { ...amount, step: 0 }, { ...amount, step: 11 }, { ...amount, unit: ' ' }, { ...amount, unit: 'thirteen char' },
      { days: [] }, { days: [1, 1] }, { days: [7] },
      { id: 'sleep', label: 'Sleep', ...amount },
    ]) refused(d, save(wrong));
    refused(d, save({ id: 'nobody' }));
  });

  it('archives and brings back, keeping every record', () => {
    const before = data([habit({ history: ['2026-03-10'] })]);
    const away = apply(before, { type: 'habit.archive', habitId: 'h', archived: true });
    expect(only(away)).toMatchObject({ archivedOn: TODAY, history: ['2026-03-10'] });
    expect([plannedOn(away, TODAY), on(away, '2026-03-10').planned]).toEqual([[], true]);
    expect(apply(away, { type: 'habit.archive', habitId: 'h', archived: false })).toEqual(before);
    refused(before, { type: 'habit.archive', habitId: 'nobody', archived: true });
  });
});

describe('saved data', () => {
  /** The sample as version 5 kept it. */
  const old = () => {
    const now = seed();
    const names: Record<string, string> = { 'habit-water': 'Drink 3 liters', 'habit-read': 'Read a chapter' };
    const habits = now.rhythm.habits.map(({ id, label, detail, autoTick, history }) => ({ id, label: names[id] ?? label, detail, autoTick, history }));
    return { ...now, rhythm: { habits, resets: now.rhythm.resets } } as unknown as AppData;
  };

  it('gives the sample habits their icons, amounts and days, and changes no history', () => {
    const before = old();
    const next = migrate(5, before)!;
    expect(SCHEMA_VERSION).toBe(7);
    expect(isAppData(next)).toBe(true);
    expect(next.rhythm.logs).toEqual([]);
    expect(next.rhythm.habits.map((h) => h.history)).toEqual(before.rhythm.habits.map((h) => h.history));
    const byId = Object.fromEntries(next.rhythm.habits.map((h) => [h.id, h]));
    expect(byId['habit-water']).toMatchObject({ label: 'Drink water', icon: 'drop', target: 3, unit: 'L', step: 0.25 });
    expect(byId['habit-study']).toMatchObject({ target: 5, unit: 'problems', step: 1, days: [1, 2, 3, 4, 5, 6] });
    expect(byId['habit-deepwork']).toMatchObject({ days: [1, 2, 3, 4, 5] });
    expect(next.rhythm.habits.filter((h) => h.icon)).toHaveLength(9);
    // Renamed, so it is the person's own now.
    expect(byId['habit-read']).toEqual(before.rhythm.habits.find((h) => h.id === 'habit-read'));
    expect(readBackup(JSON.stringify({ version: 5, data: before }))).not.toBeNull();
  });

  it('starts the sample with something left to do, some amounts and one skipped day', () => {
    const d = seed();
    expect(habitsDoneOn(d, TODAY)).toBeLessThan(plannedOn(d, TODAY).length);
    const amounts = Object.fromEntries(d.rhythm.logs.filter((l) => l.date === TODAY).map((l) => [l.habitId, l.amount]));
    expect(amounts).toEqual({ 'habit-water': 1.75, 'habit-read': 5, 'habit-study': 4 });
    expect(d.rhythm.logs.filter((l) => l.skipped)).toHaveLength(1);
    for (const l of d.rhythm.logs) expect(d.rhythm.habits.find((h) => h.id === l.habitId)!.history).not.toContain(l.date);
    expect(seed().rhythm).toEqual(d.rhythm);
  });
});
