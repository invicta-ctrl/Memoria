import { describe, expect, it } from 'vitest';
import { isAppData, LocalMockAdapter, STORAGE_KEY } from '../../src/core/data-adapter';
import { weekSets } from '../../src/core/rules';
import type { AppData, SetLog } from '../../src/core/types';
import { apply, MemoryStorage, NOW, run, seed, TODAY } from './helpers';

const open = (storage: MemoryStorage | null) => new LocalMockAdapter({ seed, storage, now: () => NOW });
const squats = (count: number): SetLog[] => Array.from({ length: count }, () => ({ exerciseId: 'squat', reps: 5, loadKg: 60 }));
const lift = (sets: number, date = TODAY) => ({ type: 'workout.complete', sessionType: 'lift', title: 'Squats', sets: squats(sets), durationMin: 30, date }) as const;
const habit = (data: AppData, id: string, day = TODAY) => data.rhythm.habits.find((h) => h.id === id)!.history.includes(day);
const fuel = (data: AppData, day = TODAY) => data.body.fuelDays.find((f) => f.date === day);
const last = (data: AppData) => data.body.sessions.at(-1)!;
const bare = (): AppData => {
  const data = seed();
  return { ...data, events: [], body: { ...data.body, sessions: [], fuelDays: [], weekly: [], meals: [] }, rhythm: { ...data.rhythm, habits: data.rhythm.habits.map((h) => ({ ...h, history: [] })) } };
};

/** The sample as version 1 saved it: none of what version 2 added. */
function versionOne(change: (data: AppData) => void = () => {}): string {
  const data = seed();
  change(data);
  return JSON.stringify({
    version: 1,
    data: {
      ...data,
      body: {
        ...data.body,
        sessions: data.body.sessions.map(({ muscles: _, intensity: __, ...session }) => session),
        fuelDays: data.body.fuelDays.map(({ hand: _, ...day }) => day),
      },
    },
  });
}

describe('upgrading version 1 data', () => {
  it('keeps every entry, adds what was missing and copies the old value aside', async () => {
    const storage = new MemoryStorage();
    const raw = versionOne();
    storage.setItem(STORAGE_KEY, raw);
    const { data, status } = await open(storage).load();

    expect(status).toEqual({ state: 'ok' });
    expect(storage.getItem(`${STORAGE_KEY}:backup`)).toBe(raw);
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!).version).toBe(2);
    const old = JSON.parse(raw).data as AppData;
    expect(data.body.sessions.map((s) => s.id)).toEqual(old.body.sessions.map((s) => s.id));
    expect(data.body.meals).toEqual(old.body.meals);
    expect(data.notes).toEqual(old.notes);
    expect(data.body.sessions).toEqual(seed().body.sessions);
  });

  it('treats a day level that no workout explains as chosen by hand', async () => {
    const storage = new MemoryStorage();
    storage.setItem(STORAGE_KEY, versionOne((d) => {
      d.body.sessions = [];
      d.body.fuelDays = [{ date: TODAY, intensity: 'heavy', targetKcal: 2000 }];
    }));
    expect(fuel((await open(storage).load()).data)).toMatchObject({ intensity: 'heavy', hand: 'heavy' });
  });

  it('leaves the old value where it is when there is no room to copy it', async () => {
    const storage = new MemoryStorage();
    const raw = versionOne();
    storage.setItem(STORAGE_KEY, raw);
    storage.quota = true;
    expect((await open(storage).load()).status).toEqual({ state: 'volatile', reason: 'quota' });
    expect(storage.getItem(STORAGE_KEY)).toBe(raw);
  });

  it('does not let a tab still on the old version replace upgraded data', async () => {
    const storage = new MemoryStorage();
    const adapter = open(storage);
    await adapter.dispatch({ type: 'note.capture', text: 'mine', source: 'text' });
    const older = versionOne();
    storage.setItem(STORAGE_KEY, older);
    await adapter.dispatch({ type: 'note.capture', text: 'next', source: 'text' });
    expect((await adapter.load()).data.notes.slice(0, 2).map((n) => n.own)).toEqual(['next', 'mine']);
    expect(storage.getItem(`${STORAGE_KEY}:backup`)).toBe(older);
  });
});

describe('backup and restore', () => {
  const mine = { type: 'note.capture', text: 'only mine', source: 'text' } as const;

  it('brings everything back, keeping what it replaced', async () => {
    const storage = new MemoryStorage();
    const adapter = open(storage);
    await adapter.dispatch(mine);
    const file = await adapter.backup();
    await adapter.reset();
    const replaced = storage.getItem(STORAGE_KEY);
    expect(await adapter.restore(file)).toEqual({ ok: true, events: [] });
    expect((await open(storage).load()).data.notes[0]?.own).toBe('only mine');
    expect(storage.getItem(`${STORAGE_KEY}:backup`)).toBe(replaced);
  });

  it('reads a version 1 backup', async () => {
    const adapter = open(new MemoryStorage());
    expect(await adapter.restore(versionOne())).toMatchObject({ ok: true });
    expect(isAppData((await adapter.load()).data)).toBe(true);
  });

  it.each([
    ['unreadable text', '{nope', 'not a Memoria backup'],
    ['another file', '{"hello":1}', 'not a Memoria backup'],
    ['a damaged backup', '{"version":2,"data":{"notes":"no"}}', 'not a Memoria backup'],
    ['a newer backup', '{"version":3,"data":{}}', 'newer version'],
  ])('refuses %s and changes nothing', async (_, file, message) => {
    const storage = new MemoryStorage();
    const adapter = open(storage);
    await adapter.load();
    const saved = storage.getItem(STORAGE_KEY);
    const result = await adapter.restore(file);
    expect(result.ok ? '' : result.error.message).toContain(message);
    expect(storage.getItem(STORAGE_KEY)).toBe(saved);
    expect(storage.length).toBe(1);
  });

  it('changes nothing when a copy of the current data cannot be kept', async () => {
    const storage = new MemoryStorage();
    const adapter = open(storage);
    await adapter.dispatch(mine);
    const file = await adapter.backup();
    storage.quota = true;
    expect(await adapter.restore(file)).toMatchObject({ ok: false, error: { code: 'unavailable' } });
  });
});

describe('removing and editing workouts', () => {
  it('takes back everything a workout added', () => {
    const before = bare();
    const logged = apply(before, lift(16));
    expect(fuel(logged)?.intensity).toBe('heavy');
    const after = apply(logged, { type: 'workout.remove', sessionId: last(logged).id });
    expect(after.body.sessions).toEqual([]);
    expect(weekSets(after, TODAY).quads).toBe(0);
    expect(after.body.fuelDays).toEqual([]);
    expect(after.mind).toEqual(before.mind);
    expect(after.events).toEqual([]);
    expect(habit(after, 'habit-train')).toBe(false);
  });

  it('keeps what another session of the day accounts for', () => {
    let data = apply(apply(bare(), lift(3)), lift(16));
    data = apply(data, { type: 'workout.remove', sessionId: last(data).id });
    expect(weekSets(data, TODAY).quads).toBe(3);
    expect(fuel(data)?.intensity).toBe('moderate');
    expect(habit(data, 'habit-train')).toBe(true);
  });

  it('never goes against a day level chosen by hand', () => {
    let data = apply(bare(), { type: 'fuel.setIntensity', intensity: 'moderate' });
    data = apply(data, lift(16));
    expect(fuel(data)).toMatchObject({ intensity: 'heavy', hand: 'moderate' });
    data = apply(data, { type: 'workout.remove', sessionId: last(data).id });
    expect(fuel(data)).toMatchObject({ intensity: 'moderate', targetKcal: 1750 });

    data = apply(data, lift(16));
    data = apply(data, { type: 'fuel.setIntensity', intensity: 'rest' });
    data = apply(data, { type: 'workout.remove', sessionId: last(data).id });
    expect(fuel(data)?.intensity).toBe('rest');
  });

  it('moves a workout to another week when its date is corrected', () => {
    const logged = apply(bare(), lift(16));
    const { id, completedAt } = last(logged);
    const data = apply(logged, { type: 'workout.edit', sessionId: id, title: 'Squats, last week', sets: squats(4), durationMin: 20, date: '2026-03-04' });
    expect(last(data)).toMatchObject({ id, completedAt, date: '2026-03-04', intensity: 'moderate' });
    expect([weekSets(data, TODAY).quads, weekSets(data, '2026-03-04').quads]).toEqual([0, 4]);
    expect([fuel(data), fuel(data, '2026-03-04')?.intensity]).toEqual([undefined, 'moderate']);
    expect([habit(data, 'habit-train'), habit(data, 'habit-train', '2026-03-04')]).toEqual([false, true]);
    expect(data.mind.nodes.filter((n) => n.refId === id).map((n) => n.label)).toEqual(['Squats, last week']);
    expect(data.events.map((e) => e.day)).toEqual(['2026-03-04']);
  });

  it('leaves a tick taken off by hand alone when the day stays the same', () => {
    let data = apply(bare(), lift(3));
    data = apply(data, { type: 'habit.toggle', habitId: 'habit-train' });
    data = apply(data, { type: 'workout.edit', sessionId: last(data).id, title: 'Renamed', sets: squats(3), durationMin: 30 });
    expect(habit(data, 'habit-train')).toBe(false);
    expect(last(data).title).toBe('Renamed');
  });

  it.each([
    ['a missing workout', { sessionId: 'nope' }],
    ['a blank title', { title: ' ' }],
    ['a set without reps', { sets: [{ exerciseId: 'squat', reps: 0, loadKg: 1 }] }],
    ['a day still to come', { date: '2026-03-12' }],
  ])('refuses %s', (_, wrong) => {
    const data = apply(bare(), lift(3));
    expect(run(data, { type: 'workout.edit', sessionId: last(data).id, title: 'Squats', sets: squats(3), durationMin: 30, ...wrong }).ok).toBe(false);
  });
});

describe('editing meals', () => {
  const big = { type: 'meal.log', name: 'Big plate', kcal: 1600, proteinG: 60 } as const;

  it('moves the habit tick only when the edit changes whether the target was met', () => {
    let data = apply(bare(), big);
    const id = data.body.meals[0]!.id;
    expect(habit(data, 'habit-fuel')).toBe(true);
    data = apply(data, { type: 'meal.edit', mealId: id, name: 'Small plate', kcal: 400, proteinG: 20 });
    expect(habit(data, 'habit-fuel')).toBe(false);
    data = apply(data, { type: 'meal.edit', mealId: id, name: 'Big plate', kcal: 1600, proteinG: 60, date: '2026-03-10' });
    expect([habit(data, 'habit-fuel'), habit(data, 'habit-fuel', '2026-03-10')]).toEqual([false, true]);
    expect(data.events.map((e) => [e.title, e.day])).toEqual([['Big plate', '2026-03-10']]);
  });

  it('refuses numbers that cannot be right', () => {
    const data = apply(bare(), big);
    expect(run(data, { type: 'meal.edit', mealId: data.body.meals[0]!.id, name: 'x', kcal: -1, proteinG: 0 }).ok).toBe(false);
  });
});

describe('the exercise list', () => {
  const goblet = { name: 'Goblet squat', primary: ['quads' as const], secondary: ['core' as const, 'quads' as const] };

  it('takes new exercises and renames them', () => {
    let data = apply(seed(), { type: 'exercise.save', exercise: goblet });
    const added = data.body.exercises.at(-1)!;
    expect(added).toMatchObject({ name: 'Goblet squat', secondary: ['core'] });
    data = apply(data, { type: 'exercise.save', exercise: { ...added, name: 'Kettlebell squat' } });
    expect(data.body.exercises.at(-1)?.name).toBe('Kettlebell squat');
    expect(run(data, { type: 'exercise.save', exercise: { ...goblet, name: 'back squat' } }).ok).toBe(false);
    expect(run(data, { type: 'exercise.save', exercise: { ...goblet, name: 'Nothing', primary: [] } }).ok).toBe(false);
    expect(apply(data, { type: 'exercise.remove', exerciseId: added.id }).body.exercises).toEqual(seed().body.exercises);
  });

  it('keeps an exercise that a workout uses', () => {
    expect(run(seed(), { type: 'exercise.remove', exerciseId: 'squat' }).ok).toBe(false);
  });
});
