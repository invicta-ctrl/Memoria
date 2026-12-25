// What region screens rely on: the command checks and the derived values in core.
import { describe, expect, it } from 'vitest';
import { formatClock, secondsLeft } from '../../src/core/countdown';
import { bloodline, fuelTarget, heatPaceFactor, isLowSleep, mindByDay, mindByPillar, openLoops, personByName, personLinks, ringToken, searchMind } from '../../src/core/rules';
import { PILLARS } from '../../src/core/types';
import type { AppData, Person } from '../../src/core/types';
import { apply, run, seed, TODAY } from './helpers';

const invalid = (data: AppData, command: Parameters<typeof run>[1]) => expect(run(data, command)).toMatchObject({ ok: false, error: { code: 'invalid' } });
const fuelTicked = (data: AppData) => data.rhythm.habits.find((h) => h.id === 'habit-fuel')?.history.includes(TODAY);
const eat = (kcal: number) => ({ type: 'meal.log', name: 'Meal', kcal, proteinG: 1 }) as const;

describe('Fuel to target', () => {
  // Noon on a fresh day with no meals.
  const empty = { ...seed(), body: { ...seed().body, meals: [] } };
  const target = fuelTarget(empty, TODAY);

  it('is ticked only once the meals add up to the day’s target', () => {
    const snack = apply(empty, eat(200));
    expect(fuelTicked(snack)).toBe(false);
    expect(fuelTicked(apply(snack, eat(target - 200)))).toBe(true);
  });

  it('is taken back when the meal that reached it is removed', () => {
    const fed = apply(empty, eat(target));
    expect(fuelTicked(apply(fed, { type: 'meal.remove', mealId: fed.body.meals[0]!.id }))).toBe(false);
  });

  it('leaves a manual tick alone when a meal is removed short of the target', () => {
    const ticked = apply(apply(empty, { type: 'habit.toggle', habitId: 'habit-fuel' }), eat(200));
    expect(fuelTicked(apply(ticked, { type: 'meal.remove', mealId: ticked.body.meals[0]!.id }))).toBe(true);
  });
});

describe('a priority and its task', () => {
  const data = seed();
  const titles = (d: AppData) => openLoops(d, TODAY).map((l) => l.title);
  const priority = data.priority!.title;

  it('stays an open loop when the task is deleted or parked', () => {
    expect(titles(data)).not.toContain(priority);
    const removed = apply(data, { type: 'task.remove', taskId: 'task-steel-1' });
    expect(removed.priority).not.toHaveProperty('taskId');
    expect(titles(removed)).toContain(priority);
    expect(titles(apply(data, { type: 'task.update', taskId: 'task-steel-1', patch: { status: 'parked' } }))).toContain(priority);
  });

  it('finishes the linked task when marked done, and undo leaves the task finished', () => {
    const task = (d: AppData) => d.focus.tasks.find((t) => t.id === 'task-steel-1')!;
    const marked = run(data, { type: 'priority.toggle', done: true });
    if (!marked.ok) throw new Error(marked.error.message);
    expect(marked.data.priority).toMatchObject({ done: true, taskId: 'task-steel-1' });
    expect(task(marked.data).status).toBe('done');
    expect(marked.events.map((e) => e.kind)).toEqual(['task.completed']);
    const undone = apply(marked.data, { type: 'priority.toggle', done: false });
    expect(undone.priority?.done).toBe(false);
    expect(task(undone).status).toBe('done');
    // A second Mark done does not complete the task again.
    expect(run(undone, { type: 'priority.toggle', done: true })).toMatchObject({ ok: true, events: [] });
  });

  it('cannot point at a task that does not exist', () => {
    expect(run(data, { type: 'priority.set', title: 'x', taskId: 'nope' })).toMatchObject({ ok: false, error: { code: 'not_found' } });
  });
});

describe('dates', () => {
  it.each(['2026-03-12', '2026-3-1', '2026-02-30', '2026-03-11T00:00:00Z'])('refuses to record %s', (date) => {
    invalid(seed(), { type: 'sleep.log', hours: 5, quality: 'foggy', date });
    invalid(seed(), { type: 'habit.toggle', habitId: 'habit-water', date });
    invalid(seed(), { type: 'meal.log', name: 'x', kcal: 1, proteinG: 1, date });
  });

  it('allows a due date ahead, but only as a day', () => {
    expect(run(seed(), { type: 'task.add', projectId: 'astral', title: 'x', due: '2027-01-01' }).ok).toBe(true);
    invalid(seed(), { type: 'task.add', projectId: 'astral', title: 'x', due: 'tomorrow' });
    invalid(seed(), { type: 'task.update', taskId: 'task-mste', patch: { due: '2026-13-01' } });
  });

  it('narrows the screen for today’s short night, not an old one', () => {
    const data = apply(seed(), { type: 'sleep.log', hours: 5, quality: 'foggy' });
    expect(isLowSleep(data, TODAY)).toBe(true);
    expect(isLowSleep(data, '2026-03-12')).toBe(false);
  });
});

describe('values at the boundary', () => {
  const snapshot = seed().body.monthly[0]!;
  const workout = { type: 'workout.complete' as const, sessionType: 'run' as const, title: 'Run', sets: [], durationMin: 30 };

  it('refuses settings, snapshots and workouts out of range', () => {
    const data = seed();
    invalid(data, { type: 'settings.update', patch: { restSeconds: Number.NaN } });
    invalid(data, { type: 'settings.update', patch: { proteinTargetG: -1 } });
    invalid(data, { type: 'settings.update', patch: { theme: 'neon' as never } });
    invalid(data, { type: 'body.saveSnapshot', snapshot: { ...snapshot, heightCm: 0 } });
    invalid(data, { type: 'body.saveSnapshot', snapshot: { ...snapshot, weightKg: Number.NaN } });
    invalid(data, { type: 'body.saveSnapshot', snapshot: { ...snapshot, month: '2026-04' } });
    invalid(data, { ...workout, run: { distanceKm: -1, durationSec: 100, heatAdjusted: false } });
    invalid(data, { ...workout, run: { distanceKm: 5, durationSec: Number.NaN, heatAdjusted: false } });
    invalid(data, { ...workout, sessionType: 'lift', sets: [{ exerciseId: 'nope', reps: 5, loadKg: 1 }] });
  });
});

describe('person.save', () => {
  const data = seed();
  const ana = data.people.find((p) => p.id === 'ana')!;
  const save = (change: Partial<Person>) => ({ type: 'person.save', person: { ...ana, ...change } }) as const;

  it('stores the handle as the parser reads it', () => {
    expect(apply(data, save({ handle: ' @Ana2 ' })).people.find((p) => p.id === 'ana')?.handle).toBe('ana2');
    expect(apply(data, save({ handle: '' })).people.find((p) => p.id === 'ana')).not.toHaveProperty('handle');
  });

  it('refuses a taken name or handle, a bad ring and a bad closeness', () => {
    invalid(data, save({ handle: 'Ben' }));
    invalid(data, save({ name: 'ben sample-cruz' }));
    invalid(data, save({ name: 'A [[B]]' }));
    invalid(data, save({ ring: 'boss' as never }));
    invalid(data, save({ closeness: 11 }));
  });

  it('carries a rename into the relations that name the person', () => {
    const after = apply(data, save({ name: 'Ana Renamed' }));
    expect(after.people.find((p) => p.is_self)?.friend).toContain('[[Ana Renamed]]');
    expect(personLinks(after)).toHaveLength(personLinks(data).length);
  });
});

describe('the Network rules', () => {
  const data = seed();

  it('resolves relation links to people', () => {
    expect(personByName(data, '[[ana example|Ana]]')?.id).toBe('ana');
    expect(personLinks(data)).toContainEqual({ source: 'me', target: 'mara', kind: 'parent' });
  });

  it('finds the bloodline, partners and friends left out', () => {
    expect([...bloodline(data)].sort()).toEqual(['lia', 'lola', 'mara', 'me', 'nilo']);
  });

  it('names the ring color token', () => expect(ringToken('best_friend')).toBe('--ring-best-friend'));
});

describe('the Mind lenses', () => {
  const { mind } = seed();

  it('groups everything but the hubs by pillar', () => {
    const groups = mindByPillar(mind);
    expect(Object.keys(groups)).toEqual([...PILLARS]);
    expect(Object.values(groups).flat()).toHaveLength(mind.nodes.filter((n) => n.kind !== 'hub').length);
  });

  it('lists memories by day, newest first', () => {
    const days = mindByDay(mind);
    expect(days.map((d) => d.day)).toEqual(days.map((d) => d.day).sort().reverse());
    expect(days.flatMap((d) => d.nodes).every((n) => ['note', 'thought', 'workout', 'task'].includes(n.kind))).toBe(true);
  });

  it('searches labels and tags', () => {
    expect(searchMind(mind, '  ')).toEqual([]);
    // The note ends in "#cele", past the 60 characters its label keeps, so only the tag can find it.
    expect(searchMind(mind, '#cele').map((n) => n.id)).toContain('note:note-2');
  });
});

describe('small rules', () => {
  it('slows a run by the heat index, only when asked', () => {
    const settings = seed().settings;
    expect(heatPaceFactor(settings)).toBe(1);
    expect(heatPaceFactor({ ...settings, heatAdjust: true, heatIndexC: 34 })).toBeCloseTo(1.07);
    expect(heatPaceFactor({ ...settings, heatAdjust: true, heatIndexC: 60 })).toBeCloseTo(1.15);
  });

  it('counts a timer down to zero', () => {
    expect([secondsLeft(10_000, 500), secondsLeft(10_000, 12_000)]).toEqual([10, 0]);
    expect(formatClock(90)).toBe('1:30');
  });

  it('keeps the sample sleep habit in step with the sleep log', () => {
    const data = seed();
    const ticked = data.rhythm.habits.find((h) => h.id === 'habit-sleep')!.history;
    expect(ticked.length).toBeGreaterThan(0);
    for (const day of ticked) expect(data.sleep.find((s) => s.date === day)?.hours).toBeGreaterThanOrEqual(8);
  });
});
