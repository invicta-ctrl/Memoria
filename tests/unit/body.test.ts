import { describe, expect, it } from 'vitest';
import { plannedMuscles, previousSession } from '../../src/core/rules';
import type { SplitSession, WorkoutSession } from '../../src/core/types';
import { formatPace, formatTime, itemLine, lastLine, newItem, parseForm, parseTime, influence, plannedLine, sameRun, shapeDraft, targetPace, timeline, typed, weekOptions, weekStrip, groupOf, worked } from '../../src/regions/body/logic';
import { apply, run, seed, TODAY } from './helpers';

const upper: SplitSession = { id: 'u', weekday: 1, time: '07:00', type: 'lift', title: 'Upper', exercises: [{ exerciseId: 'bench', sets: 3, reps: 6, loadKg: 60 }], intensity: 'moderate' };
const session = (more: Partial<WorkoutSession>): WorkoutSession => ({ id: 's', date: '2026-03-02', completedAt: '2026-03-02T09:00:00.000Z', type: 'lift', title: 'Upper', sets: [], durationMin: 60, muscles: {}, intensity: 'moderate', ...more });
const bench = (reps: number, loadKg: number) => ({ exerciseId: 'bench', reps, loadKg });

describe('what a workout works', () => {
  it('lights only the muscles its exercises name, the most worked strongest', () => {
    const data = seed();
    const { muscles, primary, lit } = worked(data, [{ exerciseId: 'bench', sets: 4 }]);
    expect(muscles).toEqual(['chest', 'shoulders', 'triceps']);
    expect(primary).toEqual(['chest']);
    expect(lit).toEqual({ chest: 1, shoulders: 0.5, triceps: 0.5 });
    expect(worked(data, [{ exerciseId: 'gone', sets: 3 }])).toMatchObject({ muscles: [], lit: {} });
  });

  it('files it under the half that has twice the other, or under both', () => {
    expect(groupOf({ chest: 4, quads: 2 })).toBe('Upper body');
    expect(groupOf({ back: 3, quads: 4, glutes: 2 })).toBe('Lower body');
    expect(groupOf({ back: 3, quads: 4 })).toBe('Full body');
    expect(groupOf({ core: 3 })).toBe('Core');
    expect(groupOf({})).toBeNull();
  });
});

describe('recall and the builder', () => {
  it('reads a blank field as no number, never as zero', () => {
    expect(typed('  ')).toBeNaN();
  });

  it('says last time in one line, and starts a new exercise from it', () => {
    expect(lastLine([bench(10, 20), bench(10, 20)])).toBe('Last time 20 kg: 10, 10');
    expect(lastLine([bench(6, 60), bench(5, 62.5)])).toBe('Last time: 60 kg × 6, 62.5 kg × 5');
    expect(lastLine([{ exerciseId: 'plank', reps: 1, loadKg: 0, seconds: 45 }])).toBe('Last time: 45 s');
    expect(lastLine([])).toBe('');
    expect(newItem('a', 'bench', [])).toEqual({ id: 'a', exerciseId: 'bench', sets: 3, reps: 10 });
    expect(newItem('a', 'bench', [bench(8, 40), bench(6, 45)])).toEqual({ id: 'a', exerciseId: 'bench', sets: 2, reps: 6, loadKg: 45 });
    expect(newItem('a', 'plank', [{ exerciseId: 'plank', reps: 1, loadKg: 0, seconds: 3 }])).toEqual({ id: 'a', exerciseId: 'plank', sets: 1, seconds: 5 });
    expect(itemLine({ id: 'a', exerciseId: 'row', sets: 3, reps: 10, loadKg: 45 }, 90)).toBe('3 × 10, 45 kg, rest 1:30');
    expect(itemLine({ id: 'a', exerciseId: 'plank', sets: 2, seconds: 45, restSec: 60 }, 90)).toBe('2 × 45 s, rest 1:00');
  });

  it('reads back a builder draft, and nothing that is not one', () => {
    const form = { name: 'Upper', restSec: 90, items: [{ id: 'a', exerciseId: 'bench', sets: 3, reps: 6 }], weekdays: [1] };
    expect(parseForm(JSON.stringify(form))).toEqual(form);
    for (const bad of ['', 'x', 'null', '{}', JSON.stringify({ ...form, items: [null] }), JSON.stringify({ ...form, weekdays: ['1'] })]) expect(parseForm(bad)).toBeNull();
  });

  it('recalls a workout saved through the command, from the next day on', () => {
    const data = apply(seed(), { type: 'workout.complete', splitId: 'upper-b', sessionType: 'lift', title: 'Upper B', sets: [{ exerciseId: 'press', reps: 4, loadKg: 41 }], durationMin: 50 });
    expect(lastLine(previousSession(data, 'upper-b', '2026-03-12')!.sets)).toBe('Last time 41 kg: 4');
    expect(timeline(data, TODAY).map((i) => i.kind)).toContain('done');
  });
});

describe('run pace', () => {
  const previous = session({ type: 'run', run: { distanceKm: 5, durationSec: 1800, heatAdjusted: false } });
  it('slows an unadjusted pace once', () => {
    expect(formatPace(targetPace(previous, 1.07)!)).toBe('6:25 /km');
    expect(targetPace({ ...previous, run: { ...previous.run!, heatAdjusted: true } }, 1.07)).toBe(360);
    expect(targetPace(undefined, 1.07)).toBeUndefined();
  });
});

describe('a typed run', () => {
  it('reads minutes, min:sec and h:mm:ss, and nothing else', () => {
    expect(['32', '31:40', '1:02:05'].map(parseTime)).toEqual([1920, 1900, 3725]);
    expect(['', 'fast', '31:75', '1:2:3:4'].map(parseTime).every(Number.isNaN)).toBe(true);
    expect([1900, 3725].map(formatTime)).toEqual(['31:40', '1:02:05']);
  });

  it('finds a likely duplicate by day, distance and start', () => {
    const run = { distanceKm: 5, durationSec: 1900, heatAdjusted: false, start: '06:40' };
    const data = apply(seed(), { type: 'workout.complete', sessionType: 'run', title: 'Run', sets: [], run, durationMin: 32, effort: 4 });
    const found = (more: object, date = TODAY) => sameRun(data, { ...run, ...more }, date) !== undefined;
    expect(found({ distanceKm: 5.1, start: '06:50' })).toBe(true);
    expect([found({ distanceKm: 6 }), found({ start: '18:00' }), found({}, '2026-03-08')]).toEqual([false, false, false]);
  });
});

describe('week scrubber', () => {
  it('lists every week on record and the current one, never a later one', () => {
    const data = seed();
    const weeks = weekOptions(data, TODAY);
    expect(weeks).toHaveLength(5);
    expect(weeks.at(-1)).toBe('2026-03-09');
    expect(weekOptions(data, '2026-03-23').at(-1)).toBe('2026-03-23');
  });
});

describe('the monthly shape', () => {
  it('makes up no height or weight when nothing is saved, and saving asks for them', () => {
    const draft = shapeDraft('2026-03');
    expect(draft).toMatchObject({ heightCm: '', weightKg: '' });
    const data = seed();
    const result = run(data, { type: 'body.saveSnapshot', snapshot: { month: draft.month, heightCm: typed(draft.heightCm), weightKg: typed(draft.weightKg), morph: draft.morph } });
    expect(result).toMatchObject({ ok: false, error: { message: 'Enter a height in cm and a weight in kg.' } });
  });

  it('starts from what was saved', () => {
    const saved = seed().body.monthly[0]!;
    expect(shapeDraft('2026-03', saved)).toEqual({ month: '2026-03', heightCm: String(saved.heightCm), weightKg: String(saved.weightKg), morph: saved.morph });
  });

  it('turns a slider into a morph target, with the middle as drawn', () => {
    expect([0, 0.5, 1].map(influence)).toEqual([-1, 0, 1]);
  });
});

describe('the muscles of a day', () => {
  it('are a share of the most worked one, and nothing on a rest day', () => {
    const data = seed();
    const only: SplitSession = { ...upper, weekday: 3, exercises: [{ exerciseId: 'bench', sets: 4, reps: 6 }] };
    const planned = { ...data, body: { ...data.body, split: [only], plan: [] } };
    expect(plannedMuscles(planned, TODAY)).toEqual({ chest: 1, triceps: 0.5, shoulders: 0.5 });
    expect(plannedMuscles(planned, '2026-03-12')).toEqual({});
  });
});

describe('Today', () => {
  const on = (data: ReturnType<typeof seed>, day: string) => weekStrip(data, TODAY).find((d) => d.day === day)!.marks.map((m) => `${m.title} ${m.done ? 'done' : 'to do'}`);
  const change = (splitId: string, to: string | null) => ({ type: 'plan.mark', mark: { id: `change:${splitId}:${TODAY}`, kind: 'change', splitId, date: TODAY, to } }) as const;

  it('marks the week Monday to Sunday: done where it was done, the rest where it is set now', () => {
    let data = apply(seed(), change('upper-b', '2026-03-14'));
    expect(weekStrip(data, TODAY).map((d) => d.day)).toEqual(['2026-03-09', '2026-03-10', '2026-03-11', '2026-03-12', '2026-03-13', '2026-03-14', '2026-03-15']);
    expect(on(data, TODAY)).toEqual(['BJJ, 6 to 8 PM to do']);
    expect(on(data, '2026-03-14')).toEqual(['Interval run to do', 'Upper B to do']);
    data = apply(data, change('bjj-wed', null));
    expect(on(data, TODAY)).toEqual([]);
    data = apply(data, { type: 'workout.complete', splitId: 'upper-b', sessionType: 'lift', title: 'Upper B', sets: [{ exerciseId: 'press', reps: 4, loadKg: 41 }], durationMin: 50 });
    expect(on(data, TODAY)).toEqual(['Upper B done']);
    expect(on(data, '2026-03-14')).toEqual(['Interval run to do']);
    expect(timeline(data, TODAY).filter((i) => i.kind === 'planned')).toEqual([]);
  });

  it('says what a session still to do holds', () => {
    const data = seed();
    const line = (id: string) => plannedLine(data, data.body.split.find((s) => s.id === id)!);
    expect(line('upper-b')).toMatch(/^4 exercises, about \d+ min$/);
    expect(line('run-easy')).toBe('5 km easy, 06:00');
    expect(line('bjj-wed')).toBe('Mat class');
  });
});
