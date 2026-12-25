import { describe, expect, it, vi } from 'vitest';
import { isAppData, LocalMockAdapter, peekTheme, SCHEMA_VERSION, STORAGE_KEY } from '../../src/core/data-adapter';
import type { AppData, Habit } from '../../src/core/types';
import { MemoryStorage, NOW, seed } from './helpers';

const open = (storage: MemoryStorage | null) => new LocalMockAdapter({ seed, storage, now: () => NOW });
const note = (text: string) => ({ type: 'note.capture', text, source: 'text' }) as const;

describe('LocalMockAdapter', () => {
  it('seeds an empty store and keeps changes across a reload', async () => {
    const storage = new MemoryStorage();
    const first = open(storage);
    expect((await first.load()).status).toEqual({ state: 'ok' });
    await first.dispatch(note('kept'));
    expect(JSON.parse(storage.getItem(STORAGE_KEY) ?? '')).toMatchObject({ version: SCHEMA_VERSION });
    expect((await open(storage).load()).data.notes[0]?.own).toBe('kept');
  });

  it.each([
    ['unparseable text', '{not json'],
    ['another shape', JSON.stringify({ version: SCHEMA_VERSION, data: { notes: 'no' } })],
    ['a newer schema', JSON.stringify({ version: SCHEMA_VERSION + 1, data: seed() })],
  ])('copies %s aside before loading the sample', async (_, raw) => {
    const storage = new MemoryStorage();
    storage.setItem(STORAGE_KEY, raw);
    const state = await open(storage).load();
    expect(state.status).toEqual({ state: 'recovered', backupKey: `${STORAGE_KEY}:backup` });
    expect(storage.getItem(`${STORAGE_KEY}:backup`)).toBe(raw);
    expect(state.data.people).toHaveLength(15);
  });

  it('never overwrites damaged data before a copy of it is saved', async () => {
    const storage = new MemoryStorage();
    storage.setItem(STORAGE_KEY, '{not json');
    storage.quota = true;
    const adapter = open(storage);
    expect((await adapter.load()).status).toEqual({ state: 'volatile', reason: 'quota' });
    await adapter.dispatch(note('still in memory'));
    expect(storage.getItem(STORAGE_KEY)).toBe('{not json');
    storage.quota = false;
    await adapter.dispatch(note('room again'));
    expect(storage.getItem(`${STORAGE_KEY}:backup`)).toBe('{not json');
    expect((await open(storage).load()).data.notes.map((n) => n.own)).toContain('still in memory');
  });

  it('keeps the first backup when a second value is damaged', async () => {
    const storage = new MemoryStorage();
    storage.setItem(STORAGE_KEY, 'first damage');
    await open(storage).load();
    storage.setItem(STORAGE_KEY, 'second damage');
    expect((await open(storage).load()).status).toEqual({ state: 'recovered', backupKey: `${STORAGE_KEY}:backup:2` });
    expect(storage.getItem(`${STORAGE_KEY}:backup`)).toBe('first damage');
    expect(storage.getItem(`${STORAGE_KEY}:backup:2`)).toBe('second damage');
  });

  it('copies aside an unreadable value another tab saved before writing over it', async () => {
    const storage = new MemoryStorage();
    const adapter = open(storage);
    await adapter.load();
    const newer = JSON.stringify({ version: SCHEMA_VERSION + 1, data: seed() });
    storage.setItem(STORAGE_KEY, newer);
    await adapter.dispatch(note('from the older tab'));
    expect(storage.getItem(`${STORAGE_KEY}:backup`)).toBe(newer);
    expect((await open(storage).load()).data.notes[0]?.own).toBe('from the older tab');
  });

  it('keeps both sides when another tab saves while this one has unsaved changes', async () => {
    const storage = new MemoryStorage();
    const adapter = open(storage);
    await adapter.load();
    storage.quota = true;
    await adapter.dispatch(note('unsaved here'));
    storage.quota = false;
    await open(storage).dispatch(note('saved there'));
    const theirs = storage.getItem(STORAGE_KEY);
    await adapter.dispatch(note('next'));
    expect(storage.getItem(`${STORAGE_KEY}:backup`)).toBe(theirs);
    expect((await open(storage).load()).data.notes.slice(0, 2).map((n) => n.own)).toEqual(['next', 'unsaved here']);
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

  it('accepts what its own commands save', async () => {
    const adapter = open(new MemoryStorage());
    await adapter.dispatch(note('a #tag @ana [[Price sheet]]'));
    await adapter.dispatch({ type: 'workout.complete', sessionType: 'run', title: 'Run', sets: [], durationMin: 30 });
    await adapter.dispatch({ type: 'task.remove', taskId: 'task-steel-1' });
    await adapter.dispatch({ type: 'agents.setAccess', write: true });
    expect(isAppData(JSON.parse(JSON.stringify((await adapter.load()).data)))).toBe(true);
  });

  it('keeps working in memory when storage is full, says so, and recovers', async () => {
    const storage = new MemoryStorage();
    const adapter = open(storage);
    await adapter.load();
    const seen = vi.fn();
    adapter.subscribe(seen);
    storage.quota = true;
    expect(await adapter.dispatch(note('unsaved'))).toMatchObject({ ok: true });
    expect(seen.mock.lastCall?.[0]).toMatchObject({ status: { state: 'volatile', reason: 'quota' } });
    expect((await adapter.load()).data.notes[0]?.own).toBe('unsaved');
    storage.quota = false;
    await adapter.dispatch(note('saved again'));
    expect((await adapter.load()).status).toEqual({ state: 'ok' });
    expect((await open(storage).load()).data.notes.map((n) => n.own)).toContain('unsaved');
  });

  it('runs without storage at all', async () => {
    const adapter = open(null);
    expect((await adapter.load()).status).toEqual({ state: 'volatile', reason: 'unavailable' });
    expect(await adapter.dispatch(note('x'))).toMatchObject({ ok: true });
  });

  it('tells subscribers about each change and its events, until they leave', async () => {
    const adapter = open(new MemoryStorage());
    const seen = vi.fn();
    const leave = adapter.subscribe(seen);
    const result = await adapter.dispatch(note('hello'));
    expect(result).toMatchObject({ ok: true, events: [{ kind: 'note.captured' }] });
    expect(seen.mock.lastCall?.[1]).toHaveLength(1);
    leave();
    const calls = seen.mock.calls.length;
    await adapter.dispatch(note('again'));
    expect(seen).toHaveBeenCalledTimes(calls);
  });

  it('returns a refused command without saving or telling anyone', async () => {
    const storage = new MemoryStorage();
    const adapter = open(storage);
    await adapter.dispatch({ type: 'task.add', projectId: 'kawing', title: 'Fourth' });
    const saved = storage.getItem(STORAGE_KEY);
    const seen = vi.fn();
    adapter.subscribe(seen);
    expect(await adapter.dispatch({ type: 'task.add', projectId: 'kawing', title: 'Fifth' })).toMatchObject({ ok: false, error: { code: 'task_limit' } });
    expect(storage.getItem(STORAGE_KEY)).toBe(saved);
    expect(seen).not.toHaveBeenCalled();
  });

  it('builds on what another tab saved instead of overwriting it', async () => {
    const storage = new MemoryStorage();
    const one = open(storage);
    const two = open(storage);
    await one.load();
    await two.load();
    await one.dispatch(note('from one'));
    await two.dispatch(note('from two'));
    expect((await two.load()).data.notes.slice(0, 2).map((n) => n.own)).toEqual(['from two', 'from one']);
  });

  it('keeps every change when commands arrive together', async () => {
    const adapter = open(new MemoryStorage());
    await Promise.all(['a', 'b', 'c'].map((t) => adapter.dispatch(note(t))));
    expect((await adapter.load()).data.notes.slice(0, 3).map((n) => n.own)).toEqual(['c', 'b', 'a']);
  });

  it('resets to the sample', async () => {
    const storage = new MemoryStorage();
    const adapter = open(storage);
    await adapter.dispatch(note('gone'));
    await adapter.reset();
    expect((await adapter.load()).data.notes.map((n) => n.own)).not.toContain('gone');
  });

  it('reads the saved theme before the app starts', async () => {
    const storage = new MemoryStorage();
    expect(peekTheme(storage)).toBe('system');
    await open(storage).dispatch({ type: 'settings.update', patch: { theme: 'light' } });
    expect(peekTheme(storage)).toBe('light');
  });
});
