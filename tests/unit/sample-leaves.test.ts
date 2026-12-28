// The sample that earlier versions started with leaves a used device by itself (version 10), and only the sample.
import { describe, expect, it } from 'vitest';
import { blankData } from '../../src/core/blank';
import { applyCommand, type Command } from '../../src/core/commands';
import { DeviceAdapter, isAppData, LEGACY_KEY } from '../../src/core/data-adapter';
import { addDays, dayKey } from '../../src/core/dates';
import { migrate } from '../../src/core/migrate';
import type { AppData } from '../../src/core/types';
import { MemoryStorage, MemoryStore, NOW, seed, TODAY } from './helpers';

const LATER = new Date(NOW.getTime() + 3 * 86_400_000);
const DAY3 = dayKey(LATER);
const upgrade = (data: AppData) => migrate(9, structuredClone(data))!;

let n = 0;
/** Runs a command with an id as the app gives them. */
function run(data: AppData, command: Command, now = LATER) {
  const result = applyCommand(data, command, { now, newId: (prefix) => `${prefix}-${now.getTime().toString(36)}-${(n += 1)}abcd` });
  if (!result.ok) throw new Error(`${command.type}: ${result.error.message}`);
  return { data: result.data, id: result.id! };
}

describe('an untouched sample', () => {
  const data = upgrade(seed());

  it('becomes a blank start, with the settings and your own card kept', () => {
    const blank = blankData(NOW);
    expect(isAppData(data)).toBe(true);
    const { mind, people, settings, body, ...rest } = data;
    const { mind: _, people: blankPeople, settings: blankSettings, body: blankBody, ...blankRest } = blank;
    expect(rest).toEqual(blankRest);
    expect(body).toEqual(blankBody);
    expect(people).toEqual(blankPeople.map((p) => ({ ...p, facts: [] })));
    expect(settings).toEqual({ ...blankSettings, proteinTargetG: 140 });
    expect(mind.nodes.map((node) => node.id).sort()).toEqual([...blank.mind.nodes.map((node) => node.id), 'person:me'].sort());
  });

  it('is left alone the second time', () => {
    expect(upgrade(data)).toEqual(data);
  });

  it('is not touched when it never held a sample', () => {
    let own = blankData(NOW);
    own = run(own, { type: 'sleep.log', hours: 7, quality: 'ok', date: '2026-01-01' }, NOW).data;
    own = run(own, { type: 'note.capture', text: 'mine', source: 'text' }, NOW).data;
    expect(upgrade(own)).toEqual(own);
  });
});

/** The sample, used for a while. */
function used() {
  let data = seed();
  const ids: Record<string, string> = {};
  const add = (name: string, command: Command, now?: Date) => {
    const next = run(data, command, now);
    data = next.data;
    ids[name] = next.id;
  };
  add('note', { type: 'note.capture', text: 'My own note about [[STEELDES]]', source: 'text' });
  add('thought', { type: 'note.addThought', noteId: 'note-3', text: 'My own thought' });
  add('task', { type: 'task.add', projectId: 'kawing', title: 'My own task' });
  add('finished', { type: 'task.complete', taskId: 'task-mste' });
  add('person', { type: 'person.save', person: { type: 'person', tags: ['person'], name: 'Robin Example', ring: 'friend', groups: [], private: true, facts: [] } });
  add('water', { type: 'habit.add', habitId: 'habit-water', by: 1 });
  add('planned', { type: 'habit.toggle', habitId: 'habit-plan' });
  add('habit', { type: 'habit.save', habit: { label: 'Stretch' } });
  add('meal', { type: 'meal.log', name: 'Lunch', kcal: 500, proteinG: 30 });
  add('food', { type: 'food.save', food: { name: 'My own soup', kcal: 200, proteinG: 10 } });
  add('session', { type: 'workout.complete', sessionType: 'lift', title: 'My lift', sets: [{ exerciseId: 'squat', reps: 5, loadKg: 60 }], durationMin: 30, splitId: 'upper-a' });
  add('priority', { type: 'priority.set', title: 'My one thing' });
  // Logged on the very first day, over the sample's own entry for it.
  add('sleep', { type: 'sleep.log', hours: 5, quality: 'foggy', date: TODAY }, NOW);
  return { data, ids };
}

describe('a sample with the person’s own things in it', () => {
  const { data: before, ids } = used();
  const data = upgrade(before);

  it('keeps those and what they use, and nothing else', () => {
    expect(isAppData(data)).toBe(true);
    expect(data.notes.map((x) => x.id).sort()).toEqual(['note-3', ids.note].sort());
    expect(data.notes.find((x) => x.id === 'note-3')).toEqual(before.notes.find((x) => x.id === 'note-3'));
    expect(data.focus.tasks.map((t) => t.id).sort()).toEqual(['task-mste', ids.task].sort());
    expect(data.focus.projects.map((p) => p.id).sort()).toEqual(['cele-mste', 'kawing', 'steeldes']);
    expect(data.people.map((p) => p.id).sort()).toEqual(['me', ids.person].sort());
    expect(data.rhythm.habits.map((h) => h.label).sort()).toEqual(['Capture one note', 'Drink water', 'One deep work block', 'Plan tomorrow', 'Stretch', 'Train']);
    // No made-up day before the first one, in any habit.
    expect(data.rhythm.habits.flatMap((h) => h.history).filter((day) => day < TODAY)).toEqual([]);
    expect(data.rhythm.logs.map((l) => [l.habitId, l.date, l.amount])).toEqual([['habit-water', DAY3, 1]]);
    expect(data.rhythm.resets).toEqual([]);
    expect(data.body.meals.map((m) => m.name)).toEqual(['Lunch']);
    expect(data.body.usuals.map((u) => u.name)).toEqual(['My own soup']);
    expect(data.body.sessions.map((s) => s.title)).toEqual(['My lift']);
    expect(data.body.split.some((s) => s.id === 'upper-a')).toBe(true);
    expect(data.body.split.every((s) => s.workoutId === 'workout-upper-a')).toBe(true);
    expect(data.body.workouts.map((w) => w.id)).toEqual(['workout-upper-a']);
    expect(data.body.weekly).toHaveLength(1);
    expect(data.body.weekly[0]!.sets.quads).toBe(1);
    expect(data.body.monthly).toEqual([]);
    expect(data.sleep).toEqual([{ date: TODAY, hours: 5, quality: 'foggy' }]);
    expect(data.priority).toMatchObject({ title: 'My one thing' });
    expect(data.focus.thesisMatrix).toEqual([]);
    expect([data.focus.pointers, data.core.devices, data.core.vault, data.core.telemetry, data.core.audit]).toEqual([[], [], [], [], []]);
    expect(data.events.every((e) => !e.id.startsWith('evt-seed'))).toBe(true);
    const nodes = new Set(data.mind.nodes.map((x) => x.id));
    expect(data.mind.edges.every((e) => nodes.has(e.source) && nodes.has(e.target))).toBe(true);
    expect(JSON.stringify(data.mind)).not.toContain('Mara Sample');
  });

  it('is left alone the second time', () => {
    expect(upgrade(data)).toEqual(data);
  });

  it('keeps a copy of everything, from the database and from before it', async () => {
    const store = new MemoryStore();
    const open = (small = new MemoryStorage()) => new DeviceAdapter({ store, seed: () => structuredClone(before), small, now: () => LATER });
    await open().load();
    store.now = { version: 9, rev: store.now!.rev };
    const opened = await open().load();
    expect(opened.data.notes).toHaveLength(2);
    expect(store.asides).toMatchObject([{ reason: 'upgraded' }]);
    expect(JSON.parse(store.asides[0]!.text).data.notes).toHaveLength(before.notes.length);

    const small = new MemoryStorage();
    const raw = JSON.stringify({ version: 9, data: before });
    small.setItem(LEGACY_KEY, raw);
    const moved = await new DeviceAdapter({ store: new MemoryStore(), seed: blankData, small, now: () => LATER }).load();
    expect(moved.data.notes).toHaveLength(2);
    expect(small.getItem(LEGACY_KEY)).toBe(raw);
  });

  it('keeps a month’s shape saved since', () => {
    const month = addDays(TODAY, 0).slice(0, 7);
    const shaped = run(seed(), { type: 'body.saveSnapshot', snapshot: { month, heightCm: 180, weightKg: 75, morph: { bodyFat: 0.5, shoulders: 0.5, waist: 0.5, muscle: 0.5 } } }).data;
    expect(upgrade(shaped).body.monthly.map((m) => m.month)).toEqual([month]);
  });
});
