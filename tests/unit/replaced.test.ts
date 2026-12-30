// The kept copies behind "Replaced copies": listed, read, put back as new changes, and dismissed with a way back.
import { describe as group, expect, it, vi } from 'vitest';
import { readBackup } from '../../src/core/backup';
import type { Command } from '../../src/core/commands';
import { DeviceAdapter } from '../../src/core/data-adapter';
import type { KeptAside } from '../../src/core/device-store';
import { describe, type Dispatch } from '../../src/core/replaced';
import type { Lost } from '../../src/core/sync';
import { MemoryStore, NOW, seed } from './helpers';

const open = (store = new MemoryStore()) => ({ store, adapter: new DeviceAdapter({ store, seed: () => seed(), small: null, now: () => NOW }) });
const kept = (reason: KeptAside['reason'], value: unknown, key = 0): KeptAside => ({ key, at: NOW.toISOString(), reason, text: typeof value === 'string' ? value : JSON.stringify(value) });
const lost = (more: Partial<Lost>): Lost => ({ at: NOW.toISOString(), reason: 'A later change from another device stands.', ...more });
const none: Dispatch = vi.fn();

group('the kept copies', () => {
  it('are listed, dismissed and kept again', async () => {
    const { store, adapter } = open();
    await adapter.load();
    await store.setAside({ at: NOW.toISOString(), reason: 'joined', text: 'one' });
    await store.setAside({ at: NOW.toISOString(), reason: 'conflict', text: 'two' });
    const [first] = await adapter.copies();
    expect(first).toMatchObject({ reason: 'joined', text: 'one' });
    await adapter.dropCopy(first!.key);
    expect((await adapter.copies()).map((c) => c.text)).toEqual(['two']);
    await adapter.keepCopy(first!);
    expect((await adapter.copies()).map((c) => c.text).sort()).toEqual(['one', 'two']);
  });

  it('say in words what a lost change was, and hide the ids', () => {
    const item = describe(kept('conflict', [lost({ command: { type: 'task.update', taskId: 'task-steel-1', patch: { title: 'My title' } } })]), seed(), none);
    expect(item).toMatchObject({ title: 'Changes replaced by another device', name: 'A change to a task', text: 'A change to a task\nMy title' });
  });

  it('put a lost change back as a new one, on the day it was made', async () => {
    const { adapter } = open();
    await adapter.load();
    const dispatch = vi.fn((command: Command) => adapter.dispatch(command));
    const changes: Command[] = [
      { type: 'task.update', taskId: 'task-steel-1', patch: { title: 'Put back' } },
      { type: 'sleep.log', hours: 6, quality: 'ok' },
    ];
    const item = describe({ ...kept('conflict', changes.map((command) => lost({ command }))), at: '2026-03-20T00:00:00.000Z' }, seed(), dispatch);
    for (const change of item.changes) expect(await change.putBack!()).toMatchObject({ ok: true });
    const { data } = await adapter.load();
    expect(data.focus.tasks.find((t) => t.id === 'task-steel-1')!.title).toBe('Put back');
    expect(dispatch.mock.calls[1]![0]).toMatchObject({ date: '2026-03-11' });
  });

  it('put a whole record back: a note with its thoughts, a task that is gone', async () => {
    const { adapter } = open();
    await adapter.load();
    const dispatch: Dispatch = (command) => adapter.dispatch(command);
    const block = (id: string, text: string, by = 'me') => ({ id, kind: id === 'a' ? 'original' : 'thought', by, text, at: NOW.toISOString() });
    const item = describe(kept('conflict', [
      lost({ list: 'notes', reason: 'Deleted on another device.', met: { id: 'note-gone', blocks: [block('a', 'First words'), block('b', 'A thought'), block('c', 'A machine’s', 'ai')] } }),
      lost({ list: 'focus.tasks', reason: 'Deleted on another device.', met: { id: 'task-gone', title: 'A task that went', projectId: 'steeldes' } }),
    ]), seed(), dispatch);
    for (const change of item.changes) await change.putBack!();
    const { data } = await adapter.load();
    expect(data.notes[0]!.blocks.map((b) => b.text)).toEqual(['First words', 'A thought']);
    expect(data.focus.tasks.map((t) => t.title)).toContain('A task that went');
  });

  it('leave what stood where a decision cannot be applied again', async () => {
    const { adapter } = open();
    const [first, second] = (await adapter.load()).data.notes;
    const pair = { noteId: first!.id, to: `note:${second!.id}`, why: 'made up' };
    expect(await adapter.dispatch({ type: 'link.dismiss', ...pair })).toMatchObject({ ok: true });
    // The new decision is refused, after the old one has been taken away.
    const dispatch: Dispatch = async (command) => (command.type === 'link.accept' ? { ok: false, error: { code: 'unavailable', message: 'Made up.' } } : adapter.dispatch(command));
    const item = describe(kept('conflict', [lost({ command: { type: 'link.accept', ...pair } })]), (await adapter.load()).data, dispatch);
    expect(await item.changes[0]!.putBack!()).toMatchObject({ ok: false });
    expect((await adapter.load()).data.noteLinks).toMatchObject([{ state: 'dismissed', ...pair }]);
  });

  it('say so where what stood cannot be put back either', async () => {
    const { adapter } = open();
    const [first, second] = (await adapter.load()).data.notes;
    const pair = { noteId: first!.id, to: `note:${second!.id}`, why: 'made up' };
    expect(await adapter.dispatch({ type: 'link.dismiss', ...pair })).toMatchObject({ ok: true });
    // Everything after the old decision is taken away is refused: the new one and the old one again.
    const dispatch: Dispatch = async (command) => (command.type === 'link.undo' ? adapter.dispatch(command) : { ok: false, error: { code: 'unavailable', message: 'Made up.' } });
    const item = describe(kept('conflict', [lost({ command: { type: 'link.accept', ...pair } })]), (await adapter.load()).data, dispatch);
    const result = await item.changes[0]!.putBack!();
    expect(result).toMatchObject({ ok: false, error: { message: expect.stringContaining('Made up.') } });
    expect(result).toMatchObject({ error: { message: expect.stringContaining('could not be put back') } });
  });

  it('list an odd copy to read, rather than fail to draw', () => {
    for (const text of ['[1]', '[null]', '[{}]']) {
      for (const reason of ['unreadable', 'conflict'] as const) {
        const item = describe(kept(reason, text), seed(), none);
        expect(item, `${reason} ${text}`).toMatchObject({ name: 'As it was', text, changes: [] });
        expect(item.unreadable).toBe(reason === 'unreadable' ? text : undefined);
      }
    }
  });

  it('read a copy from before notes had blocks', () => {
    const old = seed();
    const notes = old.notes.map(({ blocks, ...note }) => ({ ...note, own: blocks[0]!.text, thoughts: [] }));
    const item = describe(kept('upgraded', { version: 2, data: { ...old, notes } }), null, none);
    expect(item).toMatchObject({ name: 'Everything that was here', restore: expect.any(String) });
  });

  it('offer the restore for a whole copy, and the file for what could not be read', () => {
    const whole = describe(kept('replaced', { version: 8, savedAt: NOW.toISOString(), data: seed() }), null, none);
    expect(whole).toMatchObject({ title: 'Before a restore', restore: expect.any(String) });
    expect(whole.text).toContain(seed().focus.tasks[0]!.title);
    // The upgrade takes the sample out of what a restore brings back, but not out of what is shown here.
    const edited = seed();
    edited.notes[0]!.blocks[0]!.text = 'My own words in a sample note';
    const before = describe(kept('upgraded', { version: 9, data: edited }), null, none);
    expect(before.text).toContain('My own words in a sample note');
    expect(before.data!.notes).toHaveLength(edited.notes.length);
    const broken = describe(kept('unreadable', 'not json at all'), null, none);
    expect(broken).toMatchObject({ title: 'Saved data that could not be read', unreadable: 'not json at all', text: 'not json at all' });
    expect(broken.restore).toBeUndefined();
  });

  it('say when restoring one would leave something of it out', () => {
    const sample = seed();
    const before = describe(kept('upgraded', { version: 9, data: sample }), seed(), none);
    expect(before.loses).toBe(true);
    // Made since the sample left, or holding none of it: a restore brings everything back.
    expect(describe(kept('replaced', { version: 10, data: sample }), seed(), none).loses).toBe(false);
    const own = { ...sample, core: { ...sample.core, devices: [], vault: [], telemetry: [] } };
    expect(describe(kept('upgraded', { version: 9, data: own }), seed(), none).loses).toBe(false);
    expect(readBackup(JSON.stringify({ version: 9, data: sample }))).toMatchObject({ ok: true, loses: true });
    expect(readBackup(JSON.stringify({ version: 10, data: sample }))).toMatchObject({ ok: true, loses: false });
  });
});
