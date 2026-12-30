// Devices are real DeviceAdapters over MemoryStore, the server a real Shared over node:sqlite, and what passes
// between them is copied through JSON both ways, as a network would.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Command } from '../../src/core/commands';
import { DeviceAdapter, isAppData, LISTS, SCHEMA_VERSION } from '../../src/core/data-adapter';
import type { DeviceStore } from '../../src/core/device-store';
import { withMap } from '../../src/core/mind-map';
import { lead } from '../../src/core/notes';
import { assemble, identity } from '../../src/core/rows';
import { kawingActiveCount } from '../../src/core/rules';
import { readBackup } from '../../src/core/backup';
import { blankData } from '../../src/core/blank';
import { createSeed } from '../fixtures/sample';
import { describe as describeCopy } from '../../src/core/replaced';
import { isLocal, knowledgeOf, travel, type SyncAnswer, type SyncRequest, type WireRow } from '../../src/core/shared';
import { advance, dataOf, holdBack, join, outgoing, rebase, round, type Exchange } from '../../src/core/sync';
import type { AppData, Note, Person } from '../../src/core/types';
import { readRequest, Shared } from '../../worker/sync';
import { MemoryStore, NOW, sqlite } from './helpers';

const DAY = 86_400_000;
const MINUTE = 60_000;
const plain = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

/* The server */

function server() {
  const hub = {
    shared: new Shared(sqlite(), 'epoch-one'),
    /** The server's clock, which is also the time it really is. */
    now: NOW.getTime(),
    requests: [] as SyncRequest[],
    /** No request arrives. */
    down: false,
    /** True loses the answer to a request the server has already served. */
    lose: null as ((request: SyncRequest, answer: SyncAnswer) => boolean) | null,
    exchange: (async (request) => {
      if (hub.down) throw new Error('offline');
      const read = readRequest(plain(request));
      // The server refuses what must stay on a device, so a device must never send it.
      if (!read) throw new Error(`refused: ${JSON.stringify(request).slice(0, 300)}`);
      hub.requests.push(read);
      const answer = plain(hub.shared.exchange(read, hub.now));
      if (hub.lose?.(read, answer)) throw new Error('lost');
      return answer;
    }) as Exchange,
    empty() {
      hub.shared = new Shared(sqlite(), 'epoch-two');
    },
    rows() {
      const rows: WireRow[] = [];
      for (let since = 0, more = true; more;) {
        const answer = hub.shared.exchange({ device: 'looking-on', epoch: null, since, version: 99 }, hub.now);
        if (answer.state !== 'ok') throw new Error(answer.state);
        rows.push(...answer.rows);
        ({ cursor: since, more } = answer);
      }
      return rows;
    },
    layout: () => advance(assemble([], LISTS).layout, hub.rows()),
    data: () => dataOf(hub.layout()),
    head: () => hub.rows().length && (hub.shared.exchange({ device: 'looking-on', epoch: 'none-such', since: 0, version: 99 }, hub.now) as { head: number }).head,
  };
  return hub;
}
type Hub = ReturnType<typeof server>;

/** Takes the answer of the next push the server takes. */
const loseNextTaken = (hub: Hub) => {
  hub.lose = (_, answer) => {
    if (answer.state !== 'ok' || !answer.applied) return false;
    hub.lose = null;
    return true;
  };
};

/** The sample with many more notes. */
const lots = (count: number) => () => {
  const data = createSeed(NOW);
  const notes: Note[] = Array.from({ length: count }, (_, i) => ({ id: `note-many-${i}`, createdAt: new Date(NOW.getTime() - (i + 1) * 1000).toISOString(), date: '2026-03-11', source: 'text', blocks: [{ id: `note-many-${i}-1`, kind: 'original', by: 'me', text: `many ${i}`, at: NOW.toISOString() }], tags: [], links: [], handles: [] }));
  return withMap({ ...data, notes: [...data.notes, ...notes] });
};

/* A device */

interface Options {
  /** The day its sample was made. */
  seedAt?: Date;
  /** How far its clock is from the server's. */
  skew?: number;
  seed?: () => AppData;
}

function device(hub: Hub, { seedAt = NOW, skew = 0, seed = () => createSeed(seedAt) }: Options = {}) {
  const store = new MemoryStore();
  const make = (over: DeviceStore = store) => new DeviceAdapter({ store: over, seed, small: null, now: () => new Date(hub.now + skew) });
  const self = {
    store,
    adapter: make(),
    make,
    /** The app closed and opened again. */
    reopen: () => void (self.adapter = make()),
    async run(command: Command) {
      hub.now += 1000;
      const result = await self.adapter.dispatch(command);
      if (!result.ok) throw new Error(`${command.type}: ${result.error.message}`);
      return result.id!;
    },
    data: async () => (await self.adapter.load()).data,
    sync: (exchange: Exchange = hub.exchange) => round(self.adapter.sync, exchange),
    held: async () => (await self.adapter.sync.peek())!,
  };
  return self;
}
type Device = ReturnType<typeof device>;

/** Everyone syncs until they are level, then holds the same shared rows as the server. Gives the shared data. */
async function level(hub: Hub, ...devices: Device[]): Promise<AppData> {
  // The third time brings the first device what the last one could send only in the second.
  for (let i = 0; i < 3; i += 1) for (const d of devices) expect(await d.sync()).toMatchObject({ ok: true });
  const layout = hub.layout();
  for (const d of devices) {
    const held = await d.held();
    // With the folding of topics into people undone, which is what outgoing() does. What is paused differs by design.
    expect(holdBack(outgoing(layout, held.layout), layout, held.record!.paused).send).toEqual([]);
    expect(held.record!.outbox).toEqual([]);
    expect(isAppData(held.data)).toBe(true);
    // What is saved is what is shown.
    expect(plain((await d.make().load()).data)).toEqual(plain(held.data));
  }
  const shared = dataOf(layout);
  once(shared);
  return shared;
}

/** No list holds one record twice. */
function once(data: AppData) {
  const { list } = { list: (path: string) => path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], data) as object[] };
  for (const path of LISTS) {
    const ids = list(path).map(identity);
    expect({ path, twice: ids.filter((id, i) => ids.indexOf(id) !== i) }).toEqual({ path, twice: [] });
  }
}

const note = (text: string): Command => ({ type: 'note.capture', text, source: 'text' });
/** The topics that are not the sample's own. */
const newTopics = (data: AppData) => data.topics.map((t) => t.name).filter((n) => !createSeed(NOW).topics.some((t) => t.name === n)).sort();
const retitle = (taskId: string, title: string): Command => ({ type: 'task.update', taskId, patch: { title } });
const addTask = (title: string, projectId = 'steeldes'): Command => ({ type: 'task.add', projectId, title });
const words = (data: AppData) => data.notes.flatMap((n) => n.blocks.map((b) => b.text));
const counted = (data: AppData, text: string) => words(data).filter((w) => w === text).length;
const task = (data: AppData, id: string) => data.focus.tasks.find((t) => t.id === id);
const titled = (data: AppData, title: string) => data.focus.tasks.filter((t) => t.title === title);
const aside = (d: Device, reason: string) => d.store.asides.filter((a) => a.reason === reason).map((a) => a.text).join('\n');

/** Runs `during` while the first request that matches is on its way. */
const meanwhile = (hub: Hub, matches: (request: SyncRequest) => boolean, during: () => Promise<unknown>): Exchange => {
  let done = false;
  return async (request) => {
    const answer = await hub.exchange(request);
    if (!done && matches(request)) {
      done = true;
      await during();
    }
    return answer;
  };
};

/** Two devices that have joined one shared copy. */
async function pair(options: Options = {}) {
  const hub = server();
  const [one, two] = [device(hub), device(hub, options)];
  expect(await one.sync()).toEqual({ ok: true, waiting: 0, lost: 0 });
  expect(await two.sync()).toEqual({ ok: true, waiting: 0, lost: 0 });
  return { hub, one, two };
}

describe('joining', () => {
  it('makes an empty PC that turns on sync ready for the phone', async () => {
    const hub = server();
    const pc = device(hub, { seed: () => blankData(NOW) });
    expect(hub.shared.pcReady).toBe(false);
    await pc.sync((request) => hub.exchange({ ...request, kind: 'pc' }));
    expect(hub.shared.pcReady).toBe(true);
  });

  it('joins two blank devices into one blank copy', async () => {
    const hub = server();
    const [one, two] = [device(hub, { seed: () => blankData(NOW) }), device(hub, { seed: () => blankData(new Date(NOW.getTime() - 3 * DAY)) })];
    await one.sync();
    const head = hub.head();
    await two.sync();
    // Nothing is added, so nothing is written.
    expect(hub.head()).toBe(head);
    const shared = await level(hub, one, two);
    expect([shared.notes, shared.focus.tasks, shared.focus.projects, shared.rhythm.habits, shared.body.sessions, shared.sleep, shared.events, shared.people]).toEqual([[], [], [], [], [], [], [], []]);
    expect(shared.body.exercises).toEqual(blankData(NOW).body.exercises);
    expect((await two.data()).people.map((p) => p.id)).toEqual(['me']);
  });

  it('brings together what two devices made before joining, started on different days', async () => {
    const hub = server();
    const [one, two] = [device(hub, { seed: () => blankData(NOW) }), device(hub, { seed: () => blankData(new Date(NOW.getTime() - 3 * DAY)) })];
    for (const [d, name] of [[one, 'one'], [two, 'two']] as const) {
      await d.run(note(`written on ${name}`));
      const projectId = await d.run({ type: 'project.add', name: `project of ${name}` });
      await d.run(addTask(`task from ${name}`, projectId));
      await d.run({ type: 'habit.save', habit: { label: `habit of ${name}` } });
      await d.run({ type: 'workout.complete', sessionType: 'lift', title: `Lift on ${name}`, sets: [{ exerciseId: name === 'one' ? 'squat' : 'bench', reps: 5, loadKg: 60 }], durationMin: 30 });
    }
    await one.run({ type: 'sleep.log', hours: 5, quality: 'foggy' });
    await two.run({ type: 'sleep.log', hours: 9, quality: 'sharp', date: '2026-03-01' });
    await one.run({ type: 'settings.update', patch: { restSeconds: 120 } });
    await two.run({ type: 'settings.update', patch: { proteinTargetG: 150 } });
    const [ones, twos] = [await one.data(), await two.data()];
    await one.sync();
    await two.sync();
    const shared = await level(hub, one, two);

    for (const text of ['written on one', 'written on two']) expect(counted(shared, text)).toBe(1);
    for (const title of ['task from one', 'task from two']) expect(titled(shared, title)).toHaveLength(1);
    expect([shared.notes.length, shared.focus.projects.length, shared.focus.tasks.length, shared.rhythm.habits.length, shared.body.sessions.length, shared.sleep.length]).toEqual([2, 2, 2, 2, 2, 2]);
    expect(shared.events).toHaveLength(ones.events.length + twos.events.length);
    expect(shared.settings).toMatchObject({ restSeconds: 120, proteinTargetG: 150 });
    const week = (data: AppData) => data.body.weekly.find((w) => w.weekStart === '2026-03-09')!.sets;
    expect(week(shared).chest).toBe(week(twos).chest);
    expect(week(shared).quads).toBe(week(ones).quads);
  });

  it('changes nothing when done again with its own result', async () => {
    const hub = server();
    const [one, two] = [device(hub), device(hub)];
    await one.run(note('mine'));
    await one.run({ type: 'workout.complete', sessionType: 'lift', title: 'Lift', sets: [{ exerciseId: 'squat', reps: 5, loadKg: 60 }], durationMin: 30 });
    await two.run(addTask('theirs'));
    await one.sync();
    await two.sync();
    const mine = await two.data();
    const shared = hub.data();
    const again = join({ shared, mine });
    expect(plain(join({ shared, mine: again }))).toEqual(plain(again));
    expect(plain(join({ shared, mine: again }).body.weekly)).toEqual(plain(mine.body.weekly));
    // A device that lost track of the shared copy joins again, and sends nothing.
    const head = hub.head();
    two.store.now = { ...two.store.now!, rev: two.store.now!.rev + 1 };
    two.reopen();
    await two.sync();
    expect(hub.head()).toBe(head);
    await level(hub, one, two);
  });
});

describe('changes made apart', () => {
  it('keep what is at home from one device and its price from another, and the later word on one field', async () => {
    const { hub, one, two } = await pair();
    await one.run({ type: 'kitchen.set', items: [{ id: 'egg', have: '2026-03-11' }, { id: 'rice', buy: true }] });
    await two.run({ type: 'kitchen.set', items: [{ id: 'egg', pricePerKg: 180, pricedOn: '2026-03-10' }] });
    const own = await two.run({ type: 'food.save', food: { name: 'Halo-halo', kcal: 300, proteinG: 5 } });
    let shared = await level(hub, one, two);
    expect(shared.body.kitchen.find((k) => k.id === 'egg')).toEqual({ id: 'egg', have: '2026-03-11', pricePerKg: 180, pricedOn: '2026-03-10' });
    expect(shared.body.usuals.filter((u) => u.id === own)).toHaveLength(1);
    await one.run({ type: 'kitchen.set', items: [{ id: 'egg', pricePerKg: 170, pricedOn: '2026-03-11' }, { id: 'rice', buy: null }] });
    hub.now += MINUTE;
    await two.run({ type: 'kitchen.set', items: [{ id: 'egg', pricePerKg: 200, pricedOn: '2026-03-11' }] });
    shared = await level(hub, one, two);
    expect(shared.body.kitchen).toEqual([{ id: 'egg', have: '2026-03-11', pricePerKg: 200, pricedOn: '2026-03-11' }, { id: 'rice' }]);
    await two.run({ type: 'food.remove', foodId: own });
    expect((await level(hub, one, two)).body.usuals.some((u) => u.id === own)).toBe(false);
  });

  it('take in the kitchen of a device that joins later', async () => {
    const hub = server();
    const [one, two] = [device(hub), device(hub)];
    await one.sync();
    await two.run({ type: 'kitchen.set', items: [{ id: 'garlic', have: '2026-03-11' }] });
    expect((await level(hub, one, two)).body.kitchen).toEqual([{ id: 'garlic', have: '2026-03-11' }]);
  });

  it('keeps edits of different records and of different fields', async () => {
    const { hub, one, two } = await pair();
    await one.run(retitle('task-mste', 'renamed on one'));
    await two.run({ type: 'task.update', taskId: 'task-mste', patch: { due: '2026-04-01' } });
    await one.run(note('one'));
    await two.run(note('two'));
    await one.run({ type: 'settings.update', patch: { restSeconds: 100 } });
    await two.run({ type: 'settings.update', patch: { heatIndexC: 40 } });
    const shared = await level(hub, one, two);
    expect(task(shared, 'task-mste')).toMatchObject({ title: 'renamed on one', due: '2026-04-01' });
    expect(shared.settings).toMatchObject({ restSeconds: 100, heatIndexC: 40 });
    expect([counted(shared, 'one'), counted(shared, 'two')]).toEqual([1, 1]);
    expect(aside(one, 'conflict') + aside(two, 'conflict')).toBe('');
  });

  it.each([
    ['the earlier one syncs first', 0],
    ['the later one syncs first', 1],
  ])('lets the later change of one field win when %s', async (_, first) => {
    const { hub, one, two } = await pair();
    await one.run(retitle('task-mste', 'the earlier'));
    hub.now += MINUTE;
    await two.run(retitle('task-mste', 'the later'));
    hub.now += 10 * MINUTE;
    const order = first ? [two, one] : [one, two];
    const results = [await order[0]!.sync(), await order[1]!.sync()];
    expect(results).toMatchObject([{ ok: true, lost: 0 }, { ok: true, lost: 1 }]);
    const shared = await level(hub, one, two);
    expect(task(shared, 'task-mste')!.title).toBe('the later');
    // The one that lost is copied aside on the device that found out.
    expect(aside(one, 'conflict') + aside(two, 'conflict')).toContain('the earlier');
  });

  it('keeps the rest of a change whose one field lost', async () => {
    const { hub, one, two } = await pair();
    await one.run({ type: 'task.update', taskId: 'task-mste', patch: { title: 'the earlier', due: '2026-05-05' } });
    hub.now += MINUTE;
    await two.run(retitle('task-mste', 'the later'));
    await two.sync();
    await one.sync();
    expect(task(await level(hub, one, two), 'task-mste')).toMatchObject({ title: 'the later', due: '2026-05-05' });
  });

  it.each([
    ['the deletion syncs first', 0],
    ['the edit syncs first', 1],
  ])('lets a deletion win over an edit when %s', async (_, first) => {
    const { hub, one, two } = await pair();
    await one.run({ type: 'task.remove', taskId: 'task-mste' });
    await two.run(retitle('task-mste', 'edited meanwhile'));
    for (const d of first ? [two, one] : [one, two]) await d.sync();
    expect(task(await level(hub, one, two), 'task-mste')).toBeUndefined();
    expect(aside(one, 'conflict') + aside(two, 'conflict')).toContain('edited meanwhile');
  });

  it('takes an undone capture from everyone, and never sends one undone before it was sent', async () => {
    const { hub, one, two } = await pair();
    const id = await one.run(note('a slip [[Somewhere New]]'));
    await one.sync();
    await two.sync();
    expect(counted(await two.data(), 'a slip [[Somewhere New]]')).toBe(1);
    await one.run({ type: 'note.undoCapture', noteId: id });
    let shared = await level(hub, one, two);
    expect(shared.notes.some((n) => n.id === id)).toBe(false);
    expect(shared.topics.some((t) => t.name === 'Somewhere New')).toBe(false);

    const unsent = await two.run(note('never leaves'));
    await two.run({ type: 'note.undoCapture', noteId: unsent });
    shared = await level(hub, one, two);
    expect(counted(shared, 'never leaves')).toBe(0);
  });

  it('keeps a thought on a note that was taken back, as a note of its own', async () => {
    const { hub, one, two } = await pair();
    const id = await one.run(note('to be taken back'));
    await one.sync();
    await two.sync();
    await one.run({ type: 'note.undoCapture', noteId: id });
    await two.run({ type: 'note.addThought', noteId: id, text: 'but this stays' });
    await one.sync();
    const shared = await level(hub, one, two);
    expect(counted(shared, 'to be taken back')).toBe(0);
    expect(shared.notes.filter((n) => lead(n).text === 'but this stays')).toHaveLength(1);
    expect(counted(shared, 'but this stays')).toBe(1);
  });

  it('keeps a note that another device added to, when the capture is undone', async () => {
    const { hub, one, two } = await pair();
    const id = await one.run(note('undone too late'));
    await one.sync();
    await two.sync();
    await two.run({ type: 'note.addThought', noteId: id, text: 'added first' });
    await two.sync();
    await one.run({ type: 'note.undoCapture', noteId: id });
    const shared = await level(hub, one, two);
    expect([counted(shared, 'undone too late'), counted(shared, 'added first')]).toEqual([1, 1]);
  });

  it('parks a fifth active Kawing task', async () => {
    const { hub, one, two } = await pair();
    await one.run(addTask('fourth from one', 'kawing'));
    await two.run(addTask('fourth from two', 'kawing'));
    await one.sync();
    const shared = await level(hub, one, two);
    expect(kawingActiveCount(shared)).toBe(4);
    expect([titled(shared, 'fourth from one')[0]!.status, titled(shared, 'fourth from two')[0]!.status]).toEqual(['active', 'parked']);
  });

  it('keeps a habit ticked that was ticked on both', async () => {
    const { hub, one, two } = await pair();
    for (const d of [one, two]) {
      await d.run({ type: 'habit.toggle', habitId: 'habit-plan' });
      await d.run({ type: 'habit.toggle', habitId: 'habit-water' });
    }
    const shared = await level(hub, one, two);
    for (const id of ['habit-plan', 'habit-water']) expect(shared.rhythm.habits.find((h) => h.id === id)!.history.filter((d) => d === '2026-03-11')).toHaveLength(1);
    expect(shared.rhythm.logs.find((l) => l.id === 'habit-water:2026-03-11')!.amount).toBe(3);
    expect(aside(one, 'conflict') + aside(two, 'conflict')).toBe('');
  });

  it('adds up amounts counted on both', async () => {
    const { hub, one, two } = await pair();
    await one.run({ type: 'habit.add', habitId: 'habit-study', by: 1 });
    await two.run({ type: 'habit.add', habitId: 'habit-study', by: 1 });
    await one.run({ type: 'task.progress', taskId: 'task-steel-1', by: 2 });
    await two.run({ type: 'task.progress', taskId: 'task-steel-1', by: 1 });
    const shared = await level(hub, one, two);
    expect(shared.rhythm.logs.find((l) => l.id === 'habit-study:2026-03-11')!.amount).toBe(6);
    expect(task(shared, 'task-steel-1')!.amount).toBe(6);
  });

  it('puts back an exercise removed here that a workout there uses', async () => {
    const { hub, one, two } = await pair();
    const exerciseId = await one.run({ type: 'exercise.save', exercise: { name: 'Ring row', primary: ['back'], secondary: [] } });
    await one.sync();
    await two.sync();
    await one.run({ type: 'exercise.remove', exerciseId });
    await two.run({ type: 'workout.complete', sessionType: 'lift', title: 'Rows', sets: [{ exerciseId, reps: 8, loadKg: 0 }], durationMin: 15 });
    await one.sync();
    const shared = await level(hub, one, two);
    expect(shared.body.exercises.filter((e) => e.id === exerciseId)).toHaveLength(1);
    expect(shared.body.sessions.filter((s) => s.title === 'Rows')).toHaveLength(1);
  });

  it('keeps both of two exercises added with one name, and what each logged', async () => {
    const { hub, one, two } = await pair();
    for (const d of [one, two]) {
      const exerciseId = await d.run({ type: 'exercise.save', exercise: { name: 'Dip', primary: ['triceps'], secondary: [] } });
      await d.run({ type: 'workout.complete', sessionType: 'lift', title: 'Dips', sets: [{ exerciseId, reps: 8, loadKg: 0 }], durationMin: 10 });
    }
    const shared = await level(hub, one, two);
    expect(shared.body.exercises.filter((e) => e.name === 'Dip')).toHaveLength(2);
    expect(shared.body.sessions.filter((s) => s.title === 'Dips')).toHaveLength(2);
  });

  it('leaves a priority alone that is set for a later day, and ticks only the one it was for', async () => {
    const { hub, one, two } = await pair();
    await one.run({ type: 'priority.toggle', done: true });
    hub.now += DAY;
    await two.run({ type: 'priority.set', title: 'tomorrow’s' });
    await two.sync();
    await one.sync();
    const shared = await level(hub, one, two);
    expect(shared.priority).toMatchObject({ title: 'tomorrow’s', done: false });
  });

  it('dates what a change did on the side by when it was made, not by when it was sent', async () => {
    const { hub, one, two } = await pair();
    // Finishing its task marks the priority done.
    await two.run({ type: 'task.complete', taskId: 'task-steel-1' });
    hub.now += MINUTE;
    await one.run({ type: 'priority.set', title: 'set afterwards' });
    hub.now += 10 * MINUTE;
    await two.sync();
    expect((await level(hub, one, two)).priority).toMatchObject({ title: 'set afterwards', done: false });
  });

  it('keeps what was done, by the rules for a change that runs again', async () => {
    const { hub, one, two } = await pair();
    const spoken: Command = { type: 'note.capture', text: '', source: 'voice', durationSec: 5 };
    const [first, second] = [await one.run(spoken), await one.run(spoken)];
    await one.sync();
    await two.sync();
    // Taken back here, while the other device writes down their words.
    await one.run({ type: 'note.undoCapture', noteId: second });
    await one.sync();
    await one.run({ type: 'note.addWords', noteId: first, text: 'by a machine', by: 'ai' });
    await one.sync();
    await two.run({ type: 'note.addWords', noteId: second, text: 'my own words for it', by: 'me' });
    await two.run({ type: 'note.addWords', noteId: first, text: 'a second machine', by: 'ai' });
    // A fifth open Kawing task by way of an edit keeps the rest of the edit.
    await one.run(addTask('fourth', 'kawing'));
    await two.run({ type: 'task.update', taskId: 'task-kawing-4', patch: { status: 'active', title: 'opened again' } });
    for (const d of [one, two]) await d.run({ type: 'habit.save', habit: { label: 'Stretch' } });
    await one.sync();
    const shared = await level(hub, one, two);
    expect([counted(shared, 'my own words for it'), counted(shared, 'by a machine'), counted(shared, 'a second machine')]).toEqual([1, 1, 0]);
    expect(shared.notes.some((n) => n.id === second)).toBe(false);
    expect(task(shared, 'task-kawing-4')).toMatchObject({ title: 'opened again', status: 'done' });
    expect(shared.rhythm.habits.filter((h) => h.label === 'Stretch')).toHaveLength(2);
    expect(aside(two, 'conflict')).toBe('');
  });

  it('takes back a capture that another device’s note has come before', async () => {
    const { hub, one, two } = await pair();
    const id = await one.run(note('sent, then taken back'));
    await one.sync();
    await two.run(note('theirs, sent later'));
    await two.sync();
    await one.run({ type: 'note.undoCapture', noteId: id });
    const shared = await level(hub, one, two);
    expect([counted(shared, 'sent, then taken back'), counted(shared, 'theirs, sent later')]).toEqual([0, 1]);
  });

  it('keeps both names of a topic renamed twice, and merges with the rest', async () => {
    const { hub, one, two } = await pair();
    await one.run(note('about [[Garden]]'));
    await one.sync();
    await two.sync();
    const topic = (await one.data()).topics.find((t) => t.name === 'Garden')!.id;
    await one.run({ type: 'topic.rename', topicId: topic, name: 'Yard' });
    hub.now += MINUTE;
    await two.run({ type: 'topic.rename', topicId: topic, name: 'Plot' });
    await two.sync();
    const found = (await level(hub, one, two)).topics.find((t) => t.id === topic)!;
    expect([found.name, [...found.also].sort()]).toEqual(['Plot', ['Garden', 'Yard']]);
  });
});

describe('when the way is cut', () => {
  it('does not double an entry whose answer was lost', async () => {
    const { hub, one, two } = await pair();
    await one.run(note('sent once'));
    await one.run({ type: 'habit.add', habitId: 'habit-study', by: 1 });
    loseNextTaken(hub);
    await expect(one.sync()).rejects.toThrow('lost');
    // It did arrive. More happens before the device finds out.
    await two.sync();
    await two.run(note('meanwhile'));
    await two.sync();
    await one.run({ type: 'habit.add', habitId: 'habit-study', by: 1 });
    const shared = await level(hub, one, two);
    expect([counted(shared, 'sent once'), counted(shared, 'meanwhile')]).toEqual([1, 1]);
    expect(shared.rhythm.logs.find((l) => l.id === 'habit-study:2026-03-11')!.amount).toBe(6);
  });

  it('does not double a push in parts, or a join, whose answer was lost', async () => {
    const hub = server();
    const [one, two] = [device(hub, { seed: lots(700) }), device(hub)];
    loseNextTaken(hub);
    await expect(one.sync()).rejects.toThrow('lost');
    expect(hub.requests.filter((r) => r.push?.part).length).toBeGreaterThan(2);
    expect(one.store.sync).toBeNull();
    const head = hub.head();
    await one.sync();
    expect(hub.head()).toBe(head);

    await two.run(note('brought by two'));
    loseNextTaken(hub);
    await expect(two.sync()).rejects.toThrow('lost');
    expect(two.store.sync).toBeNull();
    await two.sync();
    const shared = await level(hub, one, two);
    expect(counted(shared, 'brought by two')).toBe(1);
    expect(shared.notes).toHaveLength(createSeed(NOW).notes.length + 701);
  });

  it('does not double a later push in parts whose answer was lost', async () => {
    const { hub, one, two } = await pair();
    for (let i = 0; i < 350; i += 1) await one.run({ type: 'reset.complete', minutes: 1 });
    const before = (await one.data()).rhythm.resets.length;
    hub.requests.length = 0;
    loseNextTaken(hub);
    await expect(one.sync()).rejects.toThrow('lost');
    expect(hub.requests.filter((r) => r.push?.part).length).toBeGreaterThan(1);
    const head = hub.head();
    const shared = await level(hub, one, two);
    expect(hub.head()).toBe(head);
    expect(shared.rhythm.resets).toHaveLength(before);
  });

  it('does not take its own lost push for another device’s change, even with a slow clock', async () => {
    const { hub, one, two } = await pair({ skew: -5 * MINUTE });
    await two.run(addTask('made then renamed'));
    const id = titled(await two.data(), 'made then renamed')[0]!.id;
    await two.run(retitle('task-mste', 'once'));
    loseNextTaken(hub);
    await expect(two.sync()).rejects.toThrow('lost');
    await two.run(retitle(id, 'renamed'));
    await two.run(retitle('task-mste', 'twice'));
    const shared = await level(hub, one, two);
    expect([task(shared, id)!.title, task(shared, 'task-mste')!.title]).toEqual(['renamed', 'twice']);
    expect(aside(two, 'conflict')).toBe('');
  });

  it('keeps what waits while the app is closed', async () => {
    const { hub, one, two } = await pair();
    hub.down = true;
    await one.run(note('waiting'));
    await expect(one.sync()).rejects.toThrow('offline');
    one.reopen();
    expect((await one.held()).record!.outbox).toHaveLength(1);
    hub.down = false;
    expect(counted(await level(hub, one, two), 'waiting')).toBe(1);
  });

  it('settles two tabs that sync at once', async () => {
    const { hub, one, two } = await pair();
    const tab = one.make();
    await two.run(note('from the other device'));
    await two.sync();
    await one.run(note('from the first tab'));
    await tab.dispatch(note('from the second tab'));
    const results = await Promise.all([one.sync(), round(tab.sync, hub.exchange)]);
    expect(results).toMatchObject([{ ok: true }, { ok: true }]);
    const shared = await level(hub, one, two);
    for (const text of ['from the other device', 'from the first tab', 'from the second tab']) expect(counted(shared, text)).toBe(1);
  });

  it('joins two tabs at once', async () => {
    const hub = server();
    const one = device(hub);
    await one.run(note('before joining'));
    const tab = one.make();
    await Promise.all([one.sync(), round(tab.sync, hub.exchange)]);
    expect(counted(await level(hub, one), 'before joining')).toBe(1);
  });

  it('lets a tab that joined meanwhile have the last word', async () => {
    const hub = server();
    const [other, one] = [device(hub), device(hub)];
    await other.sync();
    const tab = one.make();
    await one.sync(meanwhile(hub, () => true, async () => {
      await tab.dispatch(note('in the second tab'));
      await round(tab.sync, hub.exchange);
      await tab.dispatch(note('after it joined'));
    }));
    for (const text of ['in the second tab', 'after it joined']) expect(counted(await one.data(), text)).toBe(1);
    const shared = await level(hub, one, other);
    for (const text of ['in the second tab', 'after it joined']) expect(counted(shared, text)).toBe(1);
  });

  it('sends a change made while a round was under way', async () => {
    const { hub, one, two } = await pair();
    await one.run(note('first'));
    expect(await one.sync(meanwhile(hub, (r) => !!r.push, () => one.run(note('during the push'))))).toMatchObject({ ok: true });
    await two.run(note('their first'));
    await two.sync();
    expect(await one.sync(meanwhile(hub, () => true, () => one.run(retitle('task-mste', 'during the pull'))))).toMatchObject({ ok: true });
    const shared = await level(hub, one, two);
    expect([counted(shared, 'during the push'), task(shared, 'task-mste')!.title]).toEqual([1, 'during the pull']);
  });

  it('keeps what was done while a first join was on its way', async () => {
    const hub = server();
    const [one, two] = [device(hub), device(hub)];
    await one.run(addTask('made before'));
    const made = titled(await one.data(), 'made before')[0]!.id;
    await one.sync(meanwhile(hub, (r) => !!r.push, async () => {
      await one.run(retitle(made, 'edited during the join'));
      await one.run(note('written during the join'));
    }));
    await two.run(addTask('two made this'));
    const other = titled(await two.data(), 'two made this')[0]!.id;
    await two.sync(meanwhile(hub, (r) => !!r.push, async () => {
      await two.run(retitle(other, 'two edited this'));
      await two.run({ type: 'task.remove', taskId: 'task-mste' });
    }));
    const shared = await level(hub, one, two);
    expect([task(shared, made)!.title, task(shared, other)!.title, task(shared, 'task-mste')]).toEqual(['edited during the join', 'two edited this', undefined]);
    expect(counted(shared, 'written during the join')).toBe(1);
  });

  it('keeps a person saved while the device was joining, for the first time and again', async () => {
    const hub = server();
    const one = device(hub);
    await one.run(note('there before'));
    await one.sync();
    const two = device(hub);
    const save = (name: string) => () => two.run({ type: 'person.save', person: { type: 'person', tags: [], name, groups: [], private: true, ring: 'friend', facts: [] } });
    await two.run(note('of its own'));
    await two.sync(meanwhile(hub, (r) => !!r.push, save('Saved while joining')));
    hub.empty();
    await two.sync(meanwhile(hub, (r) => !!r.push, save('Saved while joining again')));
    expect((await two.data()).people.map((p) => p.name)).toEqual(expect.arrayContaining(['Saved while joining', 'Saved while joining again']));
    expect(JSON.stringify(hub.requests)).not.toContain('Saved while joining');
  });

  it('keeps what was done between a join whose answer was lost and the next try', async () => {
    const hub = server();
    const one = device(hub);
    await one.run(addTask('made before'));
    const made = titled(await one.data(), 'made before')[0]!.id;
    loseNextTaken(hub);
    await expect(one.sync()).rejects.toThrow('lost');
    await one.run(retitle(made, 'edited after the cut'));
    expect(task(await level(hub, one), made)!.title).toBe('edited after the cut');
  });
});

describe('reset, restore and older releases', () => {
  it('leaves the server and the others as they were, and turns sync off here', async () => {
    const { hub, one, two } = await pair();
    await one.run(note('on the server'));
    await one.sync();
    const kept = await one.adapter.backup();
    await one.run(note('after the copy'));
    await one.sync();
    const head = hub.head();
    await one.adapter.reset();
    expect(one.store.sync).toBeNull();
    expect(hub.head()).toBe(head);
    await one.run(note('after the reset'));
    expect(hub.head()).toBe(head);
    expect(one.store.sync).toBeNull();
    await one.adapter.restore(kept);
    expect(one.store.sync).toBeNull();
    expect(hub.head()).toBe(head);
    expect(counted(await level(hub, two), 'after the copy')).toBe(1);
  });

  it('brings the restored notes to everyone when sync is turned on again', async () => {
    const { hub, one, two } = await pair();
    await one.adapter.reset();
    const kept = createSeed(NOW);
    await one.run(note('only in the copy'));
    const copy = await one.adapter.backup();
    await one.adapter.reset();
    await one.adapter.restore(copy);
    await one.sync();
    const shared = await level(hub, one, two);
    expect(counted(shared, 'only in the copy')).toBe(1);
    expect(shared.notes).toHaveLength(kept.notes.length + 1);
  });

  it('stops a round that a reset overtakes, sending nothing of what it put there', async () => {
    const { hub, one, two } = await pair();
    await two.run(note('theirs'));
    await two.sync();
    await one.run(note('mine'));
    let reset = false;
    const result = await one.sync(async (request) => {
      const answer = await hub.exchange(request);
      if (!reset) {
        reset = true;
        await one.adapter.reset();
      }
      return answer;
    });
    expect(result).toEqual({ ok: false, reason: 'later' });
    expect(one.store.sync).toBeNull();
    expect(counted(await one.data(), 'theirs')).toBe(0);
    expect(counted(await level(hub, two), 'mine')).toBe(0);
  });

  /** The release before this one: the same database, which it saves to without knowing of sync. */
  const older = (store: MemoryStore): DeviceStore => ({
    read: async () => ({ ...(await store.read()), sync: null }),
    meta: () => store.meta(),
    save: ({ sync: _, ...save }) => store.save(save),
    setAside: (a) => store.setAside(a),
    copies: () => store.copies(),
    dropCopy: (key) => store.dropCopy(key),
    watch: () => undefined,
    protect: () => store.protect(),
    space: () => store.space(),
  });

  it('joins again after an older release wrote in between, and loses nothing', async () => {
    const { hub, one, two } = await pair();
    await one.run(note('waiting when rolled back'));
    const before = one.make(older(one.store));
    await before.dispatch(note('written by the older release'));
    expect(one.store.sync).not.toBeNull();
    one.reopen();
    expect((await one.held()).record).toBeNull();
    const shared = await level(hub, one, two);
    for (const text of ['waiting when rolled back', 'written by the older release']) expect(counted(shared, text)).toBe(1);
  });
});

describe('versions, limits and a server that lost everything', () => {
  /** An app of another version: what it says it is, is all the server knows of it. */
  const versioned = (hub: Hub, version: number): Exchange => (request) => hub.exchange({ ...request, version });

  it('refuses an older version and keeps its changes until it is updated', async () => {
    const { hub, one, two } = await pair();
    await one.run(note('kept back'));
    const head = hub.head();
    expect(await one.sync(versioned(hub, SCHEMA_VERSION - 1))).toEqual({ ok: false, reason: 'newer' });
    expect(hub.head()).toBe(head);
    expect((await one.held()).record!.outbox).toHaveLength(1);
    expect(counted(await level(hub, one, two), 'kept back')).toBe(1);
  });

  it('upgrades the shared copy from a device updated with changes waiting', async () => {
    const hub = server();
    const [one, two] = [device(hub), device(hub)];
    await one.sync(versioned(hub, SCHEMA_VERSION - 1));
    await two.sync(versioned(hub, SCHEMA_VERSION - 1));
    await one.run(note('waiting through the update'));
    await one.run(retitle('task-mste', 'waiting too'));
    await two.run(note('sent by the old version'));
    await two.sync(versioned(hub, SCHEMA_VERSION - 1));
    // The app updates: what is saved is of the version before, and is upgraded when it opens.
    one.store.now = { ...one.store.now!, version: SCHEMA_VERSION - 1 };
    one.reopen();
    const held = await one.held();
    expect([held.record!.stale, held.base, held.record!.outbox.length]).toEqual([true, null, 2]);
    await one.run(note('written after the update'));
    expect(await one.sync()).toMatchObject({ ok: true });
    expect(one.store.sync!.stale).toBeFalsy();
    expect(await two.sync(versioned(hub, SCHEMA_VERSION - 1))).toEqual({ ok: false, reason: 'newer' });
    const shared = await level(hub, one, two);
    for (const text of ['waiting through the update', 'sent by the old version', 'written after the update']) expect(counted(shared, text)).toBe(1);
    expect(task(shared, 'task-mste')!.title).toBe('waiting too');
  });

  it('joins an emptied server again, with everything', async () => {
    const { hub, one, two } = await pair();
    await one.run(note('before it was emptied'));
    await level(hub, one, two);
    hub.empty();
    await one.run(note('not yet sent'));
    expect(await two.sync()).toMatchObject({ ok: true });
    const shared = await level(hub, one, two);
    for (const text of ['before it was emptied', 'not yet sent']) expect(counted(shared, text)).toBe(1);
    expect(shared.notes).toHaveLength(createSeed(NOW).notes.length + 2);
  });

  it('keeps changes while the server has stopped for the day', async () => {
    const { hub, one, two } = await pair();
    // As much as other devices wrote today.
    const filler = (p: number): WireRow => ({ c: 'zz', p, v: '1' });
    for (let head = hub.head(), p = 0; ; p += 1000) {
      const answer = hub.shared.exchange({ device: 'filling-it', epoch: 'epoch-one', since: head, version: SCHEMA_VERSION, push: { seq: 1, rows: Array.from({ length: 1000 }, (_, i) => filler(p + i)) } }, hub.now);
      if (answer.state !== 'ok') break;
      head = answer.head;
    }
    await one.sync();
    await one.run(note('not today'));
    for (let i = 0; i < 400; i += 1) await one.run({ type: 'reset.complete', minutes: 1 });
    expect(await one.sync()).toEqual({ ok: false, reason: 'full' });
    expect((await one.held()).record!.outbox).toHaveLength(401);
    hub.now += DAY;
    expect(await one.sync()).toMatchObject({ ok: true });
    await two.sync();
    expect(counted(await two.data(), 'not today')).toBe(1);
  });

  it('carries 10,000 notes', async () => {
    const hub = server();
    const [one, two] = [device(hub, { seed: lots(10_000) }), device(hub)];
    expect(await one.sync()).toMatchObject({ ok: true });
    expect(await two.sync()).toMatchObject({ ok: true });
    await two.run(note('one more'));
    await two.sync();
    await one.sync();
    const data = await one.data();
    expect(data.notes).toHaveLength(createSeed(NOW).notes.length + 10_001);
    expect(isAppData(data)).toBe(true);
    expect(outgoing(hub.layout(), (await one.held()).layout)).toEqual([]);
    expect(outgoing(hub.layout(), (await two.held()).layout)).toEqual([]);
    // Taking one change writes a few rows here, not this device's 20,000 of Mind.
    await two.run(addTask('and a task'));
    await two.sync();
    one.store.wrote = [];
    await one.sync();
    expect(one.store.wrote.reduce((sum, rows) => sum + rows, 0)).toBeLessThan(20);
  }, 30_000);
});

describe('the sample and the shared copy (version 10)', () => {
  /** What only the sample has: ids written by hand, and its own words. */
  const SAMPLE = /"(note-\d|task-steel-1|habit-sleep|session-\d{4}|meal-\d|cyl-0|primus|pointer-bridge|evt-seed-|upper-b)|Sample vault|Mara Sample|Surveying mock exam/;
  const sample = () => JSON.stringify(createSeed(NOW)).match(SAMPLE);

  it('sends only what is the person’s from a device turned on after its upgrade', async () => {
    const hub = server();
    const one = device(hub);
    await one.run(note('my own, before the update'));
    // Saved by the version before, and never synced: automatic sync is off until it is turned on.
    one.store.now = { ...one.store.now!, version: SCHEMA_VERSION - 1 };
    one.reopen();
    expect(sample()).not.toBeNull();
    expect(await one.sync()).toMatchObject({ ok: true });
    expect(JSON.stringify(hub.requests)).not.toMatch(SAMPLE);
    expect(JSON.stringify(hub.rows())).toContain('my own, before the update');
    expect(one.store.asides.map((a) => a.reason)).toContain('upgraded');
  });

  it('cleans a shared copy that the version before had filled, as the first updated device takes it', async () => {
    const hub = server();
    const old = device(hub);
    await old.run(note('mine, shared by the version before'));
    await old.run(addTask('my task, shared by the version before'));
    await old.sync((request) => hub.exchange({ ...request, version: SCHEMA_VERSION - 1 }));
    expect(JSON.stringify(hub.rows())).toMatch(SAMPLE);

    const one = device(hub, { seed: () => blankData(new Date(NOW.getTime() + 3 * DAY)) });
    const shared = await level(hub, one);
    expect(JSON.stringify(hub.rows())).not.toMatch(SAMPLE);
    expect(shared.notes.map((n) => lead(n).text)).toEqual(['mine, shared by the version before']);
    expect(shared.focus.tasks.map((t) => t.title)).toEqual(['my task, shared by the version before']);
    expect([shared.sleep, shared.body.sessions, shared.core.devices, shared.priority]).toEqual([[], [], [], null]);
    expect((await one.data()).people.map((p) => p.id)).toEqual(['me']);
  });
});

describe('the older shared copy, kept as it was', () => {
  /** A server that the version before filled from the sample, with one of its tasks renamed there. */
  async function filled() {
    const hub = server();
    const old = device(hub);
    await old.run(retitle('task-mste', 'renamed on a phone that is now lost'));
    await old.sync((request) => hub.exchange({ ...request, version: SCHEMA_VERSION - 1 }));
    return hub;
  }
  const blank = () => blankData(new Date(NOW.getTime() + 3 * DAY));
  const copies = (d: Device) => d.store.asides.filter((a) => a.reason === 'upgraded');

  it('is set aside, once, before anything is taken out of it', async () => {
    const hub = await filled();
    const one = device(hub, { seed: blank });
    // The first push does not get through, so the next round meets the old copy again.
    hub.lose = null;
    await expect(one.sync((request) => (request.push ? Promise.reject(new Error('offline')) : hub.exchange(request)))).rejects.toThrow('offline');
    expect(copies(one)).toHaveLength(1);
    await level(hub, one);
    expect(JSON.stringify(hub.rows())).not.toContain('renamed on a phone');
    expect(copies(one)).toHaveLength(1);
    const read = readBackup(copies(one)[0]!.text);
    expect(read.ok && JSON.parse(copies(one)[0]!.text).version).toBe(SCHEMA_VERSION - 1);
    expect(copies(one)[0]!.text).toContain('renamed on a phone that is now lost');
  });

  it('is not upgraded when the copy cannot be kept', async () => {
    const hub = await filled();
    const one = device(hub, { seed: blank });
    const head = hub.head();
    one.store.setAside = async () => { throw new Error('full'); };
    expect(await one.sync()).toEqual({ ok: false, reason: 'volatile' });
    expect(hub.head()).toBe(head);
    expect(JSON.stringify(hub.rows())).toContain('renamed on a phone');
  });

  it('is not kept when the upgrade takes nothing out', async () => {
    const hub = server();
    const old = device(hub, { seed: () => blankData(NOW) });
    await old.run(note('nothing of any sample'));
    await old.sync((request) => hub.exchange({ ...request, version: SCHEMA_VERSION - 1 }));
    const one = device(hub, { seed: blank });
    await level(hub, one);
    expect(copies(one)).toEqual([]);
  });
});

describe('people', () => {
  const zed: Omit<Person, 'id'> = { type: 'person', tags: ['person'], name: 'Zed Private', handle: 'zed', groups: [], private: true, ring: 'friend', facts: [{ id: 'f1', text: 'a fact nobody sends', origin: 'own' }] };
  const sentRows = (hub: Hub) => hub.requests.flatMap((r) => r.push?.rows ?? []);

  it('never leave their device, in any request', async () => {
    const hub = server();
    const [one, two] = [device(hub), device(hub)];
    await one.run({ type: 'person.save', person: zed });
    await one.sync();
    await two.sync();
    await one.run({ type: 'person.save', person: { ...zed, name: 'Yan Private', handle: 'yan' } });
    const written = await one.run(note('saw @yan'));
    const person = (await one.data()).people.find((p) => p.handle === 'yan')!.id;
    await one.run({ type: 'link.accept', noteId: written, to: `person:${person}`, why: 'named' });
    await level(hub, one, two);
    const rows = sentRows(hub);
    expect(rows.length).toBeGreaterThan(100);
    expect(rows.filter((r) => r.c === 'people' || (r.v !== null && isLocal(r.c, JSON.parse(r.v))))).toEqual([]);
    expect(JSON.stringify(rows)).not.toMatch(/a fact nobody sends|Zed Private|Mara Sample"/);
    expect((await two.data()).people.some((p) => p.name === 'Zed Private')).toBe(false);
    expect((await one.data()).people.some((p) => p.name === 'Zed Private')).toBe(true);
  });

  it('get their line in Mind from a note written elsewhere, and take in a topic with their name', async () => {
    const { hub, one, two } = await pair();
    await one.run({ type: 'person.save', person: zed });
    const person = (await one.data()).people.find((p) => p.handle === 'zed')!.id;
    const written = await two.run(note('lunch with [[Zed Private]] and @zed'));
    await two.sync();
    await one.sync();
    const here = await one.data();
    expect(here.mind.edges.some((e) => e.source === `note:${written}` && e.target === `person:${person}`)).toBe(true);
    // The other device made a topic of the name; here it is the person.
    expect(here.topics.some((t) => t.name === 'Zed Private')).toBe(false);
    expect((await two.data()).topics.some((t) => t.name === 'Zed Private')).toBe(true);
    // A new topic here takes its own place, not the one the folded topic keeps on the server.
    await one.run(note('about [[Fresh Topic]]'));
    await level(hub, one, two);
    expect(newTopics(hub.data())).toEqual(['Fresh Topic', 'Zed Private']);
    expect(newTopics(await two.data())).toEqual(['Fresh Topic', 'Zed Private']);
  });

  it('take in a topic that was there before they were saved, which stays for the others', async () => {
    const { hub, one, two } = await pair();
    await one.run(note('call [[Zed Private]]'));
    await level(hub, one, two);
    const id = (await two.data()).topics.find((t) => t.name === 'Zed Private')!.id;
    const written = (await two.data()).notes[0]!.id;
    await two.run({ type: 'link.accept', noteId: written, to: `topic:${id}`, why: 'named' });
    await level(hub, one, two);
    await one.run({ type: 'person.save', person: zed });
    await one.run(note('and [[Another One]]'));
    await level(hub, one, two);
    expect(newTopics(hub.data())).toEqual(['Another One', 'Zed Private']);
    expect(hub.data().noteLinks.map((l) => l.to)).toEqual([`topic:${id}`]);
    expect((await one.data()).noteLinks.map((l) => l.to.split(':')[0])).toEqual(['person']);
  });
});

/* What is too large to share */

/** Under the limit in characters and over it in bytes. */
const BIG = 'é'.repeat(760_000);
const big = (text: string) => `${text} ${BIG}`;
const sentText = (hub: Hub) => hub.requests.flatMap((r) => r.push?.rows ?? []).map((r) => r.v ?? '').join('\n');
const paused = async (d: Device) => (await d.held()).record!.paused ?? [];

describe('a record over the limit', () => {
  it('waits alone, while everything else goes', async () => {
    const { hub, one, two } = await pair();
    const id = await one.run(note(big('too long to share')));
    await one.run(note('short and shared'));
    await one.run(retitle('task-steel-1', 'Shared too'));
    expect(await one.sync()).toMatchObject({ ok: true, paused: [`too long to share ${'é'.repeat(21)}…`] });
    expect((await one.held()).record!.outbox).toEqual([]);
    expect(await paused(one)).toMatchObject([{ c: 'notes', id }]);
    await two.sync();
    expect(words(await two.data())).toContain('short and shared');
    expect(task(await two.data(), 'task-steel-1')!.title).toBe('Shared too');
    // Its line in the memory stream is shared, as any small record is; the note itself is not.
    expect(sentText(hub)).not.toContain('é'.repeat(1000));
    await level(hub, one, two);
  });

  it('is kept over a reload, another device’s changes and a server that lost everything', async () => {
    const { hub, one, two } = await pair();
    await one.run(note(big('mine to keep')));
    await one.sync();
    one.reopen();
    await two.run(note('from the other'));
    await two.sync();
    await one.run(note('while behind'));
    await one.sync();
    expect(counted(await one.data(), big('mine to keep'))).toBe(1);
    hub.empty();
    await two.sync();
    await one.sync();
    expect(counted(await one.data(), big('mine to keep'))).toBe(1);
    expect(words(await one.data())).toEqual(expect.arrayContaining(['from the other', 'while behind']));
    expect(await paused(one)).toHaveLength(1);
    await level(hub, one, two);
  });

  it('is never taken for removed, and goes once it is small again', async () => {
    const { hub, one, two } = await pair();
    await one.run(retitle('task-steel-1', big('grown')));
    await one.sync();
    await two.sync();
    // The others keep it as they had it.
    expect(task(await two.data(), 'task-steel-1')!.title).toBe(task(createSeed(NOW), 'task-steel-1')!.title);
    await two.run(addTask('pushes the copy on'));
    await two.sync();
    await one.sync();
    expect(task(await one.data(), 'task-steel-1')!.title).toBe(big('grown'));
    expect(sentText(hub)).not.toContain('grown');
    await one.run(retitle('task-steel-1', 'Small again'));
    expect(await one.sync()).toEqual({ ok: true, waiting: 0, lost: 0 });
    expect(await paused(one)).toEqual([]);
    const shared = await level(hub, one, two);
    expect(task(shared, 'task-steel-1')!.title).toBe('Small again');
    expect(titled(shared, 'pushes the copy on')).toHaveLength(1);
  });

  it('follows the clash rules where another device changed it too', async () => {
    const { hub, one, two } = await pair();
    await one.run(retitle('task-steel-1', big('mine')));
    await one.sync();
    // Another field there: both stay.
    await two.run({ type: 'task.update', taskId: 'task-steel-1', patch: { status: 'parked' } });
    await two.sync();
    await one.sync();
    expect(task(await one.data(), 'task-steel-1')).toMatchObject({ title: big('mine'), status: 'parked' });
    // The same field, later there: theirs stands, mine is copied aside.
    await two.run(retitle('task-steel-1', 'Theirs, later'));
    await two.sync();
    await one.sync();
    expect(task(await one.data(), 'task-steel-1')!.title).toBe('Theirs, later');
    expect(aside(one, 'conflict')).toContain('mine é');
    expect(await paused(one)).toEqual([]);
    // Later here: mine stays.
    await two.run(retitle('task-steel-1', 'Theirs, earlier'));
    await one.run(retitle('task-steel-1', big('mine, later')));
    await two.sync();
    await one.sync();
    expect(task(await one.data(), 'task-steel-1')!.title).toBe(big('mine, later'));
    await level(hub, one, two);
  });

  it('keeps the thoughts both added to one note', async () => {
    const { hub, one, two } = await pair();
    const id = await one.run(note('a note of both'));
    await level(hub, one, two);
    await one.run({ type: 'note.addThought', noteId: id, text: big('long thought') });
    await one.sync();
    await two.run({ type: 'note.addThought', noteId: id, text: 'their thought' });
    await two.sync();
    await one.sync();
    const held = (await one.data()).notes.find((n) => n.id === id)!;
    expect(held.blocks.map((b) => b.text)).toEqual(['a note of both', big('long thought'), 'their thought']);
    await level(hub, one, two);
  });

  it('goes when another device deletes it, with a copy kept', async () => {
    const { hub, one, two } = await pair();
    await one.run(retitle('task-steel-1', big('doomed')));
    await one.sync();
    await two.run({ type: 'task.remove', taskId: 'task-steel-1' });
    await two.sync();
    await one.sync();
    expect(task(await one.data(), 'task-steel-1')).toBeUndefined();
    expect(aside(one, 'conflict')).toContain('doomed é');
    expect(await paused(one)).toEqual([]);
    await level(hub, one, two);
  });

  it('takes the place of one just removed without keeping that one alive', async () => {
    const { hub, one, two } = await pair();
    const gone = await one.run(addTask('to be removed'));
    await level(hub, one, two);
    await one.run({ type: 'task.remove', taskId: gone });
    await one.run(addTask(big('in its place')));
    await one.sync();
    await two.sync();
    expect(task(await two.data(), gone)).toBeUndefined();
    await level(hub, one, two);
    expect(titled(await one.data(), big('in its place'))).toHaveLength(1);
  });

  it('never makes a fifth active Kawing task', async () => {
    const { hub, one, two } = await pair();
    const active = (data: AppData) => kawingActiveCount(data);
    const free = 4 - active(await one.data());
    for (let i = 1; i < free; i += 1) await one.run(addTask(`filler ${i}`, 'kawing'));
    await level(hub, one, two);
    await one.run(addTask(big('mine, never sent'), 'kawing'));
    await two.run(addTask('theirs', 'kawing'));
    await two.sync();
    await one.sync();
    expect(active(await one.data())).toBe(4);
    expect(titled(await one.data(), big('mine, never sent'))[0]!.status).toBe('parked');
  });

  it('that was never shared takes a thought once, also when the device is behind', async () => {
    const { hub, one, two } = await pair();
    const id = await one.run(note(big('never shared')));
    await one.sync();
    await two.run(note('pushes the copy on'));
    await two.sync();
    await one.run({ type: 'note.addThought', noteId: id, text: 'thought on it' });
    await one.sync();
    expect(counted(await one.data(), 'thought on it')).toBe(1);
    expect(aside(one, 'conflict')).toBe('');
    await level(hub, one, two);
  });

  it('can be deleted here like any other', async () => {
    const { hub, one, two } = await pair();
    await one.run(retitle('task-steel-1', big('mine to delete')));
    await one.sync();
    await one.run({ type: 'task.remove', taskId: 'task-steel-1' });
    await one.sync();
    await two.sync();
    expect(task(await two.data(), 'task-steel-1')).toBeUndefined();
    await level(hub, one, two);
  });

  it('is kept when saved while the device is joining, for the first time and again', async () => {
    const hub = server();
    const one = device(hub);
    await one.run(note('there before'));
    await one.sync();
    const two = device(hub);
    await two.run(note('of its own'));
    await two.sync(meanwhile(hub, (r) => !!r.push, () => two.run(note(big('saved while joining')))));
    expect(counted(await two.data(), big('saved while joining'))).toBe(1);
    hub.empty();
    await two.sync(meanwhile(hub, (r) => !!r.push, () => two.run(note(big('and again')))));
    expect(counted(await two.data(), big('saved while joining'))).toBe(1);
    expect(counted(await two.data(), big('and again'))).toBe(1);
    expect(sentText(hub)).not.toContain('é'.repeat(1000));
    expect(words(hub.data())).toContain('of its own');
  });

  it('that was there before joining is not sent by it', async () => {
    const hub = server();
    const [one, two] = [device(hub), device(hub)];
    await one.sync();
    await two.run(note(big('from before')));
    await two.run(note('small from before'));
    expect(await two.sync()).toMatchObject({ ok: true });
    await one.sync();
    expect(words(await one.data())).toContain('small from before');
    expect(counted(await two.data(), big('from before'))).toBe(1);
    expect(await paused(two)).toHaveLength(1);
    await level(hub, one, two);
  });

  it('is not doubled or lost when the answer to the rest is lost', async () => {
    const { hub, one, two } = await pair();
    await one.run(note(big('long one')));
    await one.run({ type: 'habit.add', habitId: 'habit-water', by: 1 });
    const logs = plain((await one.data()).rhythm.logs);
    loseNextTaken(hub);
    await expect(one.sync()).rejects.toThrow('lost');
    await two.run(note('meanwhile'));
    await two.sync();
    await one.sync();
    expect((await one.data()).rhythm.logs).toEqual(logs);
    expect(counted(await one.data(), big('long one'))).toBe(1);
    await level(hub, one, two);
  });

  it('that the server cannot read is found by halving, and the rest still go', async () => {
    const { hub, one, two } = await pair();
    const refusing = (async (request) => {
      if (request.push?.rows.some((r) => r.c === 'notes' && r.v?.includes('cannot read this'))) throw Object.assign(new Error('400'), { unreadable: true });
      return hub.exchange(request);
    }) as Exchange;
    for (const text of ['one', 'two', 'we cannot read this', 'three']) await one.run(note(text));
    expect(await one.sync(refusing)).toMatchObject({ ok: true, paused: ['we cannot read this'] });
    await two.sync();
    expect(words(await two.data())).toEqual(expect.arrayContaining(['one', 'two', 'three']));
    expect(words(await two.data())).not.toContain('we cannot read this');
    // A server that refuses everything is not one bad row.
    await one.run(note('four'));
    const all = (async (request) => {
      if (request.push) throw Object.assign(new Error('400'), { unreadable: true });
      return hub.exchange(request);
    }) as Exchange;
    await expect(one.sync(all)).rejects.toThrow('400');
    expect((await one.held()).record!.outbox).toHaveLength(1);
  });
});

/* Three devices, at random */

/** The same seed gives the same run. */
function random(seed: number) {
  let state = seed * 2654435761;
  return (below: number) => {
    state = (Math.imul(state ^ (state >>> 15), 2246822507) + 0x6d2b79f5) | 0;
    return ((state ^ (state >>> 13)) >>> 0) % below;
  };
}

/** A blank start with a few projects and habits, so that there is something to change from the first step. */
const started = (): AppData => {
  const data = blankData(NOW);
  const sample = createSeed(NOW);
  return { ...data, focus: { ...data.focus, projects: sample.focus.projects }, rhythm: { ...data.rhythm, habits: sample.rhythm.habits.map((h) => ({ ...h, history: [] })) } };
};

async function play(seed: number, steps: number) {
  const roll = random(seed);
  const pick = <T,>(list: readonly T[]): T | undefined => list[roll(list.length)];
  const hub = server();
  const devices = [-4, 0, 3].map((minutes) => device(hub, { skew: minutes * MINUTE, seed: started }));
  const online = [true, true, true];
  const captured: string[] = [];
  const undone = new Set<string>();
  /** Tasks, meals and sessions that were added, and those anyone took away. */
  const added = new Set<string>();
  const removed = new Set<string>();
  const last: ({ id: string; text: string } | null)[] = [null, null, null];
  hub.lose = () => roll(100) < 8;
  /** A device about to join brings what it holds of its own, a removed sample task that it changed included. */
  const joins = async (d: Device) => {
    if (d.store.sync) return;
    const data = await d.data();
    // One that another device took away and has not sent yet still goes when it is sent.
    const going = new Set<string>();
    for (const other of devices) for (const { command } of other.store.sync?.outbox ?? []) {
      if (command.type === 'task.remove') going.add(command.taskId);
      if (command.type === 'meal.remove') going.add(command.mealId);
      if (command.type === 'workout.remove') going.add(command.sessionId);
    }
    for (const r of [...data.focus.tasks, ...data.body.meals, ...data.body.sessions]) if (!going.has(r.id)) removed.delete(r.id);
  };

  for (let step = 0; step < steps; step += 1) {
    const who = roll(3);
    const d = devices[who]!;
    const data = await d.data();
    const taskId = pick(data.focus.tasks)?.id ?? 'none';
    const noteId = pick(data.notes)?.id ?? 'none';
    const habitId = pick(data.rhythm.habits)!.id;
    const text = `words ${seed}.${step}`;
    hub.now += roll(20_000);
    const run = async (command: Command) => {
      hub.now += 1000;
      // What is taken away before a device has joined comes back: joining never removes anything.
      const joined = !!d.store.sync;
      const result = await d.adapter.dispatch(command);
      if (result.ok) {
        if (command.type === 'task.add' || command.type === 'meal.log' || command.type === 'workout.complete') added.add(result.id!);
        const gone = command.type === 'task.remove' ? command.taskId : command.type === 'meal.remove' ? command.mealId : command.type === 'workout.remove' ? command.sessionId : null;
        if (gone && joined) removed.add(gone);
        // Added and taken away again before joining: nothing to look for.
        if (gone && !joined) added.delete(gone);
      }
      return result;
    };
    const commands: (() => Promise<unknown>)[] = [
      async () => {
        const result = await run(note(roll(4) ? text : `${text} [[Topic ${roll(4)}]] #t${roll(3)}`));
        if (result.ok) {
          const kept = (await d.data()).notes[0]!;
          captured.push(lead(kept).text);
          last[who] = { id: result.id!, text: lead(kept).text };
        }
      },
      async () => {
        const result = await run({ type: 'note.addThought', noteId, text });
        if (result.ok) captured.push(text);
      },
      async () => {
        const mine = last[who];
        if (mine && (await run({ type: 'note.undoCapture', noteId: mine.id })).ok) undone.add(mine.text);
      },
      () => run(addTask(text, pick(['kawing', 'kawing', 'steeldes', 'astral']))),
      () => run(retitle(taskId, text)),
      () => run({ type: 'task.update', taskId, patch: { status: pick(['active', 'parked'])! } }),
      () => run({ type: 'task.complete', taskId }),
      () => run({ type: 'task.remove', taskId }),
      () => run({ type: 'task.progress', taskId: pick(data.focus.tasks.filter((t) => t.target !== undefined))?.id ?? 'none', by: 1 }),
      () => run({ type: 'task.add', projectId: 'steeldes', title: text, target: 8, unit: 'problems', step: 1 }),
      () => run({ type: 'habit.toggle', habitId }),
      () => run({ type: 'habit.add', habitId, by: 1 }),
      () => run({ type: 'sleep.log', hours: 5 + roll(4), quality: 'ok' }),
      () => run({ type: 'priority.set', title: text }),
      () => run({ type: 'priority.toggle', done: roll(2) === 0 }),
      () => run({ type: 'settings.update', patch: { restSeconds: 60 + roll(60) } }),
      () => run({ type: 'meal.log', name: text, kcal: 100, proteinG: 10 }),
      () => run({ type: 'meal.remove', mealId: pick(data.body.meals)?.id ?? 'none' }),
      () => run({ type: 'workout.complete', sessionType: 'lift', title: text, sets: [{ exerciseId: pick(data.body.exercises)!.id, reps: 5, loadKg: 20 }], durationMin: 10 }),
      () => run({ type: 'workout.remove', sessionId: pick(data.body.sessions)?.id ?? 'none' }),
      () => run({ type: 'fuel.setIntensity', intensity: pick(['rest', 'moderate', 'heavy'])! }),
      () => run({ type: 'topic.rename', topicId: pick(data.topics)?.id ?? 'none', name: `Renamed ${roll(5)}` }),
      // Now and then something too large to share: a new note, a thought on any note, and a task's title, which may shrink again.
      async () => {
        if (roll(6)) return;
        const result = await run(note(`${text} ${BIG}`));
        if (result.ok) captured.push(`${text} ${BIG}`);
      },
      async () => {
        if (!roll(6) && (await run({ type: 'note.addThought', noteId, text: `${text} ${BIG}` })).ok) captured.push(`${text} ${BIG}`);
      },
      // Only once joined: before that, a sample task that was changed comes back on joining, however large.
      async () => roll(4) === 0 && !!d.store.sync && run(retitle(taskId, roll(2) ? `${text} ${BIG}` : text)),
      async () => roll(5) === 0 && run({ type: 'person.save', person: { type: 'person', tags: ['person'], name: `Topic ${roll(4)}`, groups: [], private: true, ring: 'friend', facts: [] } }),
    ];
    // By the step and not by the dice, so that each seed keeps the run it had before the kitchen came.
    if (step % 4 === 0) await run({ type: 'kitchen.set', items: [{ id: ['egg', 'rice', 'garlic'][step % 3]!, ...(step % 8 ? { have: '2026-03-11', buy: null } : { have: null, buy: true }) }, { id: 'onion', pricePerKg: 50 + step }] });
    // A quarter of the time a note, the rest anything.
    await commands[roll(4) ? roll(commands.length) : 0]!();
    if (roll(100) < 6) online[who] = !online[who];
    if (online[who] && roll(100) < 25) {
      await joins(d);
      await d.sync().catch((error: Error) => { if (error.message !== 'lost') throw error; });
    }
  }

  hub.lose = null;
  for (const d of devices) await joins(d);
  const shared = await level(hub, ...devices);
  /** The words of notes that a device keeps to itself for their size, which the others need not have. */
  const kept = new Set<string>();
  const heldBack = new Set<string>();
  for (const d of devices) {
    const data = await d.data();
    const paused = new Set((await d.held()).record!.paused?.map((w) => w.id));
    for (const id of paused) heldBack.add(id);
    for (const n of data.notes) if (paused.has(n.id)) for (const block of n.blocks) kept.add(block.text);
  }
  const everyDevice = await Promise.all(devices.map((d) => d.data()));
  for (const data of everyDevice) expect(kawingActiveCount(data)).toBeLessThanOrEqual(4);
  for (const text of captured) {
    const found = everyDevice.map((data) => counted(data, text));
    const short = text.slice(0, 40);
    if (undone.has(text)) expect(Math.max(...found)).toBeLessThanOrEqual(1);
    else if (kept.has(text)) expect({ short, most: Math.max(...found) }).toEqual({ short, most: 1 });
    else expect({ short, found }).toEqual({ short, found: [1, 1, 1] });
  }
  // Nothing too large ever reached the server.
  expect(hub.requests.flatMap((r) => r.push?.rows ?? []).filter((r) => (r.v?.length ?? 0) * 2 > 1_500_000)).toEqual([]);
  expect(kawingActiveCount(shared)).toBeLessThanOrEqual(4);
  // What was added is there, once, unless someone took it away.
  const ids = [...shared.focus.tasks, ...shared.body.meals, ...shared.body.sessions].map((r) => r.id);
  // A hub looking on at the end is given knowledge alone.
  const given: WireRow[] = [];
  for (let since = 0, more = true; more;) {
    const answer = hub.shared.exchange({ device: 'a-hub-looking', epoch: null, since, version: 99 }, hub.now, 'knowledge');
    if (answer.state !== 'ok') throw new Error(answer.state);
    given.push(...answer.rows);
    ({ cursor: since, more } = answer);
  }
  expect(given.filter((r) => r.v !== null && !knowledgeOf(r.c, JSON.parse(r.v)))).toEqual([]);
  expect(given.filter((r) => r.v !== null && r.c === 'notes')).toHaveLength(shared.notes.length);
  for (const id of ids) expect(JSON.stringify(given)).not.toContain(id);
  // What was added and then grew too large before it was ever sent is on its own device only.
  for (const id of added) if (!removed.has(id) && !(heldBack.has(id) && !ids.includes(id))) expect({ id, found: ids.filter((i) => i === id).length }).toEqual({ id, found: 1 });
  for (const id of removed) expect(ids).not.toContain(id);
}

// SYNC_SEEDS="21-200" runs others: a range can be split over several processes side by side.
// Read this way because the tests are typed for a browser, which has no `process`.
const asked = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.SYNC_SEEDS;
const [firstSeed, lastSeed = firstSeed] = (asked ?? '1-20').split('-').map(Number) as [number, number?];

describe('three devices at random', () => {
  it.each(Array.from({ length: lastSeed - firstSeed + 1 }, (_, i) => firstSeed + i))('end level with every word once, seed %i', async (seed) => {
    await play(seed, 300);
  }, 30_000);
});

describe('one device links two notes while the other says they are not related', () => {
  // Each made before the other has synced, on one side of the pair and on the other.
  for (const [first, second] of [['link.accept', 'link.dismiss'], ['link.dismiss', 'link.accept']] as const) {
    for (const reversed of [false, true]) {
      it(`keeps what arrives first and sets the later aside: ${first}, then ${second}${reversed ? ' from the other note' : ''}`, async () => {
        const { hub, one, two } = await pair();
        const a = await one.run(note('the first of two made-up notes'));
        const b = await one.run(note('the second of them'));
        await level(hub, one, two);
        const [noteId, to] = reversed ? [b, `note:${a}`] : [a, `note:${b}`];
        await one.run({ type: first, noteId: a, to: `note:${b}`, why: 'x' });
        await two.run({ type: second, noteId, to, why: 'x' });
        await one.sync();
        expect(await two.sync()).toMatchObject({ ok: true, lost: 1 });
        const shared = await level(hub, one, two);
        const between = shared.noteLinks.filter((l) => [l.noteId, l.to].join(' ').includes(a));
        expect(between.map((l) => l.state)).toEqual([first === 'link.accept' ? 'linked' : 'dismissed']);
      });
    }
  }
});

describe('the day of a note', () => {
  it('is the device’s own date just after midnight east of Greenwich, and stays it on every device', async () => {
    const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process!.env;
    const zone = env.TZ;
    env.TZ = 'Asia/Manila';
    try {
      const { hub, one, two } = await pair();
      // 00:05 on 11 March in UTC+8 is still 10 March in UTC.
      hub.now = Date.parse('2026-03-10T16:05:00Z') - 1000;
      expect(new Date(hub.now + 1000).getDate()).toBe(11);
      const id = await one.run(note('just after midnight'));
      const shared = await level(hub, one, two);
      for (const data of [await one.data(), await two.data(), shared]) {
        const made = data.notes.find((n) => n.id === id)!;
        expect([made.date, made.createdAt]).toEqual(['2026-03-11', '2026-03-10T16:05:00.000Z']);
        expect(data.events.find((e) => e.refId === id)!.day).toBe('2026-03-11');
      }
    } finally {
      env.TZ = zone;
      if (zone === undefined) delete env.TZ;
    }
  });
});

describe('a change still waiting when the device moves to another time zone', () => {
  it('keeps the day the person had when they made it', async () => {
    const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process!.env;
    const zone = env.TZ;
    env.TZ = 'Asia/Manila';
    try {
      const { hub, one, two } = await pair();
      hub.now = Date.parse('2026-03-10T16:05:00Z') - 1000;
      const id = await one.run(note('written just after midnight'));
      // Another device's change means the waiting one is run again on top of it.
      await two.run(note('from the other device'));
      await two.sync();
      env.TZ = 'Europe/London';
      expect(await one.sync()).toMatchObject({ ok: true });
      const shared = await level(hub, one, two);
      for (const data of [await one.data(), await two.data(), shared]) {
        expect(data.notes.find((n) => n.id === id)!.date).toBe('2026-03-11');
        expect(data.events.find((e) => e.refId === id)!.day).toBe('2026-03-11');
      }
    } finally {
      env.TZ = zone;
      if (zone === undefined) delete env.TZ;
    }
  });
});

describe('a change that was waiting before changes kept their day', () => {
  it('is dated where the device is when it is sent', async () => {
    const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process!.env;
    const zone = env.TZ;
    env.TZ = 'Asia/Manila';
    try {
      const { hub, one, two } = await pair();
      hub.now = Date.parse('2026-03-10T16:05:00Z') - 1000;
      const id = await one.run(note('written just after midnight'));
      // As an older release wrote it: no day with the change.
      for (const waiting of one.store.sync!.outbox) delete waiting.day;
      one.reopen();
      await two.run(note('from the other device'));
      await two.sync();
      env.TZ = 'Europe/London';
      expect(await one.sync()).toMatchObject({ ok: true });
      const shared = await level(hub, one, two);
      expect(shared.notes.find((n) => n.id === id)!.date).toBe('2026-03-10');
      expect(shared.events.find((e) => e.refId === id)!.day).toBe('2026-03-10');
    } finally {
      env.TZ = zone;
      if (zone === undefined) delete env.TZ;
    }
  });
});

describe('a record the server will not take, or that cannot be read here', () => {
  /** A server that refuses any push holding these words, and counts how often it was asked to take them. */
  const picky = (hub: Hub, words: string) => {
    const asked = { count: 0 };
    const exchange = (async (request) => {
      // The note's own row: what happened is saved beside it under the same words.
      if (request.push?.rows.some((r) => r.c === 'notes' && r.v?.includes(words))) {
        asked.count += 1;
        throw Object.assign(new Error('400'), { unreadable: true });
      }
      return hub.exchange(request);
    }) as Exchange;
    return { exchange, asked };
  };
  const held = async (d: Device) => (await d.held()).record!.paused ?? [];

  it('is tried once a round, set aside after five, and never dropped while the rest goes on', async () => {
    const { hub, one, two } = await pair();
    const { exchange, asked } = picky(hub, 'cannot take this');
    await one.run(note('we cannot take this'));
    for (let round = 1; round <= 5; round += 1) {
      await one.run(note(`other ${round}`));
      expect(await one.sync(exchange)).toMatchObject({ ok: true, held: [{ why: 'refused', tries: round, name: 'we cannot take this' }] });
    }
    // Set aside: it is not sent again, whatever else is.
    const before = asked.count;
    await one.run(note('other 6'));
    await one.sync(exchange);
    expect(asked.count).toBe(before);
    await two.sync();
    expect(words(await two.data())).toEqual(expect.arrayContaining(['other 1', 'other 6']));
    expect(words(await two.data())).not.toContain('we cannot take this');
    expect(words(await one.data())).toContain('we cannot take this');

    // Try again, against a server that takes it now.
    const [item] = await held(one);
    await one.adapter.sync.retry(item!.c, item!.id);
    expect(await one.sync()).toEqual({ ok: true, waiting: 0, lost: 0 });
    await two.sync();
    expect(counted(await two.data(), 'we cannot take this')).toBe(1);
  });

  it('starts counting again when the record changes', async () => {
    const { hub, one } = await pair();
    const { exchange } = picky(hub, 'cannot take this');
    const id = await one.run(note('we cannot take this'));
    for (let round = 0; round < 3; round += 1) await one.sync(exchange);
    expect((await held(one))[0]).toMatchObject({ tries: 3 });
    await one.run({ type: 'note.addThought', noteId: id, text: 'changed since' });
    await one.sync(exchange);
    expect((await held(one))[0]).toMatchObject({ tries: 1 });
  });

  it('counts nothing for being offline, a server in trouble, a limit or an ended sign-in', async () => {
    const { one } = await pair();
    await one.run(note('waits for the server'));
    // What the connection throws for these: none says that a row could not be read.
    for (const failure of ['offline', '503', '429', '401']) {
      const down = (async () => { throw new Error(failure); }) as Exchange;
      for (let round = 0; round < 6; round += 1) await expect(one.sync(down)).rejects.toThrow(failure);
    }
    expect(await held(one)).toEqual([]);
    expect((await one.held()).record!.outbox).toHaveLength(1);
  });

  /** Puts a row on the server as a faulty device would: the server takes it, and no app can read it. */
  const spoil = (hub: Hub, row: WireRow) => {
    const look = hub.shared.exchange({ device: 'faulty-device', epoch: null, since: 0, version: SCHEMA_VERSION }, hub.now);
    if (look.state !== 'ok') throw new Error(look.state);
    hub.shared.exchange({ device: 'faulty-device', epoch: look.epoch, since: look.head, version: SCHEMA_VERSION, push: { seq: 1, rows: [row] } }, hub.now);
  };

  it('from another device is left out, shown, tried five times and never sent back, while the rest arrives', async () => {
    const { hub, one, two } = await pair();
    spoil(hub, { c: 'notes', p: 5000, v: JSON.stringify({ id: 'note-broken' }) });
    await two.run(note('after the broken one'));
    await two.sync();
    for (let round = 1; round <= 6; round += 1) {
      expect(await one.sync()).toMatchObject({ ok: true, held: [{ why: 'unreadable', tries: Math.min(round, 5) }] });
    }
    expect(words(await one.data())).toContain('after the broken one');
    expect((await one.data()).notes.map((n) => n.id)).not.toContain('note-broken');
    // It is kept as it came, to be saved as a file, and nothing was sent in its place.
    expect((await one.held()).record!.unread).toMatchObject([{ c: 'notes', v: JSON.stringify({ id: 'note-broken' }), tries: 5 }]);
    expect(hub.rows().find((r) => r.p === 5000 && r.c === 'notes')!.v).toBe(JSON.stringify({ id: 'note-broken' }));
    // A later good version of the same record takes its place.
    spoil(hub, { c: 'notes', p: 5000, v: null });
    await one.sync();
    expect((await one.held()).record!.unread ?? []).toEqual([]);
  });

  it('keeps its place in the shared copy, so that nothing new here is sent over it', async () => {
    const { hub, one, two } = await pair();
    await one.run(note('already there'));
    await level(hub, one, two);
    // Where the next note made here would go.
    const places = hub.rows().filter((r) => r.c === 'notes').map((r) => r.p);
    const broken = JSON.stringify({ id: 'note-broken' });
    const taken = [Math.min(...places) - 1, Math.max(...places) + 1];
    for (const p of taken) spoil(hub, { c: 'notes', p, v: broken });
    await one.sync();
    await one.run(note('made after it'));
    await one.sync();
    for (const p of taken) expect(hub.rows().find((r) => r.c === 'notes' && r.p === p)!.v).toBe(broken);
    expect(hub.rows().some((r) => r.c === 'notes' && r.v?.includes('made after it'))).toBe(true);
  });

  it('never carries a person, or a link to one, to the server', async () => {
    const { hub, one } = await pair();
    const { exchange } = picky(hub, 'cannot take this');
    await one.run({ type: 'person.save', person: { type: 'person', tags: ['person'], name: 'Zed Made-Up', groups: [], private: true, ring: 'friend', facts: [] } });
    await one.run(note('we cannot take this about Zed Made-Up'));
    for (let round = 0; round < 6; round += 1) await one.sync(exchange);
    const sent = hub.requests.flatMap((r) => r.push?.rows ?? []);
    expect(sent.filter((r) => r.c === 'people' || (r.v !== null && isLocal(r.c, JSON.parse(r.v))))).toEqual([]);
  });
});

describe('decisions about two notes, made and taken back apart', () => {
  const pairOfNotes = async () => {
    const all = await pair();
    const a = await all.one.run(note('the first of two made-up notes'));
    const b = await all.one.run(note('the second of them'));
    await level(all.hub, all.one, all.two);
    return { ...all, a, b };
  };
  const decide = (type: 'link.accept' | 'link.dismiss', noteId: string, other: string): Command => ({ type, noteId, to: `note:${other}`, why: 'x' });
  const between = (data: AppData, a: string, b: string) => data.noteLinks.filter((l) => [`${a} note:${b}`, `${b} note:${a}`].includes(`${l.noteId} ${l.to}`));

  it('both pushed at the same moment end as the one that got there first', async () => {
    for (const [first, second] of [['link.accept', 'link.dismiss'], ['link.dismiss', 'link.accept']] as const) {
      const { hub, one, two, a, b } = await pairOfNotes();
      await one.run(decide(first, a, b));
      await two.run(decide(second, b, a));
      let raced = false;
      // The other device's push lands while this one's is on its way.
      const racing = (async (request) => {
        if (request.push && !raced) {
          raced = true;
          await one.sync();
        }
        return hub.exchange(request);
      }) as Exchange;
      expect(await two.sync(racing)).toMatchObject({ ok: true });
      const shared = await level(hub, one, two);
      expect(between(shared, a, b).map((l) => l.state)).toEqual([first === 'link.accept' ? 'linked' : 'dismissed']);
    }
  });

  it('end the same on three devices, whichever of them syncs first', async () => {
    for (const order of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) {
      const { hub, one, two, a, b } = await pairOfNotes();
      const three = device(hub);
      expect(await three.sync()).toMatchObject({ ok: true });
      const devices = [one, two, three];
      await one.run(decide('link.accept', a, b));
      await two.run(decide('link.dismiss', a, b));
      await three.run(decide('link.accept', b, a));
      for (const i of order) expect(await devices[i]!.sync()).toMatchObject({ ok: true });
      const shared = await level(hub, one, two, three);
      expect(between(shared, a, b).map((l) => l.state)).toEqual([order[0] === 1 ? 'dismissed' : 'linked']);
    }
  });

  it('are not doubled by restoring a copy that decided the other way, from either note', async () => {
    for (const mirrored of [false, true]) {
      const { hub, one, two, a, b } = await pairOfNotes();
      const link = await one.run(decide('link.accept', a, b));
      const copy = await one.adapter.backup();
      await one.run({ type: 'link.undo', linkId: link });
      await one.run(mirrored ? decide('link.dismiss', b, a) : decide('link.dismiss', a, b));
      await level(hub, one, two);
      await one.adapter.restore(copy);
      expect(between(await one.data(), a, b).map((l) => l.state)).toEqual(['linked']);
      await one.sync();
      const shared = await level(hub, one, two);
      expect(between(shared, a, b).map((l) => l.state)).toEqual(['dismissed']);
    }
  });

  it('an unlink made apart does not take a later Not related with it', async () => {
    const { hub, one, two, a, b } = await pairOfNotes();
    const link = await one.run(decide('link.accept', a, b));
    await level(hub, one, two);
    await one.run({ type: 'link.undo', linkId: link, was: 'linked' });
    await two.run({ type: 'link.undo', linkId: link, was: 'linked' });
    await two.run(decide('link.dismiss', a, b));
    await two.sync();
    expect(await one.sync()).toMatchObject({ ok: true, lost: 0 });
    const shared = await level(hub, one, two);
    expect(between(shared, a, b).map((l) => l.state)).toEqual(['dismissed']);
  });

  it('can be applied again from Replaced copies, which names both notes and what was decided', async () => {
    const { hub, one, two, a, b } = await pairOfNotes();
    await one.run(decide('link.accept', a, b));
    await two.run(decide('link.dismiss', b, a));
    await one.sync();
    expect(await two.sync()).toMatchObject({ ok: true, lost: 1 });
    const dispatch = (command: Command) => two.adapter.dispatch(command);
    const shown = async () => describeCopy((await two.adapter.copies()).filter((c) => c.reason === 'conflict').at(-1)!, await two.data(), dispatch).changes[0]!;
    const change = await shown();
    expect(change.name).toBe('Not related: “the second of them” and “the first of two made-up notes”');
    expect(change.text).toContain('are linked');
    expect(change.label).toBe('Apply this again');
    expect(await change.putBack!()).toMatchObject({ ok: true });
    const shared = await level(hub, one, two);
    expect(between(shared, a, b).map((l) => l.state)).toEqual(['dismissed']);
    // It stands now, so there is nothing left to apply.
    expect((await shown()).putBack).toBeUndefined();
  });
});

describe('people, switched on', () => {
  beforeEach(() => {
    travel.people = true;
  });
  afterEach(() => {
    travel.people = false;
  });

  const blank = () => blankData(NOW);
  const person = (name: string, more: Partial<Omit<Person, 'id'>> = {}): Command => ({ type: 'person.save', person: { type: 'person', tags: [], name, groups: [], private: true, ring: 'friend', facts: [], ...more } });
  const fact = (id: string, text: string) => ({ id, text, origin: 'own' as const });
  const others = (data: AppData) => data.people.filter((p) => !p.is_self);
  const names = (data: AppData) => others(data).map((p) => p.name).sort();
  const factsOf = (data: AppData, name: string) => others(data).find((p) => p.name === name)?.facts.map((f) => f.text).sort();
  const idOf = async (d: Device, name: string) => (await d.data()).people.find((p) => p.name === name)!.id;
  const sent = (hub: Hub) => JSON.stringify(hub.requests.flatMap((r) => r.push?.rows ?? []));
  // Made up, and built from pieces so that no file holds one.
  const KEY = `${'gh' + 'p_'}a1B2c3D4e5F6g7H8j9K0a1B2c3D4e5F6g7H8`;

  const devices = () => {
    const hub = server();
    return { hub, one: device(hub, { seed: blank }), two: device(hub, { seed: blank }) };
  };
  /** Two blank devices that have joined one shared copy. */
  async function joined() {
    const made = devices();
    await made.one.sync();
    await made.two.sync();
    return made;
  }

  it('reach the other device with the links from notes, and never the owner’s own card', async () => {
    const { hub, one, two } = await joined();
    await one.run(person('Ana Made-Up', { facts: [fact('f1', 'likes tea')] }));
    const id = await idOf(one, 'Ana Made-Up');
    const written = await one.run(note('saw her'));
    await one.run({ type: 'link.accept', noteId: written, to: `person:${id}`, why: 'named' });
    await level(hub, one, two);
    expect(factsOf(await two.data(), 'Ana Made-Up')).toEqual(['likes tea']);
    expect((await two.data()).noteLinks).toMatchObject([{ noteId: written, to: `person:${id}`, state: 'linked' }]);
    expect((await two.data()).mind.edges.some((e) => e.target === `person:${id}`)).toBe(true);
    expect(sent(hub)).not.toContain('is_self');
  });

  it('are sent without their keys, and stay as typed on their own device', async () => {
    const { hub, one, two } = await joined();
    await one.run(person('Ana Made-Up', { facts: [fact('f1', `door code ${KEY}`)] }));
    await level(hub, one, two);
    expect(sent(hub)).not.toContain(KEY.slice(4, 24));
    expect(factsOf(await two.data(), 'Ana Made-Up')![0]).toContain('[key removed');
    await two.run(note('something else'));
    await level(hub, two, one);
    expect(factsOf(await one.data(), 'Ana Made-Up')).toEqual([`door code ${KEY}`]);
  });

  it('with what may be a key stay on their device and are listed, and the others keep what they had', async () => {
    const { hub, one, two } = await joined();
    await one.run(person('Ana Made-Up', { facts: [fact('f1', 'likes tea')] }));
    await level(hub, one, two);
    const id = await idOf(one, 'Ana Made-Up');
    await one.run({ type: 'person.save', person: { ...(await one.data()).people.find((p) => p.id === id)!, facts: [fact('f1', 'password: Tr0ub4dor!')] } });
    expect(await one.sync()).toMatchObject({ ok: true, held: [{ c: 'people', id, why: 'key' }] });
    await two.run(note('something else'));
    await level(hub, two, one);
    expect(sent(hub)).not.toContain('Tr0ub4dor');
    expect(factsOf(await two.data(), 'Ana Made-Up')).toEqual(['likes tea']);
    expect(factsOf(await one.data(), 'Ana Made-Up')).toEqual(['password: Tr0ub4dor!']);
  });

  it('join as one when two devices already know the same person, and as two when they do not', async () => {
    const { hub, one, two } = devices();
    await one.run(person('Ana Made-Up', { groups: ['g1'], facts: [fact('f1', 'likes tea')] }));
    await two.run(person('ana made-up', { handle: 'ana', groups: ['g2'], facts: [fact('f2', 'climbs')] }));
    await two.run(person('Ben Made-Up'));
    const written = await two.run(note('saw her'));
    await two.run({ type: 'link.accept', noteId: written, to: `person:${await idOf(two, 'ana made-up')}`, why: 'named' });
    await one.sync();
    await two.sync();
    await level(hub, one, two);
    for (const data of [await one.data(), await two.data()]) {
      expect(names(data)).toEqual(['Ana Made-Up', 'Ben Made-Up']);
      expect(factsOf(data, 'Ana Made-Up')).toEqual(['climbs', 'likes tea']);
      const ana = others(data).find((p) => p.name === 'Ana Made-Up')!;
      expect([ana.handle, [...ana.groups].sort()]).toEqual(['ana', ['g1', 'g2']]);
      expect(data.noteLinks.map((l) => l.to)).toEqual([`person:${ana.id}`]);
    }
  });

  it('are not lost when both devices held their own before the switch', async () => {
    travel.people = false;
    const { hub, one, two } = await joined();
    await one.run(person('Ana Made-Up'));
    await two.run(person('Ben Made-Up'));
    await level(hub, one, two);
    travel.people = true;
    await one.run(note('one'));
    await two.run(note('two'));
    await level(hub, one, two);
    expect(names(await one.data())).toEqual(['Ana Made-Up', 'Ben Made-Up']);
    expect(names(await two.data())).toEqual(['Ana Made-Up', 'Ben Made-Up']);
  });

  it('stay on every device that had them when the switch is turned off again', async () => {
    const { hub, one, two } = await joined();
    await one.run(person('Ana Made-Up'));
    await level(hub, one, two);
    travel.people = false;
    await one.run(note('one'));
    await two.run(note('two'));
    await level(hub, one, two);
    expect(names(await one.data())).toEqual(['Ana Made-Up']);
    expect(names(await two.data())).toEqual(['Ana Made-Up']);
  });

  it('keep the later save of one person, and copy the other aside', async () => {
    const { hub, one, two } = await joined();
    await one.run(person('Ana Made-Up'));
    await level(hub, one, two);
    const [a, b] = [(await one.data()).people.find((p) => !p.is_self)!, (await two.data()).people.find((p) => !p.is_self)!];
    await one.run({ type: 'person.save', person: { ...a, facts: [fact('f1', 'earlier')] } });
    await two.run({ type: 'person.save', person: { ...b, facts: [fact('f2', 'later')] } });
    await two.sync();
    expect(await one.sync()).toMatchObject({ ok: true, lost: 1 });
    await level(hub, one, two);
    expect(factsOf(await one.data(), 'Ana Made-Up')).toEqual(['later']);
  });

  it('are removed everywhere, over an edit made elsewhere, with the links to them', async () => {
    const { hub, one, two } = await joined();
    await one.run(person('Ana Made-Up'));
    const id = await idOf(one, 'Ana Made-Up');
    const written = await one.run(note('saw her'));
    await one.run({ type: 'link.accept', noteId: written, to: `person:${id}`, why: 'named' });
    await level(hub, one, two);
    await two.run({ type: 'person.save', person: { ...(await two.data()).people.find((p) => p.id === id)!, facts: [fact('f1', 'edited')] } });
    await one.run({ type: 'person.remove', personId: id });
    await one.sync();
    await level(hub, two, one);
    for (const data of [await one.data(), await two.data()]) {
      expect(names(data)).toEqual([]);
      expect(data.noteLinks).toEqual([]);
      expect(data.mind.nodes.some((n) => n.id === `person:${id}`)).toBe(false);
    }
  });

  it('reach a hub with their fields, and not one by one past a switch that is off', async () => {
    const { hub, one } = await joined();
    await one.run(person('Ana Made-Up', { facts: [fact('f1', 'likes tea')] }));
    await one.sync();
    const read = () => {
      const answer = hub.shared.exchange({ device: 'brain-on-the-pc', epoch: null, since: 0, version: 99 }, hub.now, 'knowledge');
      return JSON.stringify(answer.state === 'ok' ? answer.rows.filter((r) => r.c === 'people' && r.v?.includes('Ana Made-Up')) : []);
    };
    expect(read()).toContain('likes tea');
    travel.people = false;
    expect(read()).not.toContain('likes tea');
  });

  it('are refused by the server with a key or as the owner’s card, and all of them while the switch is off', () => {
    const body = (v: object) => ({ device: 'device-one', epoch: null, since: 0, version: SCHEMA_VERSION, push: { seq: 0, rows: [{ c: 'people', p: 0, v: JSON.stringify(v) }] } });
    const ana = { id: 'person-1', type: 'person', tags: [], name: 'Ana Made-Up', groups: [], private: true, ring: 'friend', facts: [] };
    expect(readRequest(body(ana))).not.toBeNull();
    expect(readRequest(body({ ...ana, is_self: true }))).toBeNull();
    for (const text of [`code ${KEY}`, 'password: Tr0ub4dor!']) {
      const read = readRequest(body({ ...ana, facts: [fact('f1', text)] }));
      expect([read?.push?.rows, read?.refused]).toEqual([[], 1]);
    }
    travel.people = false;
    expect(readRequest(body(ana))).toBeNull();
  });
});

/*
 * The brain app as a hub, speaking docs/sync/hub.md to the same server the devices use. It keeps rows by list and
 * place, sends what it has not had taken, and drops what the server says it has seen.
 */
function brainApp(hub: Hub, id: string) {
  const app = {
    rows: new Map<string, WireRow>(),
    epoch: null as string | null,
    since: 0,
    version: SCHEMA_VERSION,
    places: {} as Record<string, [number, number] | null>,
    seq: 0,
    outbox: [] as { seq: number; row: WireRow }[],
    /** True loses the next answer to a push the server took. */
    deaf: false,
    send(push?: SyncRequest['push']): Extract<SyncAnswer, { state: 'ok' }> {
      const read = readRequest(plain({ device: id, epoch: app.epoch, since: app.since, version: app.version, ...(push ? { push } : {}) }));
      if (!read) throw new Error('refused');
      const answer = plain(hub.shared.exchange(read, hub.now, 'knowledge'));
      if (answer.state !== 'ok') throw new Error(answer.state);
      return answer;
    },
    pull(): void {
      for (;;) {
        const answer = app.send();
        for (const row of answer.rows) {
          if (row.v === null) app.rows.delete(`${row.c} ${row.p}`);
          else app.rows.set(`${row.c} ${row.p}`, row);
        }
        [app.epoch, app.since, app.version, app.places] = [answer.epoch, answer.cursor, answer.version, answer.places!];
        app.outbox = app.outbox.filter((w) => w.seq > answer.seen);
        if (!answer.more) return;
      }
    },
    /** A place nobody holds: newest first, one less than the smallest, its own unsent rows counted. */
    place: (c: string): number => Math.min(app.places[c]?.[0] ?? 0, ...app.outbox.filter((w) => w.row.c === c).map((w) => w.row.p)) - 1,
    write(c: string, value: object, p: number = app.place(c)): void {
      app.outbox.push({ seq: (app.seq += 1), row: { c, p, v: JSON.stringify(value) } });
    },
    push(): boolean {
      const answer = app.send({ seq: app.seq, rows: app.outbox.map((w) => w.row) });
      if (answer.applied && app.deaf) {
        app.deaf = false;
        throw new Error('lost');
      }
      if (answer.applied) {
        for (const { row } of app.outbox) app.rows.set(`${row.c} ${row.p}`, row);
        [app.since, app.outbox, app.places] = [answer.head, [], answer.places!];
      }
      return answer.applied;
    },
    /** Pull, then push. */
    round(): void {
      app.pull();
      if (app.outbox.length) expect(app.push()).toBe(true);
    },
    said: (): string[] => [...app.rows.values()].filter((r) => r.c === 'notes').flatMap((r) => (JSON.parse(r.v!).blocks as { text: string }[]).map((b) => b.text)),
  };
  return app;
}
const hubNote = (id: string, text: string) => ({ id, createdAt: NOW.toISOString(), date: '2026-03-11', source: 'text', blocks: [{ id: `${id}-1`, kind: 'original', by: 'me', text, at: NOW.toISOString() }], tags: [], links: [], handles: [] });

describe('a hub beside the devices', () => {
  const started = async () => {
    const hub = server();
    const phone = device(hub, { seed: () => blankData(NOW) });
    await phone.run(note('a note from the phone'));
    await phone.sync();
    return { hub, phone, brain: brainApp(hub, 'brain-app-01') };
  };

  it('takes a phone’s note and gives the phone its own, each once', async () => {
    const { hub, phone, brain } = await started();
    brain.round();
    expect(brain.said()).toEqual(['a note from the phone']);
    brain.write('notes', hubNote('note-brain-1', 'a note from the brain'));
    brain.round();
    const shared = await level(hub, phone);
    expect([counted(shared, 'a note from the phone'), counted(shared, 'a note from the brain')]).toEqual([1, 1]);
    expect(counted(await phone.data(), 'a note from the brain')).toBe(1);
    // The phone maps it like any other note.
    expect((await phone.data()).mind.nodes.filter((n) => n.id === 'note:note-brain-1')).toHaveLength(1);
    brain.pull();
    expect(brain.said().sort()).toEqual(['a note from the brain', 'a note from the phone']);
  });

  it('leaves one record after a lost answer, and after the same rows are pushed again', async () => {
    const { hub, phone, brain } = await started();
    brain.pull();
    brain.write('notes', hubNote('note-brain-1', 'sent twice'));
    const same = brain.outbox[0]!.row;
    brain.deaf = true;
    expect(() => brain.push()).toThrow('lost');
    // The server saw it, and says so: nothing is left to send.
    brain.pull();
    expect(brain.outbox).toEqual([]);
    // And sent again regardless, at the same place, it is still one record.
    brain.outbox.push({ seq: (brain.seq += 1), row: same });
    brain.round();
    expect(counted(await level(hub, phone), 'sent twice')).toBe(1);
  });

  it('keeps two hubs’ notes apart, and each hears the other', async () => {
    const { hub, phone, brain } = await started();
    const other = brainApp(hub, 'brain-app-02');
    brain.pull();
    other.pull();
    brain.write('notes', hubNote('note-a', 'from the first'));
    other.write('notes', hubNote('note-b', 'from the second'));
    expect(brain.push()).toBe(true);
    // Behind now: not taken, and not refused, until it has seen the first and picks another place.
    expect(other.push()).toBe(false);
    const waiting = other.outbox.splice(0);
    other.pull();
    for (const { row } of waiting) other.write('notes', JSON.parse(row.v!) as object);
    other.round();
    brain.pull();
    expect(brain.said().sort()).toEqual(['a note from the phone', 'from the first', 'from the second']);
    const shared = await level(hub, phone);
    expect([counted(shared, 'from the first'), counted(shared, 'from the second')]).toEqual([1, 1]);
  });

  it('is given no pocket record and no byte of a person, and may write none', async () => {
    const hub = server();
    const phone = device(hub);
    await phone.sync();
    const brain = brainApp(hub, 'brain-app-01');
    brain.pull();
    expect([...new Set([...brain.rows.values()].map((r) => r.c))].sort()).toEqual(['notes', 'topics']);
    expect(createSeed(NOW).people.length).toBeGreaterThan(1);
    // Not a byte of a person has reached the shared copy, so none can reach a hub.
    expect(hub.rows().filter((r) => r.c === 'people').reduce((size, r) => size + (r.v?.length ?? 0), 0)).toBe(0);
    expect(() => brain.send({ seq: 1, rows: [{ c: 'people', p: 1, v: JSON.stringify(createSeed(NOW).people[1]) }] })).toThrow('refused');
  });
});

describe('a held record changed on two devices', () => {
  const at = NOW.toISOString();
  const block = (id: string) => ({ id, kind: 'original' as const, by: 'me' as const, text: id, at });
  const note = (tags: string[], links: string[], blocks: string[]): Note => ({ id: 'note-both', createdAt: at, date: '2026-03-11', source: 'text', blocks: blocks.map(block), tags, links, handles: tags.map((t) => `@${t}`) });
  const habit = (data: AppData, history: string[]) => ({ ...data.rhythm.habits[0]!, history });
  const having = (n: Note, history: string[]): AppData => {
    const data = createSeed(NOW);
    return { ...data, notes: [n], rhythm: { ...data.rhythm, habits: [habit(data, history)] } };
  };

  it('keeps what either added, and leaves out what either removed, save blocks, which only add up', () => {
    const was = having(note(['kept', 'gone-there', 'gone-here'], ['Kept', 'Gone there', 'Gone here'], ['b1']), ['2026-03-01', '2026-03-02', '2026-03-03']);
    const theirs = having(note(['kept', 'gone-here', 'new-there'], ['Kept', 'Gone here', 'New there'], ['b1', 'b2']), ['2026-03-01', '2026-03-03', '2026-03-04']);
    const mine = having(note(['kept', 'gone-there', 'new-here'], ['Kept', 'Gone there', 'New here'], ['b3']), ['2026-03-01', '2026-03-02', '2026-03-05']);
    const paused = [['notes', 'note-both'], ['rhythm.habits', was.rhythm.habits[0]!.id]].map(([c, id]) => ({ c: c!, id: id!, size: 1, at: NOW.getTime() }));
    const { data } = rebase({ was, base: theirs, changes: [], mine, outbox: [], paused, before: was });
    const [got] = data.notes;
    expect(got!.tags).toEqual(['kept', 'new-there', 'new-here']);
    expect(got!.links).toEqual(['Kept', 'New there', 'New here']);
    expect(got!.handles).toEqual(['@kept', '@new-there', '@new-here']);
    expect(data.rhythm.habits[0]!.history).toEqual(['2026-03-01', '2026-03-04', '2026-03-05']);
    // A block is never taken away, not even one the other side no longer has.
    expect(got!.blocks.map((b) => b.id).sort()).toEqual(['b1', 'b2', 'b3']);
  });
});

describe('a row the server leaves out', () => {
  const marked = () => ({ ...blankData(NOW), notes: [{ ...hubNote('note-marked', 'made-up diary'), private: true }, hubNote('note-open', 'made-up open words')] as Note[] });

  it('is held on the device and listed, while the rest is sent, and is set aside after five tries', async () => {
    const hub = server();
    const phone = device(hub, { seed: marked });
    for (let round = 1; round <= 7; round += 1) {
      expect(await phone.sync()).toMatchObject({ ok: true });
      expect(await paused(phone)).toMatchObject([{ c: 'notes', id: 'note-marked', why: 'refused', tries: Math.min(round, 5) }]);
    }
    expect(words(hub.data())).toEqual(['made-up open words']);
    // Still the device's own, to the letter.
    expect(words(await phone.data()).sort()).toEqual(['made-up diary', 'made-up open words']);
    const sends = hub.requests.filter((r) => r.push?.rows.some((row) => row.v?.includes('note-open'))).length;
    expect(sends).toBe(1);
  });

  it('holds every one of 150 left out of one push', async () => {
    const hub = server();
    const notes = Array.from({ length: 150 }, (_, i) => ({ ...hubNote(`note-marked-${i}`, `marked ${i}`), private: true }));
    const phone = device(hub, { seed: () => ({ ...blankData(NOW), notes: [...notes, hubNote('note-open', 'made-up open words')] as Note[] }) });
    for (let round = 0; round < 2; round += 1) expect(await phone.sync()).toMatchObject({ ok: true });
    expect((await paused(phone)).map((w) => w.id).sort()).toEqual(notes.map((n) => n.id).sort());
    expect(words(hub.data())).toEqual(['made-up open words']);
    expect(words(await phone.data())).toHaveLength(151);
  });

  /** A server that gives only how many it left out, as one before the names would. */
  const unnamed = (hub: Hub): Exchange => async (request) => {
    const answer = await hub.exchange(request);
    if (answer.state !== 'ok') return answer;
    const { refusedRows: _, ...old } = answer;
    return old;
  };

  it('keeps the whole push as unsent where the server only counts them, and says so', async () => {
    const hub = server();
    const phone = device(hub, { seed: marked });
    expect(await phone.sync(unnamed(hub))).toMatchObject({ ok: true });
    const held = (await paused(phone)).filter((w) => w.c === 'notes');
    expect(held.map((w) => [w.id, w.why]).sort()).toEqual([['note-marked', 'refused'], ['note-open', 'refused']]);
    expect(words(await phone.data()).sort()).toEqual(['made-up diary', 'made-up open words']);
    // A server that names them lets the rest go.
    expect(await phone.sync()).toMatchObject({ ok: true });
    expect((await paused(phone)).filter((w) => w.c === 'notes').map((w) => w.id)).toEqual(['note-marked']);
    expect(words(hub.data())).toEqual(['made-up open words']);
  });

  it.each([['names them', false], ['only counts them', true]])('loses nothing when the answer is lost and the server %s', async (_, only) => {
    const hub = server();
    const phone = device(hub, { seed: () => blankData(NOW) });
    await phone.sync();
    await phone.run(note('made up, never to leave'));
    await phone.run(note('made up, open'));
    // Stands for a rule of the server's: the one record is left out of whatever is pushed.
    let lose = true;
    const refusing: Exchange = async (request) => {
      const rows = request.push?.rows ?? [];
      const out = rows.filter((r) => r.v?.includes('never to leave'));
      const answer = await hub.exchange(request.push ? { ...request, push: { ...request.push, rows: rows.filter((r) => !out.includes(r)) } } : request);
      if (answer.state !== 'ok') return answer;
      if (lose && answer.applied) {
        lose = false;
        throw new Error('lost');
      }
      return out.length ? { ...answer, refused: out.length, ...(only ? {} : { refusedRows: out.map((r): [string, number] => [r.c, r.p]) }) } : answer;
    };
    await expect(phone.sync(refusing)).rejects.toThrow('lost');
    for (let round = 0; round < 3; round += 1) expect(await phone.sync(refusing)).toMatchObject({ ok: true });
    expect(words(await phone.data()).sort()).toEqual(['made up, never to leave', 'made up, open']);
    expect(words(hub.data())).toEqual(['made up, open']);
    expect((await paused(phone)).map((w) => w.c)).toContain('notes');
  });
});
