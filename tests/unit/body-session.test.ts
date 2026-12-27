import { describe, expect, it } from 'vitest';
import { readBackup } from '../../src/core/backup';
import { isAppData, SCHEMA_VERSION } from '../../src/core/data-adapter';
import { splitFor } from '../../src/core/rules';
import type { AppData, SplitSession, WorkoutSession } from '../../src/core/types';
import { badSet, doneLogs, finish, goTo, markDone, minutes, openLift, parseLift, refresh, restsAfter, shiftRest, skipSet, typeSet, undoSet, written, type Lift } from '../../src/regions/body/session';
import { nextPlanned, weekPlan, weeksInARow } from '../../src/regions/body/plan';
import { apply, NOW, run, seed, TODAY } from './helpers';

const T = NOW.getTime();
const MIN = 60_000;

/** A workout with a weighted lift of 3 sets, a timed one of 2 with no rest, and one with an empty weight. */
function saved(): { data: AppData; id: string } {
  const result = run(seed(), {
    type: 'routine.save',
    workout: { name: 'Mix', restSec: 90, items: [
      { id: 'a', exerciseId: 'bench', sets: 3, reps: 10, loadKg: 20 },
      { id: 'b', exerciseId: 'plank', sets: 2, seconds: 45, restSec: 0 },
      { id: 'c', exerciseId: 'pullup', sets: 1, reps: 8 },
    ] },
    weekdays: [],
  });
  if (!result.ok) throw new Error(result.error.message);
  return { data: result.data, id: result.id! };
}
const open = (): Lift => {
  const { data, id } = saved();
  return openLift(written(data, id)!, T);
};
const at = (lift: Lift) => [lift.item, lift.set];

describe('the open session', () => {
  it('starts with exactly what was written, timed sets and empty weights too', () => {
    const lift = open();
    expect(lift.items.map((i) => i.restSec)).toEqual([90, 0, 90]);
    expect(lift.items.map((i) => i.sets.map(({ reps, seconds, loadKg }) => [reps, seconds, loadKg]))).toEqual([
      [[10, undefined, 20], [10, undefined, 20], [10, undefined, 20]],
      [[undefined, 45, undefined], [undefined, 45, undefined]],
      [[8, undefined, undefined]],
    ]);
    expect(parseLift(JSON.stringify(lift))).toEqual(JSON.parse(JSON.stringify(lift)));
    for (const bad of ['', 'x', 'null', '{}', JSON.stringify({ ...lift, item: 9 }), JSON.stringify({ ...lift, items: [null] })]) expect(parseLift(bad)).toBeNull();
  });

  it('reads a row of the split, and nothing for a run or an unknown id', () => {
    const data = seed();
    expect(written(data, 'upper-a')).toMatchObject({ splitId: 'upper-a', workoutId: expect.any(String), title: 'Upper A' });
    expect(written(data, 'run-easy')).toBeUndefined();
    expect(written(data, 'nothing')).toBeUndefined();
  });

  it('goes set by set, then exercise by exercise, resting by the exercise and never after the last set', () => {
    let lift = markDone(open(), T);
    expect([at(lift), lift.rest]).toEqual([[0, 1], T + 90_000]);
    lift = markDone(markDone(lift, T), T);
    expect(at(lift)).toEqual([1, 0]);
    expect(restsAfter(lift)).toBe(false);
    lift = markDone(markDone(lift, T), T);
    expect([at(lift), lift.rest, restsAfter(lift), lift.endedAt]).toEqual([[2, 0], undefined, false, undefined]);
    lift = markDone(lift, T + MIN);
    expect([lift.rest, lift.endedAt]).toEqual([undefined, T + MIN]);
  });

  it('takes any order, comes back to what was passed, and skips', () => {
    let lift = goTo(open(), 2);
    lift = markDone(lift, T);
    // On round to the first.
    expect(at(lift)).toEqual([0, 0]);
    lift = markDone(goTo(lift, 0, 2), T);
    // The sets before it in the same exercise come first.
    expect(at(lift)).toEqual([0, 0]);
    lift = skipSet(lift, T);
    expect([at(lift), lift.items[0]!.sets[0]!.skipped, lift.rest]).toEqual([[0, 1], true, T + 90_000]);
    expect(doneLogs(lift).map((s) => s.exerciseId)).toEqual(['bench', 'pullup']);
  });

  it('carries typed numbers to the later sets that are not done, and changes nothing saved', () => {
    const { data, id } = saved();
    const before = JSON.stringify(data.body.workouts);
    let lift = markDone(openLift(written(data, id)!, T), T);
    lift = typeSet(lift, { loadKg: 22.5 });
    lift = typeSet(lift, { reps: 9 });
    expect(lift.items[0]!.sets.map((s) => [s.reps, s.loadKg])).toEqual([[10, 20], [9, 22.5], [9, 22.5]]);
    // Correcting a done set carries on, past the sets that are done.
    lift = typeSet(goTo(markDone(lift, T), 0, 0), { loadKg: 25 });
    expect(lift.items[0]!.sets.map((s) => s.loadKg)).toEqual([25, 22.5, 25]);
    lift = typeSet(goTo(lift, 0, 2), { loadKg: undefined });
    expect(lift.items[0]!.sets.map((s) => s.loadKg)).toEqual([25, 22.5, undefined]);
    expect(JSON.stringify(data.body.workouts)).toBe(before);
  });

  it('undoes a set, and saves only what is marked done', () => {
    let lift = markDone(markDone(open(), T), T);
    lift = undoSet(goTo(lift, 0, 0));
    expect(doneLogs(lift)).toEqual([{ exerciseId: 'bench', reps: 10, loadKg: 20 }]);
    lift = markDone(goTo(lift, 1), T);
    lift = markDone(goTo(lift, 2), T);
    expect(doneLogs(lift)).toEqual([{ exerciseId: 'bench', reps: 10, loadKg: 20 }, { exerciseId: 'plank', reps: 1, loadKg: 0, seconds: 45 }, { exerciseId: 'pullup', reps: 8, loadKg: 0 }]);
  });

  it('keeps a number that cannot be saved off the finish screen', () => {
    for (const bad of [{ reps: 0 }, { reps: 2.5 }, { reps: 10, loadKg: 2000 }, { seconds: 0 }, {}]) expect(badSet(bad)).toBe(true);
    let lift = markDone(open(), T);
    lift = typeSet(goTo(lift, 0, 0), { reps: 0 });
    lift = finish(goTo(lift, 2), T);
    expect([at(lift), lift.endedAt]).toEqual([[0, 0], undefined]);
  });

  it('gives and takes 15 seconds of this rest only', () => {
    const lift = markDone(open(), T);
    expect(shiftRest(lift, 15, T).rest).toBe(T + 105_000);
    expect(shiftRest(lift, -15, T + 80_000).rest).toBeUndefined();
    expect(markDone(lift, T + 1000).rest).toBe(T + 91_000);
  });

  it('keeps what was done when the workout is edited meanwhile', () => {
    const { data, id } = saved();
    let lift = markDone(openLift(written(data, id)!, T), T);
    lift = typeSet(lift, { loadKg: 30 });
    expect(refresh(lift, written(data, id)!)).toBe(lift);

    // Fewer sets and another weight for the bench, the plank taken out, a press added.
    const edited = apply(data, { type: 'routine.save', workout: { id, name: 'Mix 2', restSec: 60, items: [{ id: 'd', exerciseId: 'press', sets: 2, reps: 5 }, { id: 'a', exerciseId: 'bench', sets: 2, reps: 6, loadKg: 40 }] }, weekdays: [] });
    const next = refresh(lift, written(edited, id)!);
    expect(next.title).toBe('Mix 2');
    expect(next.items.map((i) => [i.exerciseId, i.restSec, i.sets.map((s) => [s.reps, s.loadKg, s.at !== undefined])])).toEqual([
      ['press', 60, [[5, undefined, false], [5, undefined, false]]],
      ['bench', 60, [[10, 20, true], [6, 40, false]]],
    ]);
    // The same place on screen.
    expect(next.items[next.item]!.exerciseId).toBe('bench');

    // Taken out, or made a set by time: the done set stays all the same.
    const without = apply(data, { type: 'routine.save', workout: { id, name: 'Mix', restSec: 90, items: [{ id: 'a', exerciseId: 'bench', sets: 1, seconds: 30 }] }, weekdays: [] });
    expect(doneLogs(refresh(lift, written(without, id)!))).toEqual([{ exerciseId: 'bench', reps: 10, loadKg: 20 }]);
  });
});

describe('minutes of a session', () => {
  it('counts from start to finish, at least one', () => {
    expect(minutes(T, T + 41 * MIN + 20_000)).toBe(41);
    expect(minutes(T, T + 5000)).toBe(1);
    expect(minutes(T, T + 240 * MIN, T + 50 * MIN)).toBe(240);
  });
  it('ends with the last done set when it was left open for more than 4 hours', () => {
    expect(minutes(T, T + 300 * MIN, T + 50 * MIN)).toBe(50);
    expect(minutes(T, T + 2 * 1440 * MIN, T + 1500 * MIN)).toBe(1440);
  });
});

/* TODAY is Wednesday 2026-03-11. */
const row = (id: string, weekday: number, more: Partial<SplitSession> = {}): SplitSession => ({ id, weekday, time: '07:00', type: 'lift', title: id, exercises: [], intensity: 'moderate', workoutId: `w-${id}`, ...more });
const did = (splitId: string, date: string): WorkoutSession => ({ id: `${splitId}-${date}`, date, completedAt: `${date}T09:00:00.000Z`, splitId, type: 'lift', title: splitId, sets: [], durationMin: 30, muscles: {}, intensity: 'moderate' });
const withPlan = (split: SplitSession[], sessions: WorkoutSession[], plan: AppData['body']['plan'] = []): AppData => {
  const data = seed();
  return { ...data, body: { ...data.body, split, sessions, plan } };
};

describe('a row counts from the day it was made', () => {
  const monday = row('mon', 1, { since: TODAY });

  it('is not open this week when its day has passed, and counts from next week', () => {
    const data = withPlan([monday], []);
    expect(weekPlan(data, TODAY)).toEqual([]);
    expect(splitFor(data, '2026-03-09')).toEqual([]);
    expect(weekPlan(data, '2026-03-16').map((s) => s.state)).toEqual(['today']);
    expect(splitFor(data, '2026-03-16')).toHaveLength(1);
    // Without the day it behaves as before.
    expect(weekPlan(withPlan([row('mon', 1)], [did('old', '2026-03-02')]), TODAY).map((s) => s.state)).toEqual(['open']);
    // Done all the same is done.
    expect(weekPlan(withPlan([monday], [did('mon', TODAY)]), TODAY).map((s) => s.state)).toEqual(['done']);
  });

  it('is set by saving a workout, and stays with a row that stays', () => {
    const { data, id } = saved();
    const form = { id, name: 'Mix', restSec: 90, items: data.body.workouts.find((w) => w.id === id)!.items };
    const first = apply(data, { type: 'routine.save', workout: form, weekdays: [1] });
    expect(first.body.split.find((s) => s.workoutId === id)!.since).toBe(TODAY);
    const later = apply(first, { type: 'routine.save', workout: form, weekdays: [1, 5] }, new Date(2026, 2, 20, 12));
    expect(later.body.split.filter((s) => s.workoutId === id).map((s) => s.since)).toEqual([TODAY, '2026-03-20']);
  });

  it('gives the next planned session', () => {
    const data = withPlan([row('wed', 3), row('fri', 5)], []);
    expect(nextPlanned(data, TODAY)).toMatchObject({ day: TODAY, split: { id: 'wed' } });
    expect(nextPlanned(withPlan(data.body.split, [did('wed', TODAY)]), TODAY)).toMatchObject({ day: '2026-03-13', split: { id: 'fri' } });
    expect(nextPlanned(withPlan([row('wed', 3)], [did('wed', TODAY)]), TODAY)).toMatchObject({ day: '2026-03-18' });
    expect(nextPlanned(withPlan([], []), TODAY)).toBeUndefined();
  });
});

describe('weeks in a row', () => {
  const split = [row('a', 1), row('b', 3), row('c', 5)];
  /** Which rows were done in the week that many weeks back. */
  const weeks = (...done: string[][]) => done.flatMap((ids, back) => ids.map((id) => did(id, ['2026-03-09', '2026-03-02', '2026-02-23', '2026-02-16'][back]!)));
  const count = (sessions: WorkoutSession[], rows = split, plan: AppData['body']['plan'] = []) => weeksInARow(withPlan(rows, sessions, plan), TODAY);

  it('counts a week with all but one done, and the running one as soon as it is there', () => {
    expect(count(weeks([], ['a', 'b'], ['a', 'b', 'c'], ['a']))).toBe(2);
    expect(count(weeks(['a', 'b'], ['a', 'b'], ['a', 'b', 'c']))).toBe(3);
    // Not there yet does not end the run.
    expect(count(weeks(['a'], ['a', 'b']))).toBe(1);
    expect(count(weeks(['a'], ['a'], ['a', 'b']))).toBe(0);
  });

  it('needs at least one done, also with one planned', () => {
    expect(count(weeks([], [], ['a']), [row('a', 1)])).toBe(0);
    expect(count(weeks([], ['a'], ['a']), [row('a', 1)])).toBe(2);
  });

  it('counts a let go session as the one not done, and a moved one as done when it was', () => {
    const letGo = { id: 'change:c:2026-03-06', kind: 'change' as const, splitId: 'c', date: '2026-03-06', to: null };
    expect(count(weeks([], ['a', 'b']), split, [letGo])).toBe(1);
    expect(count(weeks([], ['a']), split, [letGo])).toBe(0);
    expect(count([did('a', '2026-03-07'), did('b', '2026-03-04')])).toBe(1);
  });

  it('judges a past week only by rows that existed then', () => {
    const rows = [row('a', 1), row('b', 3, { since: '2026-03-09' }), row('c', 5, { since: '2026-03-09' })];
    expect(count(weeks([], ['a'], ['a']), rows)).toBe(2);
  });

  it('is nothing without workouts that have days', () => {
    expect(count(weeks(['a'], ['a']), [row('a', 1, { workoutId: undefined })])).toBe(0);
  });
});

describe('the day a row was made, in saved data', () => {
  it('passes the shape check and comes back from a copy', () => {
    const { data, id } = saved();
    const next = apply(data, { type: 'routine.save', workout: { id, name: 'Mix', restSec: 90, items: data.body.workouts.find((w) => w.id === id)!.items }, weekdays: [1] });
    expect(isAppData(next)).toBe(true);
    const read = readBackup(JSON.stringify({ version: SCHEMA_VERSION, data: next }));
    expect(read.ok && read.data.body.split.find((s) => s.workoutId === id)!.since).toBe(TODAY);
  });
});
