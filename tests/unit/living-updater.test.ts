import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeviceAdapter } from '../../src/core/data-adapter';
import type { AppData } from '../../src/core/types';
import { askUpdate, getStatus } from '../../src/living/engine';
import { createUpdater, PAGE_MS, QUIET_MS, type Deps } from '../../src/living/updater';
import type { ReviseAnswer, ReviseRequest } from '../../src/living/wire';
import { MemoryStorage, MemoryStore, seed } from './helpers';

// Made up: nothing in the sample data says "zanzibar".
const ADD: ReviseAnswer = { state: 'done', careful: false, steps: [] };

beforeEach(() => void vi.useFakeTimers({ now: new Date(2026, 11, 27, 12) }));
afterEach(() => void vi.useRealTimers());

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

async function setup(more: Partial<Deps> = {}) {
  const adapter = new DeviceAdapter({ store: new MemoryStore(), seed: (now) => seed(now), small: new MemoryStorage() });
  let data: AppData = (await adapter.load()).data;
  adapter.subscribe((state) => (data = state.data));
  const sent: ReviseRequest[] = [];
  const net = { online: true, answer: ADD as Awaited<ReturnType<Deps['send']>> };
  await adapter.dispatch({ type: 'living.create', kind: 'topic', title: 'Zanzibar' });
  const deps: Deps = {
    data: () => data,
    dispatch: (command) => adapter.dispatch(command),
    subscribe: (listener) => adapter.subscribe(listener),
    send: async (request) => {
      sent.push(request);
      return net.answer;
    },
    online: () => net.online,
    alone: (work) => work(),
    ...more,
  };
  const updater = createUpdater(deps);
  const write = (text: string) => adapter.dispatch({ type: 'note.capture', text, source: 'text' });
  return { adapter, updater, deps, sent, net, write, data: () => data };
}

describe('the updater', () => {
  it('waits until things are quiet, and makes one update of ten quick changes', async () => {
    const { sent, write, updater } = await setup();
    await wait(QUIET_MS);
    expect(sent).toHaveLength(0);
    for (let i = 0; i < 10; i += 1) {
      await write(`zanzibar item ${i}`);
      await wait(1000);
    }
    expect(sent).toHaveLength(0);
    await wait(PAGE_MS);
    // Ten new passages, so ten requests, but in one update of the page.
    expect(sent.map((r) => r.new.text).sort()).toEqual(Array.from({ length: 10 }, (_, i) => `zanzibar item ${i}`).sort());
    const after = sent.length;
    await wait(60 * PAGE_MS);
    expect(sent).toHaveLength(after);
    updater.stop();
  });

  it('reads once after a reload, and never loops when nothing changed or nothing works', async () => {
    const first = await setup();
    await first.write('zanzibar plan');
    first.updater.stop();
    for (const state of ['busy', 'failed', 'off'] as const) {
      const sent: ReviseRequest[] = [];
      const updater = createUpdater({ ...first.deps, send: async (request) => (sent.push(request), { state }) });
      await wait(QUIET_MS);
      await wait(100 * PAGE_MS);
      expect([sent.length, getStatus().problem]).toEqual([1, state]);
      updater.stop();
    }
  });

  it('does the offline turn without a connection, and reads when it is back', async () => {
    const { sent, net, write, updater, data } = await setup();
    net.online = false;
    await write('Decision: zanzibar stays');
    await wait(PAGE_MS);
    expect([sent.length, getStatus().problem]).toEqual([0, 'offline']);
    expect(data().living.lines.map((l) => l.text)).toEqual(['Decision: zanzibar stays']);
    net.online = true;
    updater.wake();
    await wait(PAGE_MS);
    expect([sent.length, getStatus().problem]).toEqual([1, undefined]);
    updater.stop();
  });

  it('leaves the rest unread when the day is full, and asks nothing more until it is over or Earl asks', async () => {
    const { sent, net, write, updater, data } = await setup();
    net.answer = { state: 'full' };
    await write('zanzibar one');
    await write('zanzibar two');
    await wait(PAGE_MS);
    await write('zanzibar three');
    await wait(PAGE_MS);
    expect([sent.length, getStatus().problem, data().living.pages[0]!.read]).toEqual([1, 'full', []]);
    net.answer = ADD;
    askUpdate(data().living.pages[0]!.id);
    await wait(0);
    expect([sent.length, data().living.pages[0]!.read.length]).toEqual([4, 3]);
    updater.stop();
  });

  it('keeps what was done when it stops half-way', async () => {
    let calls = 0;
    const { write, updater, data } = await setup({ send: async () => ((calls += 1) > 1 ? { state: 'full' } : ADD) });
    await write('zanzibar one');
    await write('zanzibar two');
    await wait(PAGE_MS);
    expect(data().living.pages[0]!.read).toHaveLength(1);
    updater.stop();
  });

  it('runs in one tab at a time, so that no passage is sent twice', async () => {
    let held = Promise.resolve();
    const alone: Deps['alone'] = (work) => (held = held.then(work, work));
    const one = await setup({ alone });
    const sent: ReviseRequest[] = [];
    const other = createUpdater({ ...one.deps, send: async (request) => (sent.push(request), ADD) });
    await one.write('zanzibar one');
    await wait(PAGE_MS);
    expect(one.sent.length + sent.length).toBe(1);
    one.updater.stop();
    other.stop();
  });

  it('starts nothing for Earl\u2019s own changes to a page, and puts no private note in a request', async () => {
    const { sent, write, updater, data, adapter } = await setup();
    await write('zanzibar secret rate 4,321');
    await adapter.dispatch({ type: 'note.setPrivate', noteId: data().notes[0]!.id, private: true });
    await write('zanzibar meeting');
    await wait(PAGE_MS);
    expect(sent.map((r) => r.new.text)).toEqual(['zanzibar meeting']);
    expect(JSON.stringify(sent)).not.toContain('4,321');
    await adapter.dispatch({ type: 'living.seen', pageId: data().living.pages[0]!.id });
    await wait(10 * PAGE_MS);
    expect(sent).toHaveLength(1);
    updater.stop();
  });
});
