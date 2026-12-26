import { describe, expect, it } from 'vitest';
import { addDays, dayKey, fromDayKey } from '../../src/core/dates';
import { splitFor } from '../../src/core/rules';
import type { AppData, PlanMark, SplitSession, WorkoutSession } from '../../src/core/types';
import { asksRestart, changeMark, ease, freeDay, lastBreak, liftPlan, recovery, runPlan, suggestions, undoMark, weekDays, weekPlan, weekSummary } from '../../src/regions/body/plan';
import { buildPlan } from '../../src/regions/body/setup';
import { apply, NOW, run, seed, TODAY } from './helpers';

const lift: SplitSession = { id: 'l', weekday: 1, time: '07:00', type: 'lift', title: 'Lower', exercises: [{ exerciseId: 'squat', sets: 2, reps: 8, loadKg: 60 }], intensity: 'moderate' };
const tempo: SplitSession = { id: 'r', weekday: 2, time: '06:00', type: 'run', title: 'Tempo', exercises: [], run: { kind: 'tempo', distanceKm: 7 }, intensity: 'moderate' };
const mat: SplitSession = { id: 'b', weekday: 4, time: '18:00', type: 'bjj', title: 'BJJ', exercises: [], intensity: 'heavy' };
const did = (split: SplitSession, date: string, more: Partial<WorkoutSession> = {}): WorkoutSession => ({ id: `${split.id}-${date}`, date, completedAt: fromDayKey(date).toISOString(), splitId: split.id, type: split.type, title: split.title, sets: [], durationMin: 45, muscles: {}, intensity: split.intensity, ...more });
const squats = (reps: number[], loadKg: number) => reps.map((r) => ({ exerciseId: 'squat', reps: r, loadKg }));

/** The sample with this plan and history in place of its own. */
function body(split: SplitSession[], sessions: WorkoutSession[], plan: PlanMark[] = []): AppData {
  const data = seed();
  return { ...data, body: { ...data.body, split, sessions, plan } };
}
const states = (data: AppData, today = TODAY) => weekPlan(data, today).map((s) => `${s.split.id} ${s.state}`);

// TODAY is a Wednesday.
const LAST_WEEK = [did(lift, '2026-03-02'), did(tempo, '2026-03-03'), did(mat, '2026-03-05')];

describe('the week', () => {
  it('knows done, open and planned, and never counts what was before the first day', () => {
    expect(states(body([lift, tempo, mat], [...LAST_WEEK, did(lift, '2026-03-09')]))).toEqual(['l done', 'r open', 'b planned']);
    expect(states(body([lift, tempo, mat], []))).toEqual(['b planned']);
    expect(weekSummary([])).toBe('Nothing is planned this week.');
  });

  it('moves a session in every screen that asks for a day, or lets it go', () => {
    let data = body([lift, tempo, mat], LAST_WEEK);
    const open = weekPlan(data, TODAY).find((s) => s.split.id === 'r')!;
    data = apply(data, { type: 'plan.mark', mark: changeMark(open, TODAY) });
    expect(states(data)).toEqual(['l open', 'r moved', 'b planned']);
    expect(splitFor(data, TODAY).map((s) => s.id)).toEqual(['r']);
    expect(splitFor(data, '2026-03-10')).toEqual([]);
    expect(weekDays(data, TODAY).map((d) => d.state)).toEqual(['open', 'moved', 'today', 'planned', 'rest', 'rest', 'rest']);
    data = apply(data, { type: 'plan.mark', mark: changeMark(open, null) });
    expect(states(data)).toEqual(['l open', 'r skipped', 'b planned']);
    expect(weekSummary(weekPlan(data, TODAY))).toBe('3 sessions this week: 1 let go, 1 still open.');
    data = apply(data, { type: 'plan.unmark', markId: changeMark(open, null).id });
    expect(states(data)).toEqual(['l open', 'r open', 'b planned']);
    // Next week is as it was.
    expect(splitFor(data, '2026-03-17').map((s) => s.id)).toEqual(['r']);
  });

  it('refuses a day in another week, and a session that is gone', () => {
    const data = body([lift], LAST_WEEK);
    expect(run(data, { type: 'plan.mark', mark: { id: 'x', kind: 'change', splitId: 'l', date: '2026-03-09', to: '2026-03-16' } })).toMatchObject({ ok: false, error: { code: 'invalid' } });
    expect(run(data, { type: 'plan.mark', mark: { id: 'x', kind: 'change', splitId: 'no', date: '2026-03-09', to: null } })).toMatchObject({ ok: false, error: { code: 'not_found' } });
  });

  it('offers the next day without two of a kind or two hard sessions', () => {
    const rolls = { ...mat, id: 'b2', weekday: 2 };
    const data = body([rolls, mat], LAST_WEEK);
    const open = weekPlan(data, TODAY).find((s) => s.split.id === 'b2')!;
    expect(freeDay(data, open, '2026-03-12')).toBe('2026-03-13');
    expect(freeDay(data, open, TODAY)).toBe(TODAY);
  });
});

describe('after days off', () => {
  const after = (days: number, plan: PlanMark[] = []) => body([lift], [did(lift, addDays(TODAY, -days - 1), { sets: squats([8, 8], 60), effort: 7 })], plan);

  it.each([[6, null], [7, 0.9], [13, 0.9], [14, 0.8], [27, 0.8], [28, 0.7]])('%i days', (days, factor) => {
    expect(ease(after(days), TODAY)?.factor ?? null).toBe(factor);
  });

  it('makes the load lighter and takes a set off, and says why', () => {
    expect(liftPlan(after(14), lift, lift.exercises[0]!, TODAY)).toMatchObject({ sets: 1, loadKg: 47.5, change: { from: 60, reason: 'About 20% lighter after 14 days off' } });
  });

  it('lasts for the first week back, and runs stay easy after two weeks', () => {
    const data = body([lift, tempo], [did(lift, '2026-02-20'), did(lift, '2026-03-09')]);
    expect(lastBreak(data, TODAY)).toEqual({ days: 16, over: true });
    expect(runPlan(data, tempo, TODAY)).toMatchObject({ kind: 'easy' });
    expect(ease(data, '2026-03-15')?.factor).toBe(0.8);
    expect(lastBreak(body([lift], [did(lift, '2026-02-20'), did(lift, '2026-03-03')]), TODAY)).toMatchObject({ days: 7, over: false });
  });

  it('asks how to come back, and does as told', () => {
    const mode = (m: 'repeat' | 'ahead' | 'ease'): PlanMark => ({ id: 'restart', kind: 'restart', date: TODAY, mode: m });
    expect([asksRestart(after(3), TODAY), asksRestart(after(9), TODAY), asksRestart(after(9, [mode('ease')]), TODAY)]).toEqual([false, true, false]);
    expect(ease(after(9, [mode('ahead')]), TODAY)).toBeNull();
    expect(liftPlan(after(9, [mode('repeat')]), lift, lift.exercises[0]!, TODAY).loadKg).toBe(60);
    expect(ease(after(3, [mode('ease')]), TODAY)?.factor).toBe(0.9);
    expect(ease(after(9, [{ id: 'rule:break', kind: 'rule', date: TODAY, rule: 'break', off: true }]), TODAY)).toBeNull();
  });
});

describe('loads', () => {
  const twice = (a: number[], b: number[], effort?: number, plan: PlanMark[] = []) => body([lift], [did(lift, '2026-03-02', { sets: squats(a, 60) }), did(lift, '2026-03-09', { sets: squats(b, 60), ...(effort ? { effort } : {}) })], plan);
  const next = (data: AppData) => liftPlan(data, lift, lift.exercises[0]!, TODAY);

  it('goes up one step only with every set at the top and reps to spare', () => {
    expect(next(twice([8, 8], [8, 8], 8))).toMatchObject({ loadKg: 62.5, change: { from: 60 } });
    expect(next(twice([8, 8], [8, 8], 9)).loadKg).toBe(60);
    expect(next(twice([8, 8], [8, 7], 6)).loadKg).toBe(60);
    // How hard it was is not known.
    expect(next(twice([8, 8], [8, 8])).loadKg).toBe(60);
  });

  it('drops after two sessions below the range, not after one', () => {
    expect(next(twice([5, 5], [6, 5], 9)).loadKg).toBe(55);
    expect(next(twice([8, 8], [6, 5], 9)).loadKg).toBe(60);
  });

  it('is undone for that session only', () => {
    const key = next(twice([8, 8], [8, 8], 7)).change!.key;
    expect(next(twice([8, 8], [8, 8], 7, [undoMark(key, TODAY)])).loadKg).toBe(60);
  });

  it('holds a long run to a tenth more than the longest', () => {
    const long: SplitSession = { ...tempo, run: { kind: 'long', distanceKm: 14 } };
    const data = body([long], [did(long, '2026-03-08', { run: { distanceKm: 10, durationSec: 3600, heatAdjusted: false } })]);
    expect(runPlan(data, long, TODAY)).toMatchObject({ distanceKm: 11, kind: 'long' });
    expect(runPlan(body([long], [did(lift, '2026-03-08')]), long, TODAY)).toEqual({ distanceKm: 14, kind: 'long' });
  });
});

describe('patterns', () => {
  const weeks = [1, 2, 3, 4].map((n) => addDays('2026-03-09', -7 * n));

  it('suggests a better day for a slot missed three weeks in four, and moves it on a yes', () => {
    const data = body([lift, tempo, mat], [did(tempo, addDays(weeks[3]!, 1)), ...weeks.flatMap((w) => [did(lift, w), did(mat, addDays(w, 3))])]);
    const found = suggestions(data, TODAY).find((s) => s.key === 'slot:r')!;
    expect(found).toMatchObject({ title: 'Move Tempo to Mondays', reason: 'Missed 3 of the last 4 weeks' });
    expect(apply(data, found.yes).body.split.find((s) => s.id === 'r')).toMatchObject({ weekday: 1, time: '06:00' });
    const no = apply(data, { type: 'plan.mark', mark: undoMark('slot:r', TODAY) });
    expect(suggestions(no, TODAY).some((s) => s.key === 'slot:r')).toBe(false);
  });

  it('suggests a smaller plan after three short weeks, and says nothing without the history', () => {
    const data = body([lift, tempo, mat], weeks.flatMap((w) => [did(lift, w), did(mat, addDays(w, 3))]));
    expect(suggestions(data, TODAY).find((s) => s.key === 'size')).toMatchObject({ title: 'Plan 2 sessions a week', reason: 'You did 2, 2 and 2 of 3 lately. Takes out Tempo' });
    expect(suggestions(body([lift, tempo, mat], [did(lift, '2026-03-09')]), TODAY)).toEqual([]);
  });

  it('forgets what came before the day it was told to', () => {
    const data = body([lift, tempo, mat], weeks.flatMap((w) => [did(lift, w), did(mat, addDays(w, 3))]), [{ id: 'rule:size', kind: 'rule', date: TODAY, rule: 'size', off: false, since: TODAY }, { id: 'rule:slot', kind: 'rule', date: TODAY, rule: 'slot', off: true }]);
    expect(suggestions(data, TODAY)).toEqual([]);
  });
});

describe('recovery', () => {
  it('is empty right after hard sets and fades over three days, and a word from the person wins', () => {
    const at = (day: string) => body([lift], [did(lift, day, { muscles: { quads: 8 }, effort: 9 })]);
    const legs = (data: AppData) => recovery(data, TODAY, NOW).find((r) => r.area === 'legs')!;
    expect(legs(at(TODAY))).toMatchObject({ share: 0, ready: false });
    expect(legs(at('2026-03-08'))).toMatchObject({ share: 1, ready: true });
    const said = apply(at(TODAY), { type: 'plan.mark', mark: { id: 'recovery:legs', kind: 'recovery', date: TODAY, area: 'legs', ready: true } });
    expect(legs(said)).toMatchObject({ ready: true, own: true });
  });
});

describe('first use', () => {
  it('builds a plan that can be saved for every answer, light when training has stopped', () => {
    for (const days of [2, 3, 4, 5]) {
      for (const equipment of [['gym'], ['dumbbells', 'road'], ['none'], ['mat'], ['road'], ['gym', 'mat', 'road']] as const) {
        const plan = buildPlan(days, [...equipment]);
        expect(plan.split).toHaveLength(days);
        const empty = body([], []);
        const data = apply({ ...empty, body: { ...empty.body, exercises: [] } }, { type: 'plan.start', setup: { id: 'setup', kind: 'setup', date: TODAY, daysPerWeek: days, equipment: [...equipment], last: 'weeks' }, ...plan });
        expect(ease(data, TODAY)?.factor).toBe(0.8);
        expect(ease(data, addDays(TODAY, 7))).toBeNull();
        expect(weekPlan(data, TODAY).some((s) => s.state === 'open')).toBe(false);
      }
    }
  });

  it('never replaces a plan', () => {
    expect(run(seed(), { type: 'plan.start', setup: { id: 'setup', kind: 'setup', date: TODAY, daysPerWeek: 3, equipment: ['none'], last: 'week' }, ...buildPlan(3, ['none']) }).ok).toBe(false);
  });
});

it('the sample has a week to look at', () => {
  const data = seed();
  expect(dayKey(NOW)).toBe(TODAY);
  expect(weekPlan(data, TODAY)).toHaveLength(12);
  expect(ease(data, TODAY)).toBeNull();
});
