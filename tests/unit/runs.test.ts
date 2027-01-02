import { describe, expect, it } from 'vitest';
import { EXERCISES } from '../../src/core/catalogue';
import { loadLibrary } from '../../src/regions/body/library';
import { asWorkout, LIFT_PLANS, planMinutes, RUN_PLANS, stepAt } from '../../src/regions/body/workout-plans';
import { between, end, kmOf, parseTrack, pause, ranFor, resume, startTrack, step, type Place, type Track } from '../../src/regions/body/track';
import { run, seed } from './helpers';

const T = 1_798_900_000_000;
/** Ten metres north is about 0.00009 degrees. */
const place = (metres: number, seconds: number, accuracy = 5): Place => ({ lat: 10 + metres / 111_195, lon: 120, accuracy, at: T + seconds * 1000 });
const walk = (track: Track, places: Place[]) => places.reduce(({ track: t, from }, to) => step(t, from, to), { track, from: undefined as Place | undefined }).track;

describe('a run under way', () => {
  it('counts by the clock, without its pauses', () => {
    let track = startTrack(T, { title: 'Run' });
    expect(ranFor(track, T + 61_900)).toBe(61);
    track = pause(track, T + 60_000);
    expect(ranFor(track, T + 500_000)).toBe(60);
    track = resume(track, T + 100_000);
    expect(ranFor(track, T + 130_000)).toBe(90);
    expect(ranFor(end(track, T + 130_000), T + 900_000)).toBe(90);
    // Finished while paused: it ended when it was paused.
    expect(ranFor(end(pause(track, T + 130_000), T + 999_000), T + 999_999)).toBe(90);
  });

  it('adds up the way, and standing still adds nothing', () => {
    const start = startTrack(T, { title: 'Run' });
    expect(between(place(0, 0), place(1000, 0))).toBeCloseTo(1000, -1);
    const km = walk(start, Array.from({ length: 101 }, (_, i) => place(i * 10, i * 4)));
    expect(kmOf(km)).toBe(1);
    expect(km.lost).toBeUndefined();
    const still = walk(start, Array.from({ length: 200 }, (_, i) => place(i % 2 ? 3 : 0, i)));
    expect(still.metres).toBe(0);
  });

  it('leaves out a vague place and a jump no one runs, and says when the way was lost', () => {
    const start = startTrack(T, { title: 'Run' });
    expect(walk(start, [place(0, 0), place(500, 5, 200), place(20, 10)]).metres).toBeCloseTo(20, 0);
    expect(walk(start, [place(0, 0), place(900, 2), place(20, 10)]).metres).toBeCloseTo(20, 0);
    const locked = walk(start, [place(0, 0), place(600, 300)]);
    expect([kmOf(locked), locked.lost]).toEqual([0.6, true]);
    expect(walk(pause(start, T), [place(0, 0), place(100, 30)]).metres).toBe(0);
  });

  it('is kept without a single place in it, and nothing else is taken for one', () => {
    const text = JSON.stringify(walk(startTrack(T, { title: 'Run' }), [place(0, 0), place(50, 15)]));
    expect(text).not.toMatch(/lat|lon|120/);
    expect(parseTrack(text)?.metres).toBeCloseTo(50, 0);
    for (const bad of ['', 'x', 'null', '{}']) expect(parseTrack(bad)).toBeNull();
  });
});

describe('the ready-made workouts', () => {
  it('name only exercises of the library, and are saved as any workout is', async () => {
    const library = await loadLibrary();
    for (const plan of LIFT_PLANS) {
      for (const day of plan.days) {
        for (const { exerciseId } of day.items) expect(library.byId.has(exerciseId) || EXERCISES.some((e) => e.id === exerciseId), exerciseId).toBe(true);
      }
      expect(plan.source.url).toMatch(/^https:/);
    }
    expect(run(seed(), { type: 'routine.save', workout: asWorkout(LIFT_PLANS[1]!.days[0]!), weekdays: [] }).ok).toBe(true);
  });

  it('have run plans with one address each, and every second of them belongs to a step', () => {
    expect(new Set(RUN_PLANS.map((p) => p.id)).size).toBe(RUN_PLANS.length);
    for (const plan of RUN_PLANS) {
      expect(planMinutes(plan), plan.id).toBeGreaterThan(10);
      expect(plan.steps.every((s) => s.seconds > 0)).toBe(true);
    }
    const [one, two] = RUN_PLANS[0]!.steps;
    expect(stepAt(RUN_PLANS[0]!.steps, 0)).toEqual({ index: 0, step: one, left: one!.seconds });
    expect(stepAt(RUN_PLANS[0]!.steps, one!.seconds)).toEqual({ index: 1, step: two, left: two!.seconds });
    expect(stepAt(RUN_PLANS[0]!.steps, 1e6)).toBeUndefined();
  });
});
