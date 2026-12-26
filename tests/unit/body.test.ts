import { describe, expect, it } from 'vitest';
import { previousSession } from '../../src/core/rules';
import { MUSCLE_GROUPS, type SplitSession, type WorkoutSession } from '../../src/core/types';
import { morphPart, PARTS } from '../../src/regions/body/figure';
import { doneSets, draftFor, formatPace, formatTime, parseTime, recall, sameRun, targetPace, timeline, typed, weekOptions } from '../../src/regions/body/logic';
import { apply, seed, TODAY } from './helpers';

const upper: SplitSession = { id: 'u', weekday: 1, time: '07:00', type: 'lift', title: 'Upper', exercises: [{ exerciseId: 'bench', sets: 3, reps: 6, loadKg: 60 }], intensity: 'moderate' };
const session = (more: Partial<WorkoutSession>): WorkoutSession => ({ id: 's', date: '2026-03-02', completedAt: '2026-03-02T09:00:00.000Z', type: 'lift', title: 'Upper', sets: [], durationMin: 60, muscles: {}, intensity: 'moderate', ...more });
const bench = (reps: number, loadKg: number) => ({ exerciseId: 'bench', reps, loadKg });

describe('lift draft and recall', () => {
  it('starts from the plan, or from last time', () => {
    expect(draftFor(upper).map((s) => [s.reps, s.loadKg, s.done])).toEqual([['6', '60', false], ['6', '60', false], ['6', '60', false]]);
    const previous = session({ sets: [bench(6, 62.5), bench(5, 62.5)] });
    expect(draftFor(upper, previous).map((s) => `${s.reps}@${s.loadKg}`)).toEqual(['6@62.5', '5@62.5', '5@62.5']);
  });

  it('keeps only sets marked done, and refuses a blank number', () => {
    const [first, second] = draftFor(upper);
    expect(doneSets([{ ...first!, done: true }, second!])).toEqual([bench(6, 60)]);
    expect(doneSets([{ ...first!, done: true, reps: '' }])).toBeNull();
    expect(doneSets([{ ...first!, done: true, loadKg: ' ' }])).toBeNull();
    expect(doneSets([{ ...first!, done: true, reps: '2.5' }])).toBeNull();
    expect(typed('  ')).toBeNaN();
  });

  it('folds equal sets together', () => {
    expect(recall(session({ sets: [bench(6, 60), bench(6, 60), bench(5, 60)] }), 'bench')).toBe('2 × 6 at 60 kg, 1 × 5 at 60 kg');
    expect(recall(session({ sets: [{ exerciseId: 'pullup', reps: 8, loadKg: 0 }] }), 'pullup')).toBe('1 × 8');
    expect(recall(undefined, 'bench')).toBe('');
  });

  it('recalls a workout saved through the command, from the next day on', () => {
    const data = apply(seed(), { type: 'workout.complete', splitId: 'upper-b', sessionType: 'lift', title: 'Upper B', sets: [{ exerciseId: 'press', reps: 4, loadKg: 41 }], durationMin: 50 });
    expect(recall(previousSession(data, 'upper-b', '2026-03-12'), 'press')).toBe('1 × 4 at 41 kg');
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

describe('figure', () => {
  const middle = { bodyFat: 0.5, shoulders: 0.5, waist: 0.5, muscle: 0.5 };

  it('has a part for every muscle group', () => {
    for (const muscle of MUSCLE_GROUPS) expect(PARTS.some((p) => p.muscle === muscle), muscle).toBe(true);
  });

  it('is unchanged with every slider in the middle, and each slider moves its own parts', () => {
    for (const part of PARTS) expect(morphPart(part, middle)).toEqual({ x: part.x, rx: part.rx, rz: part.rz });
    const arm = PARTS.find((p) => p.muscle === 'biceps' && p.x > 0)!;
    const core = PARTS.find((p) => p.muscle === 'core')!;
    expect(morphPart(arm, { ...middle, muscle: 1 }).rx).toBeGreaterThan(arm.rx);
    expect(morphPart(arm, { ...middle, shoulders: 1 }).x).toBeGreaterThan(arm.x);
    expect(morphPart(core, { ...middle, waist: 1 }).rx).toBeGreaterThan(core.rx);
    expect(morphPart(core, { ...middle, bodyFat: 0 }).rx).toBeLessThan(core.rx);
  });
});
