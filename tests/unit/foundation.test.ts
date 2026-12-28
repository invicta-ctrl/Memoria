import { describe, expect, it } from 'vitest';
import { DeviceAdapter, isAppData, LEGACY_KEY, SCHEMA_VERSION } from '../../src/core/data-adapter';
import { weekSets } from '../../src/core/rules';
import type { AppData, SetLog } from '../../src/core/types';
import { apply, MemoryStorage, MemoryStore, NOW, run, seed, TODAY } from './helpers';

const open = (store: MemoryStore, old?: string) => {
  const small = new MemoryStorage();
  if (old !== undefined) small.setItem(LEGACY_KEY, old);
  return new DeviceAdapter({ store, seed, small, now: () => NOW });
};
const squats = (count: number): SetLog[] => Array.from({ length: count }, () => ({ exerciseId: 'squat', reps: 5, loadKg: 60 }));
const lift = (sets: number, date = TODAY) => ({ type: 'workout.complete', sessionType: 'lift', title: 'Squats', sets: squats(sets), durationMin: 30, date }) as const;
const habit = (data: AppData, id: string, day = TODAY) => data.rhythm.habits.find((h) => h.id === id)!.history.includes(day);
const fuel = (data: AppData, day = TODAY) => data.body.fuelDays.find((f) => f.date === day);
const last = (data: AppData) => data.body.sessions.at(-1)!;
const bare = (): AppData => {
  const data = seed();
  return { ...data, events: [], body: { ...data.body, sessions: [], fuelDays: [], weekly: [], meals: [] }, rhythm: { ...data.rhythm, habits: data.rhythm.habits.map((h) => ({ ...h, history: [] })) } };
};

/**
 * The sample as version 1 saved it: none of what version 2 added. Without the devices and storage that only the sample
 * had, so that version 10 takes nothing out; sample-leaves.test.ts has that.
 */
function versionOne(change: (data: AppData) => void = () => {}): string {
  const data = seed();
  change(data);
  data.core = { ...data.core, devices: [], vault: [], telemetry: [] };
  return JSON.stringify({
    version: 1,
    data: {
      ...data,
      // The sample conversation came later, and could not have been told apart.
      notes: data.notes.filter((n) => n.id !== 'note-chat').map(({ blocks, ...n }) => ({
        ...n,
        own: blocks[0]!.text,
        ...(blocks.some((b) => b.kind === 'derived') ? { derived: blocks.find((b) => b.kind === 'derived')!.text } : {}),
        thoughts: blocks.filter((b) => b.kind === 'thought').map(({ id, at, text }) => ({ id, at, text })),
      })),
      body: {
        ...data.body,
        sessions: data.body.sessions.map(({ muscles: _, intensity: __, ...session }) => session),
        fuelDays: data.body.fuelDays.map(({ hand: _, ...day }) => day),
      },
    },
  });
}

describe('upgrading version 1 data', () => {
  it('keeps every entry and adds what was missing', async () => {
    const raw = versionOne();
    const { data, status } = await open(new MemoryStore(), raw).load();
    expect(status).toEqual({ state: 'ok' });
    const old = JSON.parse(raw).data as AppData;
    expect(data.body.sessions.map((s) => s.id)).toEqual(old.body.sessions.map((s) => s.id));
    expect(data.body.meals).toEqual(old.body.meals);
    // Every note there was is the person's, and a machine's version is marked as one.
    expect(data.notes).toEqual(seed().notes.filter((n) => n.id !== 'note-chat'));
    expect(data.body.sessions).toEqual(seed().body.sessions);
  });

  it('treats a day level that no workout explains as chosen by hand', async () => {
    const raw = versionOne((d) => {
      d.body.sessions = [];
      d.body.fuelDays = [{ date: TODAY, intensity: 'heavy', targetKcal: 2000 }];
    });
    expect(fuel((await open(new MemoryStore(), raw).load()).data)).toMatchObject({ intensity: 'heavy', hand: 'heavy' });
  });

  it('upgrades what is in the database in one step, with a copy of what it was', async () => {
    const store = new MemoryStore();
    await open(store).load();
    for (const [key, row] of store.rows) if (['core.devices', 'core.vault', 'core.telemetry'].includes(row.c)) store.rows.delete(key);
    const old = JSON.parse(versionOne()).data as AppData;
    for (const [list, rows] of [['body.sessions', old.body.sessions], ['notes', old.notes]] as const) {
      [...store.rows].filter(([, r]) => r.c === list).forEach(([key, r], i) => (rows[i] ? store.rows.set(key, { ...r, v: rows[i] }) : store.rows.delete(key)));
    }
    store.now = { version: 1, rev: 1 };
    const { data, status } = await open(store).load();
    expect(status).toEqual({ state: 'ok' });
    expect(data.body.sessions).toEqual(seed().body.sessions);
    expect(store.now).toMatchObject({ version: SCHEMA_VERSION });
    expect(store.asides).toMatchObject([{ reason: 'upgraded' }]);
    expect(JSON.parse(store.asides[0]!.text).version).toBe(1);
  });
});

describe('backup and restore', () => {
  const mine = { type: 'note.capture', text: 'only mine', source: 'text' } as const;

  it('brings everything back, keeping what it replaced', async () => {
    const store = new MemoryStore();
    const adapter = open(store);
    await adapter.dispatch(mine);
    const file = await adapter.backup();
    await adapter.reset();
    const replaced = await adapter.backup();
    expect(await adapter.restore(file)).toEqual({ ok: true, events: [] });
    expect((await open(store).load()).data.notes[0]?.blocks[0]?.text).toBe('only mine');
    expect(store.asides).toMatchObject([{ reason: 'replaced', text: replaced }]);
  });

  it('reads a version 1 backup', async () => {
    const adapter = open(new MemoryStore());
    expect(await adapter.restore(versionOne())).toMatchObject({ ok: true });
    expect(isAppData((await adapter.load()).data)).toBe(true);
  });

  it.each([
    ['unreadable text', '{nope', 'not a Memoria backup'],
    ['another file', '{"hello":1}', 'not a Memoria backup'],
    ['a damaged backup', '{"version":2,"data":{"notes":"no"}}', 'not a Memoria backup'],
    ['a newer backup', `{"version":${SCHEMA_VERSION + 1},"data":{}}`, 'newer version'],
  ])('refuses %s and changes nothing', async (_, file, message) => {
    const store = new MemoryStore();
    const adapter = open(store);
    await adapter.load();
    const { rev } = store.now!;
    const result = await adapter.restore(file);
    expect(result.ok ? '' : result.error.message).toContain(message);
    expect(store.now!.rev).toBe(rev);
    expect(store.asides).toEqual([]);
  });

  it('changes nothing when a copy of the current data cannot be kept', async () => {
    const store = new MemoryStore();
    const adapter = open(store);
    await adapter.dispatch(mine);
    const file = await adapter.backup();
    await adapter.dispatch({ ...mine, text: 'later' });
    store.quota = true;
    expect(await adapter.restore(file)).toMatchObject({ ok: false, error: { code: 'unavailable' } });
    expect((await adapter.load()).data.notes[0]?.blocks[0]?.text).toBe('later');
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
