import { describe, expect, it, vi } from 'vitest';
import { lead } from '../../src/core/notes';
import { DeviceAdapter, isAppData, LEGACY_KEY, peekTheme, SCHEMA_VERSION } from '../../src/core/data-adapter';
import { createSeed } from '../../src/core/seed-data';
import type { AppData, Habit, Note } from '../../src/core/types';
import { apply, MemoryStorage, MemoryStore, NOW, seed } from './helpers';

const open = (store: MemoryStore, small: MemoryStorage | null = null, now = () => NOW) => new DeviceAdapter({ store, seed, small, now });
const note = (text: string) => ({ type: 'note.capture', text, source: 'text' }) as const;
const own = (data: AppData, count = 2) => data.notes.slice(0, count).map((n) => lead(n).text);
const plain = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

describe('saving on the device', () => {
  it('seeds an empty database and keeps changes across a reload', async () => {
    const store = new MemoryStore();
    const first = open(store);
    expect((await first.load()).status).toEqual({ state: 'ok' });
    await first.dispatch(note('kept'));
    expect(store.now).toMatchObject({ version: SCHEMA_VERSION });
    const again = await open(store).load();
    expect(own(again.data, 1)).toEqual(['kept']);
    expect(plain(again.data)).toEqual(plain((await first.load()).data));
  });

  it('writes only what a change touched, however much is saved', async () => {
    const store = new MemoryStore();
    let data = seed();
    for (let i = 0; i < 300; i += 1) data = apply(data, note(`note ${i}`));
    const adapter = new DeviceAdapter({ store, seed: () => data, small: null, now: () => NOW });
    await adapter.load();
    expect(store.wrote.at(-1)).toBeGreaterThan(600);
    await adapter.dispatch(note('one more'));
    // The note, its place in Mind with the link to it, its event, and at most the habit it ticks.
    expect(store.wrote.at(-1)).toBeLessThanOrEqual(6);
    await adapter.dispatch({ type: 'settings.update', patch: { heatIndexC: 30 } });
    expect(store.wrote.at(-1)).toBe(1);
  });

  it('keeps the order of every list through edits, removals and additions', async () => {
    const store = new MemoryStore();
    const adapter = open(store);
    await adapter.dispatch(note('a'));
    await adapter.dispatch({ type: 'sleep.log', hours: 7, quality: 'ok', date: '2026-01-05' });
    await adapter.dispatch({ type: 'task.remove', taskId: 'task-steel-1' });
    await adapter.dispatch({ type: 'sleep.log', hours: 6, quality: 'ok', date: '2026-01-06' });
    await adapter.dispatch({ type: 'sleep.log', hours: 9, quality: 'ok', date: '2026-01-05' });
    await adapter.dispatch({ type: 'workout.complete', sessionType: 'run', title: 'Run', sets: [], durationMin: 30 });
    await adapter.dispatch(note('b'));
    expect(plain((await open(store).load()).data)).toEqual(plain((await adapter.load()).data));
  });

  it('accepts what its own commands save', async () => {
    const adapter = open(new MemoryStore());
    await adapter.dispatch(note('a #tag @ana [[Price sheet]]'));
    await adapter.dispatch({ type: 'agents.setAccess', write: true });
    expect(isAppData(plain((await adapter.load()).data))).toBe(true);
  });

  it('returns a refused command without saving or telling anyone', async () => {
    const store = new MemoryStore();
    const adapter = open(store);
    await adapter.dispatch({ type: 'task.add', projectId: 'kawing', title: 'Fourth' });
    const { rev } = store.now!;
    const seen = vi.fn();
    adapter.subscribe(seen);
    expect(await adapter.dispatch({ type: 'task.add', projectId: 'kawing', title: 'Fifth' })).toMatchObject({ ok: false, error: { code: 'task_limit' } });
    expect(store.now!.rev).toBe(rev);
    expect(seen).not.toHaveBeenCalled();
  });

  it('keeps every change when commands arrive together', async () => {
    const adapter = open(new MemoryStore());
    await Promise.all(['a', 'b', 'c'].map((t) => adapter.dispatch(note(t))));
    expect(own((await adapter.load()).data, 3)).toEqual(['c', 'b', 'a']);
  });

  it('tells subscribers about each change and its events, until they leave', async () => {
    const adapter = open(new MemoryStore());
    const seen = vi.fn();
    const leave = adapter.subscribe(seen);
    expect(await adapter.dispatch(note('hello'))).toMatchObject({ ok: true, events: [{ kind: 'note.captured' }] });
    expect(seen.mock.lastCall?.[1]).toHaveLength(1);
    leave();
    const calls = seen.mock.calls.length;
    await adapter.dispatch(note('again'));
    expect(seen).toHaveBeenCalledTimes(calls);
  });

  it('resets to the sample, for good', async () => {
    const store = new MemoryStore();
    const adapter = open(store);
    await adapter.dispatch(note('gone'));
    await adapter.reset();
    expect(own((await open(store).load()).data, 20)).not.toContain('gone');
  });
});

describe('moving in what was saved before the database', () => {
  const before = (change: (data: AppData) => AppData = (d) => d) => JSON.stringify({ version: SCHEMA_VERSION, data: change(seed()) });

  it('moves everything once and leaves the old copy where it is', async () => {
    const small = new MemoryStorage();
    const raw = before((d) => apply(d, note('from before')));
    small.setItem(LEGACY_KEY, raw);
    const store = new MemoryStore();
    const adapter = open(store, small);
    const { data, status } = await adapter.load();
    expect(status).toEqual({ state: 'ok' });
    expect(plain(data)).toEqual(JSON.parse(raw).data);
    expect(small.getItem(LEGACY_KEY)).toBe(raw);
    expect(store.now?.version).toBe(SCHEMA_VERSION);

    // The old copy is never read again, a reset included.
    await adapter.reset();
    expect(own((await open(store, small).load()).data)).not.toContain('from before');
  });

  it('starts over when it was interrupted halfway', async () => {
    const small = new MemoryStorage();
    small.setItem(LEGACY_KEY, before((d) => apply(d, note('from before'))));
    const store = new MemoryStore();
    store.rows.set('notes|0', { c: 'notes', p: 0, v: { half: true } });
    store.now = { version: 0, rev: 1 };
    expect(own((await open(store, small).load()).data, 1)).toEqual(['from before']);
    expect(own((await open(store).load()).data, 1)).toEqual(['from before']);
  });

  it('does not count a move that reads back differently', async () => {
    const small = new MemoryStorage();
    small.setItem(LEGACY_KEY, before((d) => apply(d, note('from before'))));
    const store = new MemoryStore();
    const read = store.read.bind(store);
    store.read = async () => { const held = await read(); return { ...held, rows: held.rows.slice(1) }; };
    const state = await open(store, small).load();
    expect(state.status.state).toBe('volatile');
    expect(own(state.data, 1)).toEqual(['from before']);
    expect(store.now?.version).toBe(0);
    store.read = read;
    expect((await open(store, small).load()).status).toEqual({ state: 'ok' });
  });

  it('settles when two tabs move in at once', async () => {
    const small = new MemoryStorage();
    small.setItem(LEGACY_KEY, before((d) => apply(d, note('from before'))));
    const store = new MemoryStore();
    const [one, two] = [open(store, small), open(store, small)];
    await Promise.all([one.load(), two.load()]);
    await Promise.all([one.dispatch(note('one')), two.dispatch(note('two'))]);
    const notes = own((await open(store).load()).data, 3);
    expect(notes.sort()).toEqual(['from before', 'one', 'two']);
  });

  it('copies an unreadable old value aside and says so', async () => {
    const small = new MemoryStorage();
    small.setItem(LEGACY_KEY, '{not json');
    const store = new MemoryStore();
    const state = await open(store, small).load();
    expect(state.status).toEqual({ state: 'recovered' });
    expect(store.asides).toMatchObject([{ reason: 'unreadable', text: '{not json' }]);
    expect(state.data.people).toHaveLength(15);
  });
});

describe('data that cannot be used as it is', () => {
  it('copies damaged data aside before loading the sample', async () => {
    const store = new MemoryStore();
    const adapter = open(store);
    await adapter.dispatch(note('mine'));
    const key = [...store.rows].find(([, r]) => r.c === 'notes' && lead(r.v as Note).text === 'mine')![0];
    store.rows.set('settings|0', { c: 'settings', p: 0, v: 'broken' });
    expect(store.rows.has(key)).toBe(true);
    expect((await open(store).load()).status).toEqual({ state: 'recovered' });
    expect(store.asides[0]).toMatchObject({ reason: 'unreadable' });
    expect(store.asides[0]!.text).toContain('mine');
    // It can still be had after the app was opened again, when nothing on screen says so any more.
    const again = open(store);
    expect((await again.load()).status).toEqual({ state: 'ok' });
    expect(await again.damaged()).toContain('mine');
    expect(await open(new MemoryStore()).damaged()).toBeNull();
  });

  it('never writes over data from a newer version', async () => {
    const store = new MemoryStore();
    await open(store).dispatch(note('from the future'));
    store.now = { version: SCHEMA_VERSION + 1, rev: store.now!.rev };
    const rows = new Map(store.rows);
    const adapter = open(store);
    expect((await adapter.load()).status).toEqual({ state: 'volatile', reason: 'newer' });
    await adapter.dispatch(note('here'));
    expect(store.rows).toEqual(rows);
    expect((await adapter.load()).status).toEqual({ state: 'volatile', reason: 'newer' });
  });

  it.each([
    ['a habit without its history', (d: AppData) => { delete (d.rhythm.habits[0] as Partial<Habit>).history; }],
    ['a note whose tags are not a list', (d: AppData) => { (d.notes[0] as { tags: unknown }).tags = 'cele'; }],
    ['a row that is not an object', (d: AppData) => { (d.mind.nodes as unknown[]).push(null); }],
    ['settings without a rest time', (d: AppData) => { delete (d.settings as Partial<AppData['settings']>).restSeconds; }],
  ])('treats %s as damaged', (_, damage) => {
    const data = seed();
    damage(data);
    expect(isAppData(data)).toBe(false);
  });
});

describe('when nothing can be saved', () => {
  it('keeps working in memory, says so, and saves it all once there is room', async () => {
    const store = new MemoryStore();
    const adapter = open(store);
    await adapter.load();
    const seen = vi.fn();
    adapter.subscribe(seen);
    store.quota = true;
    expect(await adapter.dispatch(note('unsaved'))).toMatchObject({ ok: true });
    expect(seen.mock.lastCall?.[0]).toMatchObject({ status: { state: 'volatile', reason: 'quota' } });
    expect(own((await adapter.load()).data, 1)).toEqual(['unsaved']);
    store.quota = false;
    await adapter.dispatch(note('saved again'));
    expect((await adapter.load()).status).toEqual({ state: 'ok' });
    expect(own((await open(store).load()).data)).toEqual(['saved again', 'unsaved']);
  });

  it('shows what was saved before when there is no database at all', async () => {
    const store = new MemoryStore();
    store.broken = true;
    const small = new MemoryStorage();
    small.setItem(LEGACY_KEY, JSON.stringify({ version: SCHEMA_VERSION, data: apply(seed(), note('from before')) }));
    const adapter = open(store, small);
    const state = await adapter.load();
    expect(state.status).toEqual({ state: 'volatile', reason: 'unavailable' });
    expect(own(state.data, 1)).toEqual(['from before']);
    expect(await adapter.dispatch(note('x'))).toMatchObject({ ok: true });
  });
});

describe('two tabs', () => {
  it('builds on what the other one saved instead of overwriting it', async () => {
    const store = new MemoryStore();
    const [one, two] = [open(store), open(store)];
    await one.load();
    await two.load();
    await one.dispatch(note('from one'));
    await two.dispatch(note('from two'));
    expect(own((await two.load()).data)).toEqual(['from two', 'from one']);
  });

  it('shows what the other one saved', async () => {
    const store = new MemoryStore();
    const [one, two] = [open(store), open(store)];
    await one.load();
    await two.load();
    const seen = vi.fn();
    one.subscribe(seen);
    await two.dispatch(note('from two'));
    store.tell();
    expect(own((await one.load()).data, 1)).toEqual(['from two']);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('brings unsaved changes and the other tab together, with the ids already handed out', async () => {
    const store = new MemoryStore();
    const [one, two] = [open(store), open(store)];
    await one.load();
    store.quota = true;
    const unsaved = await one.dispatch(note('unsaved here'));
    store.quota = false;
    await two.dispatch(note('saved there'));
    await one.dispatch(note('next'));
    const { data } = await open(store).load();
    expect(own(data, 3)).toEqual(['next', 'unsaved here', 'saved there']);
    expect(data.notes[1]!.id).toBe(unsaved.ok && unsaved.id);
  });

  it('does not drop a change that no longer fits without a copy', async () => {
    const store = new MemoryStore();
    const [one, two] = [open(store), open(store)];
    await one.load();
    store.quota = true;
    await one.dispatch({ type: 'task.add', projectId: 'kawing', title: 'Fourth, here' });
    store.quota = false;
    await two.dispatch({ type: 'task.add', projectId: 'kawing', title: 'Fourth, there' });
    await one.dispatch(note('next'));
    expect(store.asides).toMatchObject([{ reason: 'conflict' }]);
    expect(store.asides[0]!.text).toContain('Fourth, here');
  });
});

describe('the saved theme', () => {
  it('is read before the app starts, from before the database too', async () => {
    const small = new MemoryStorage();
    expect(peekTheme(small)).toBe('system');
    small.setItem(LEGACY_KEY, JSON.stringify({ version: SCHEMA_VERSION, data: { ...createSeed(NOW), settings: { ...createSeed(NOW).settings, theme: 'dark' } } }));
    expect(peekTheme(small)).toBe('dark');
    await open(new MemoryStore(), small).dispatch({ type: 'settings.update', patch: { theme: 'light' } });
    expect(peekTheme(small)).toBe('light');
  });
});
