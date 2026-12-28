import { describe, expect, it } from 'vitest';
import type { Command } from '../../src/core/commands';
import { SCHEMA_VERSION } from '../../src/core/data-adapter';
import { migrate } from '../../src/core/migrate';
import type { AppData, SplitSession, Workout, WorkoutItem } from '../../src/core/types';
import { timeLabel, totalSeconds } from '../../src/core/workouts';
import { apply, run, seed } from './helpers';

const item = (more: Partial<WorkoutItem> = {}): WorkoutItem => ({ id: 'a', exerciseId: 'bench', sets: 3, reps: 10, ...more });
const items = (n: number, more: Partial<WorkoutItem> = {}) => Array.from({ length: n }, (_, i) => item({ id: `i${i}`, ...more }));
const took = (list: WorkoutItem[], restSec = 90) => totalSeconds({ restSec, items: list });

describe('how long a workout takes', () => {
  it('adds the work, the rest between sets and the change between exercises', () => {
    // 4 x (3 x 40 s + 2 x 90 s) + 3 x 90 s
    expect(took(items(4))).toBe(1470);
    expect(timeLabel({ restSec: 90, items: items(4) })).toBe('About 25 min');
    expect(took([item({ sets: 1 })])).toBe(40);
    expect(timeLabel({ restSec: 90, items: [item({ sets: 1 })] })).toBe('About 1 min');
    expect(took(items(2), 0)).toBe(2 * 120 + 60);
    // A timed exercise: 2 x 45 s + 90 s.
    expect(took([item({ sets: 2, reps: undefined, seconds: 45 })])).toBe(180);
    // One item has nothing to change over to: 120 s + 2 x 90 s.
    expect(took([item()])).toBe(300);
    // Its own rest of 120 s between its sets and after it; the next rests 30 s and is last.
    expect(took([item({ restSec: 120 }), item({ id: 'b', restSec: 30 })])).toBe(120 + 240 + 120 + 120 + 60);
    // A short rest still leaves a minute to change over.
    expect(took([item({ restSec: 30 }), item({ id: 'b' })])).toBe(120 + 60 + 60 + 300);
  });

  it('says hours, and nothing at all without a set', () => {
    expect(timeLabel({ restSec: 0, items: [item({ sets: 1, reps: undefined, seconds: 3600 }), item({ id: 'b', sets: 1, reps: undefined, seconds: 240 })] })).toBe('About 1 h 5 min');
    expect(timeLabel({ restSec: 0, items: [item({ sets: 1, reps: undefined, seconds: 3600 })] })).toBe('About 1 h');
    expect(timeLabel({ restSec: 90, items: [] })).toBe('');
  });
});

const upper = { name: ' Upper X ', restSec: 90, items: [item({ loadKg: 20 }), item({ id: 'b', exerciseId: 'plank', reps: undefined, seconds: 45, restSec: 90 })] };
const save = (data: AppData, weekdays: number[], id?: string, workout: Omit<Workout, 'id'> = upper) => apply(data, { type: 'routine.save', workout: { ...workout, ...(id ? { id } : {}) }, weekdays });
const made = (data: AppData) => data.body.workouts.at(-1)!;
const rows = (data: AppData, id: string) => data.body.split.filter((s) => s.workoutId === id);

describe('saving a finished session', () => {
  const finished: Command = { type: 'workout.complete', key: '1773200000000', sessionType: 'lift', title: 'Upper B', sets: [{ exerciseId: 'press', reps: 4, loadKg: 41 }], durationMin: 50 };

  it('saves once, however often the same one is sent', () => {
    const first = run(seed(), finished);
    if (!first.ok) throw new Error(first.error.message);
    const again = run(first.data, finished);
    expect(again).toMatchObject({ ok: true, id: first.id, events: [] });
    expect(again.ok && again.data).toBe(first.data);
    expect(apply(first.data, { ...finished, key: '1773200000001' }).body.sessions).toHaveLength(first.data.body.sessions.length + 1);
  });

  const press = (reps: number) => ({ exerciseId: 'press', reps, loadKg: 41 });
  const sent = (data: AppData, more: Partial<Extract<Command, { type: 'workout.complete' }>>) => apply(data, { ...(finished as Extract<Command, { type: 'workout.complete' }>), ...more });
  const kept = (data: AppData) => data.body.sessions.at(-1)!;

  it('brings the saved one up to what is sent with more in it', () => {
    const first = sent(seed(), {});
    const data = sent(first, { sets: [press(4), press(5)], durationMin: 60, effort: 8 });
    expect(data.body.sessions).toHaveLength(first.body.sessions.length);
    expect(kept(data)).toMatchObject({ id: kept(first).id, completedAt: kept(first).completedAt, sets: [press(4), press(5)], durationMin: 60, effort: 8 });
    expect(kept(data).muscles.shoulders).toBe(2 * kept(first).muscles.shoulders!);
    // Mind and the week still hold it once.
    expect(data.events.filter((e) => e.refId === kept(first).id)).toHaveLength(1);
  });

  it('never shrinks the saved one for a tab that knows of fewer sets', () => {
    const squat = { exerciseId: 'squat', reps: 6, loadKg: 80 };
    const full = sent(seed(), { sets: [press(4), press(5)], durationMin: 60, effort: 8 });
    expect(sent(full, { sets: [press(4)], durationMin: 50, effort: 3 })).toBe(full);
    // What only the older one has is added to it.
    expect(kept(sent(full, { sets: [squat] }))).toMatchObject({ sets: [press(4), press(5), squat], durationMin: 60, effort: 8 });
  });
});

describe('saving a workout', () => {
  it('writes one split row for each day, copied from the workout', () => {
    const data = save(seed(), [1, 4]);
    const { id } = made(data);
    expect(made(data)).toMatchObject({ name: 'Upper X', restSec: 90 });
    // A rest that only repeats the workout's is not kept.
    expect(made(data).items[1]).toEqual({ id: 'b', exerciseId: 'plank', sets: 3, seconds: 45 });
    expect(rows(data, id).map((s) => [s.weekday, s.time, s.type, s.title])).toEqual([[1, '17:00', 'lift', 'Upper X'], [4, '17:00', 'lift', 'Upper X']]);
    expect(rows(data, id)[0]!.exercises).toEqual([{ exerciseId: 'bench', sets: 3, reps: 10, loadKg: 20 }, { exerciseId: 'plank', sets: 3, reps: 1, seconds: 45 }]);
  });

  it('keeps a row that stays, gives a new day the same time, and drops a removed day with its moves', () => {
    let data = save(seed(), [1, 4]);
    const { id } = made(data);
    const [monday, thursday] = rows(data, id);
    data = apply(data, { type: 'plan.slot', splitId: monday!.id, slot: { weekday: 1, time: '06:30' } });
    data = apply(data, { type: 'plan.mark', mark: { id: `change:${thursday!.id}:2026-03-12`, kind: 'change', splitId: thursday!.id, date: '2026-03-12', to: '2026-03-13' } });
    data = save(data, [1, 6], id, { ...upper, name: 'Upper Y' });
    expect(rows(data, id).map((s) => [s.weekday, s.time, s.title])).toEqual([[1, '06:30', 'Upper Y'], [6, '06:30', 'Upper Y']]);
    expect(rows(data, id)[0]!.id).toBe(monday!.id);
    expect(data.body.plan).toEqual([]);
    expect(data.body.workouts.filter((w) => w.id === id)).toHaveLength(1);
    expect(rows(save(data, [], id), id)).toEqual([]);
  });

  it('deletes its days and keeps what was done with it', () => {
    let data = save(seed(), [3]);
    const { id } = made(data);
    data = apply(data, { type: 'workout.complete', splitId: rows(data, id)[0]!.id, workoutId: id, sessionType: 'lift', title: 'Upper X', sets: [{ exerciseId: 'plank', reps: 1, loadKg: 0, seconds: 45 }], durationMin: 20 });
    const sessions = data.body.sessions;
    expect(sessions.at(-1)).toMatchObject({ workoutId: id, sets: [{ seconds: 45 }] });
    data = apply(data, { type: 'routine.delete', workoutId: id });
    expect([data.body.workouts.some((w) => w.id === id), rows(data, id).length]).toEqual([false, 0]);
    expect(data.body.sessions).toBe(sessions);
    expect(run(data, { type: 'routine.delete', workoutId: id }).ok).toBe(false);
  });

  it('keeps an exercise that only a saved workout uses', () => {
    let data = apply(seed(), { type: 'exercise.save', exercise: { name: 'Sled push', primary: ['quads'], secondary: [] } });
    const exerciseId = data.body.exercises.at(-1)!.id;
    data = save(data, [], undefined, { ...upper, items: [item({ exerciseId })] });
    expect(run(data, { type: 'exercise.remove', exerciseId }).ok).toBe(false);
  });

  it.each<[string, Partial<Workout>, number[]?]>([
    ['no name', { name: '  ' }],
    ['no exercise', { items: [] }],
    ['rest under 0', { restSec: -1 }],
    ['rest over 900', { restSec: 901 }],
    ['no sets', { items: [item({ sets: 0 })] }],
    ['21 sets', { items: [item({ sets: 21 })] }],
    ['half a set', { items: [item({ sets: 1.5 })] }],
    ['1001 reps', { items: [item({ reps: 1001 })] }],
    ['4 seconds', { items: [item({ reps: undefined, seconds: 4 })] }],
    ['3601 seconds', { items: [item({ reps: undefined, seconds: 3601 })] }],
    ['reps and seconds', { items: [item({ seconds: 30 })] }],
    ['neither', { items: [item({ reps: undefined })] }],
    ['own rest over 900', { items: [item({ restSec: 901 })] }],
    ['1001 kg', { items: [item({ loadKg: 1001 })] }],
    ['a weight that is not a number', { items: [item({ loadKg: Number.NaN })] }],
    ['an unknown exercise', { items: [item({ exerciseId: 'nope' })] }],
    ['one id twice', { items: [item(), item()] }],
    ['a day twice', {}, [1, 1]],
    ['an eighth day', {}, [7]],
  ])('refuses %s', (_, wrong, weekdays = [1]) => {
    expect(run(seed(), { type: 'routine.save', workout: { ...upper, ...wrong }, weekdays }).ok).toBe(false);
  });

  it('refuses a workout that is gone', () => {
    expect(run(seed(), { type: 'routine.save', workout: { ...upper, id: 'nope' }, weekdays: [] })).toMatchObject({ ok: false, error: { code: 'not_found' } });
  });
});

describe('upgrading to saved workouts', () => {
  const lifts = [{ exerciseId: 'bench', sets: 3, reps: 8, loadKg: 40 }];
  const row = (id: string, more: Partial<SplitSession> = {}): SplitSession => ({ id, weekday: 1, time: '07:00', type: 'lift', title: 'Full body', exercises: lifts, intensity: 'moderate', ...more });
  /** The sample as version 4 kept it: no saved workouts. */
  const old = (split: SplitSession[]) => {
    const data = seed();
    const { workouts: _, ...body } = data.body;
    return { ...data, settings: { ...data.settings, restSeconds: 120 }, body: { ...body, split } } as unknown as AppData;
  };

  it('makes a workout of every lift row, one for rows that match, and leaves the history alone', () => {
    const split = [row('a'), row('b', { weekday: 4 }), row('c', { title: 'Heavy' }), row('d', { exercises: [{ ...lifts[0]!, reps: 5 }] }), row('r', { type: 'run', exercises: [], run: { kind: 'easy', distanceKm: 5 } })];
    const before = old(split);
    const data = migrate(4, before, 8)!;
    expect(SCHEMA_VERSION).toBe(10);
    expect(data.body.workouts.map((w) => [w.id, w.name, w.restSec, w.items.length])).toEqual([['workout-a', 'Full body', 120, 1], ['workout-c', 'Heavy', 120, 1], ['workout-d', 'Full body', 120, 1]]);
    expect(data.body.workouts[0]!.items[0]).toEqual({ id: 'workout-a-1', exerciseId: 'bench', sets: 3, reps: 8, loadKg: 40 });
    expect(data.body.split.map((s) => s.workoutId)).toEqual(['workout-a', 'workout-a', 'workout-c', 'workout-d', undefined]);
    expect(data.body.sessions).toBe(before.body.sessions);
  });

  it('has nothing to make of an empty plan', () => {
    expect(migrate(4, old([]), 8)!.body).toMatchObject({ split: [], workouts: [] });
  });
});
