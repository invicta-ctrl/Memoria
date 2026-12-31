// The connection's timing and states: a real DeviceAdapter, a fake fetch that answers with the object's own handler
// over a real Shared, a fake socket and a fake clock.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Command } from '../../src/core/commands';
import { DeviceAdapter } from '../../src/core/data-adapter';
import { createSeed } from '../fixtures/sample';
import { round } from '../../src/core/sync';
import { setSync, SYNC_KEY, syncChosen } from '../../src/core/sync-choice';
import { startSync, syncStatus } from '../../src/core/sync-client';
import { serveExchange, SESSION_HEADER, Shared } from '../../worker/sync';
import { MemoryStorage, MemoryStore, NOW, sqlite } from './helpers';

const MINUTE = 60_000;
// Imported this way because the app's type check does not know Node's modules.
const { setImmediate: turn } = await vi.importActual<{ setImmediate: (done: () => void) => void }>('node:timers');
/** Real turns of the loop, so that reading bodies and loading modules finish while the clock stands still. */
const settle = async () => {
  for (let i = 0; i < 40; i += 1) await new Promise<void>((done) => turn(done));
};
const pass = async (ms: number) => {
  await settle();
  await vi.advanceTimersByTimeAsync(ms);
  await settle();
};

class Socket {
  static all: Socket[] = [];
  static live = () => Socket.all.filter((s) => s.readyState !== 3);
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  constructor(readonly url: URL) { Socket.all.push(this); }
  open() { this.readyState = 1; this.onopen?.(); }
  send(data: string) { this.sent.push(data); }
  say(data: string) { this.onmessage?.({ data }); }
  close() { this.readyState = 3; }
  drop(code = 1006) { this.readyState = 3; this.onclose?.({ code }); }
}

type Reply = 'serve' | 'offline' | 'redirect' | number;

function world() {
  const shared = new Shared(sqlite(), 'epoch-one');
  const store = new MemoryStore();
  const adapter = new DeviceAdapter({ store, seed: createSeed, small: null });
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const browser = { onLine: true, locks: undefined as unknown, serviceWorker: { getRegistration: vi.fn(async () => ({ update: vi.fn(async () => undefined) })) } };
  const self = {
    shared,
    adapter,
    store,
    page,
    browser,
    window: new EventTarget(),
    /** How the next requests are answered. */
    reply: 'serve' as Reply,
    /** When set, a request waits for it before the server sees it. */
    gate: null as Promise<void> | null,
    /** The same, after the server has answered. */
    after: null as Promise<void> | null,
    obeysAbort: true,
    /** A request that never answers: 'before' the server sees it, or 'after' it has taken what was sent. */
    hangs: null as 'before' | 'after' | null,
    requests: [] as { body: string; keepalive: boolean }[],
    flying: 0,
    most: 0,
    async fetch(_: string, init: RequestInit): Promise<unknown> {
      self.requests.push({ body: init.body as string, keepalive: Boolean(init.keepalive) });
      self.flying += 1;
      self.most = Math.max(self.most, self.flying);
      try {
        const aborted = () => {
          if (self.obeysAbort && init.signal?.aborted) throw new DOMException('aborted', 'AbortError');
        };
        // As a browser's fetch: nothing comes until it is given up.
        const never = () => new Promise<never>((_, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
        if (self.hangs === 'before') await never();
        await self.gate;
        aborted();
        if (self.reply === 'offline') throw new TypeError('Failed to fetch');
        if (self.reply === 'redirect') return { type: 'opaqueredirect', status: 0, ok: false };
        if (self.reply !== 'serve') return new Response('{}', { status: self.reply });
        const request = new Request('https://memoria.test/api/sync', { method: 'POST', body: init.body as string, headers: { [SESSION_HEADER]: 'session' } });
        const response = await serveExchange(request, { scopeOf: () => 'pocket', shared: self.shared, taken: () => undefined });
        await self.after;
        if (self.hangs === 'after') await never();
        aborted();
        return response;
      } finally {
        self.flying -= 1;
      }
    },
    show(visibility: 'visible' | 'hidden') {
      page.visibilityState = visibility;
      page.dispatchEvent(new Event('visibilitychange'));
    },
    online(on: boolean) {
      browser.onLine = on;
      self.window.dispatchEvent(new Event(on ? 'online' : 'offline'));
    },
    async run(command: Command) {
      const result = await adapter.dispatch(command);
      if (!result.ok) throw new Error(result.error.message);
      return result.id!;
    },
    note: (text: string) => self.run({ type: 'note.capture', text, source: 'text' }),
    /** Another of the owner's devices, synced by hand. */
    other() {
      const device = new DeviceAdapter({ store: new MemoryStore(), seed: createSeed, small: null });
      return { adapter: device, sync: () => round(device.sync, async (request) => structuredClone(self.shared.exchange(request))) };
    },
    notes: () => self.shared.exchange({ device: 'looking-on', epoch: null, since: 0, version: 99 }) as { rows: { c: string; v: string | null }[] },
    has: (text: string) => self.notes().rows.some((r) => r.c === 'notes' && r.v?.includes(text)),
  };
  return self;
}
type World = ReturnType<typeof world>;

let stop: (() => void) | null = null;

async function start(prepare?: (w: World) => void) {
  const w = world();
  prepare?.(w);
  vi.stubGlobal('document', w.page);
  vi.stubGlobal('window', w.window);
  vi.stubGlobal('navigator', w.browser);
  vi.stubGlobal('location', new URL('https://memoria.test/'));
  vi.stubGlobal('WebSocket', Socket);
  vi.stubGlobal('fetch', w.fetch);
  await w.adapter.load();
  stop = startSync(w.adapter);
  await settle();
  return w;
}

/** A promise to hold a request with, and how to let it go. */
const held = () => {
  let release!: () => void;
  return { promise: new Promise<void>((done) => { release = done; }), release: () => release() };
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'], now: NOW });
  vi.stubGlobal('localStorage', new MemoryStorage());
  // The choice as a device that was turned on has it. Without it nothing starts: see 'the choice'.
  localStorage.setItem(SYNC_KEY, 'on');
  Socket.all = [];
});

afterEach(() => {
  stop?.();
  stop = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the connection', () => {
  it('syncs on starting and then opens the socket for this device', async () => {
    const w = await start();
    expect(syncStatus()).toMatchObject({ state: 'ok', waiting: 0, lost: 0 });
    expect(w.has('hub:pulse')).toBe(false);
    expect(Socket.live()).toHaveLength(1);
    expect(Socket.all[0]!.url.href).toBe(`wss://memoria.test/api/sync/live?device=${w.store.sync!.device}`);
  });

  it('waits a moment after a change, and sends two made together as one push', async () => {
    const w = await start();
    const before = w.requests.length;
    await w.note('first made up');
    await w.note('second made up');
    await pass(299);
    expect(w.requests).toHaveLength(before);
    expect(syncStatus().waiting).toBe(2);
    await pass(1);
    expect(w.requests).toHaveLength(before + 1);
    expect(w.has('first made up') && w.has('second made up')).toBe(true);
    expect(syncStatus()).toMatchObject({ state: 'ok', waiting: 0 });
  });

  it('runs one round at a time, and one more for what was asked meanwhile', async () => {
    const w = await start();
    const gate = held();
    w.gate = gate.promise;
    await w.note('made up one');
    await pass(300);
    await w.note('made up two');
    await pass(300);
    w.show('visible');
    w.window.dispatchEvent(new Event('online'));
    await pass(MINUTE);
    w.gate = null;
    gate.release();
    await pass(1000);
    expect(w.most).toBe(1);
    expect(w.has('made up two')).toBe(true);
    expect(syncStatus()).toMatchObject({ state: 'ok', waiting: 0 });
  });

  for (const hangs of ['before', 'after'] as const) {
    it(`gives up a request that never answers (${hangs} the server has it), and sends once what waited`, async () => {
      const w = await start();
      w.hangs = hangs;
      await w.note('made up, stuck');
      await pass(300);
      const stuck = w.requests.length;
      await pass(2 * MINUTE - 1);
      expect(w.requests).toHaveLength(stuck);
      expect(syncStatus().waiting).toBe(1);
      w.hangs = null;
      // Given up, and the next round runs: at once if one was asked for meanwhile, or soon.
      await pass(5001);
      expect(syncStatus()).toMatchObject({ state: 'ok', waiting: 0 });
      expect(w.notes().rows.filter((r) => r.c === 'notes' && r.v?.includes('made up, stuck'))).toHaveLength(1);
    });
  }

  it('does not let a send as the app is hidden hold the next round for ever', async () => {
    let free = true;
    const w = await start((w) => {
      w.browser.locks = {
        request: async (_: string, __: unknown, work: (lock: object | null) => Promise<void>) => {
          if (!free) return work(null);
          free = false;
          try {
            await work({});
          } finally {
            free = true;
          }
        },
      };
    });
    w.hangs = 'before';
    await w.note('made up, then hidden');
    w.show('hidden');
    await pass(2 * MINUTE);
    w.hangs = null;
    w.show('visible');
    await pass(1000);
    expect(syncStatus()).toMatchObject({ state: 'ok', waiting: 0 });
  });

  it('asks the browser for its lock, and looks again when another tab has it', async () => {
    let free = false;
    const w = await start((w) => {
      w.browser.locks = { request: async (_: string, __: unknown, work: (lock: object | null) => Promise<void>) => work(free ? {} : null) };
    });
    expect(w.requests).toHaveLength(0);
    free = true;
    await pass(1000);
    expect(syncStatus().state).toBe('ok');
  });

  it('tries again after 5 s, doubling to 5 min, and at once when online again', async () => {
    const w = await start((w) => { w.reply = 503; });
    expect(syncStatus().state).toBe('trouble');
    const tries = () => w.requests.length;
    expect(tries()).toBe(1);
    for (const [i, seconds] of [5, 10, 20, 40, 80, 160, 300, 300].entries()) {
      await pass(seconds * 1000 - 1);
      expect(tries(), `before ${seconds} s`).toBe(i + 1);
      await pass(1);
      expect(tries(), `after ${seconds} s`).toBe(i + 2);
    }
    const before = tries();
    w.online(true);
    await settle();
    expect(tries()).toBe(before + 1);
    // Back to the short wait.
    await pass(5000);
    expect(tries()).toBe(before + 2);
    w.reply = 'serve';
    await pass(10_000);
    expect(syncStatus().state).toBe('ok');
  });

  it('does not keep asking what was refused: it waits long, or for the next change', async () => {
    const w = await start((w) => { w.reply = 400; });
    expect(syncStatus().state).toBe('trouble');
    await pass(5 * MINUTE - 1);
    expect(w.requests).toHaveLength(1);
    await pass(1);
    expect(w.requests).toHaveLength(2);
  });

  for (const reply of [401, 403, 'redirect'] as const) {
    it(`stops when signed out (${reply}) until the app is opened, shown or online again`, async () => {
      const w = await start();
      w.reply = reply;
      await w.note('made up, kept');
      await pass(300);
      expect(syncStatus()).toMatchObject({ state: 'signed-out', waiting: 1 });
      expect(Socket.live()).toHaveLength(0);
      const after = w.requests.length;
      await w.note('made up, kept too');
      await pass(30 * MINUTE);
      expect(w.requests).toHaveLength(after);
      expect(syncStatus()).toMatchObject({ state: 'signed-out', waiting: 2 });
      w.reply = 'serve';
      w.show('visible');
      await settle();
      expect(syncStatus()).toMatchObject({ state: 'ok', waiting: 0 });
      expect(w.has('made up, kept too')).toBe(true);
    });
  }

  it('drops a socket that stopped answering, and opens another', async () => {
    const w = await start();
    const [first] = Socket.all;
    first!.open();
    await pass(25_000);
    expect(first!.sent).toEqual(['ping']);
    first!.say('pong');
    await pass(25_000);
    expect(first!.sent).toEqual(['ping', 'ping']);
    expect(first!.readyState).toBe(1);
    // No pong by the next ping.
    await pass(25_000);
    expect(first!.readyState).toBe(3);
    const before = w.requests.length;
    await pass(5000);
    expect(w.requests.length).toBeGreaterThan(before);
    expect(Socket.live()).toHaveLength(1);
    expect(Socket.live()[0]).not.toBe(first);
  });

  it('waits longer each time a socket drops, and looks every 30 s while it has none', async () => {
    const w = await start();
    Socket.live()[0]!.drop();
    await pass(5000);
    expect(Socket.all).toHaveLength(2);
    Socket.live()[0]!.drop();
    await pass(9999);
    expect(Socket.all).toHaveLength(2);
    await pass(1);
    expect(Socket.all).toHaveLength(3);
    Socket.live()[0]!.drop(1006);
    const before = w.requests.length;
    await pass(30_000);
    expect(w.requests.length).toBeGreaterThan(before);
  });

  it('runs a round for a head it does not know, and not for its own', async () => {
    const w = await start();
    const [socket] = Socket.all;
    socket!.open();
    await pass(0);
    const other = w.other();
    await other.sync();
    const made = await other.adapter.dispatch({ type: 'note.capture', text: 'made up elsewhere', source: 'text' });
    expect(made.ok).toBe(true);
    await other.sync();
    const head = (w.shared.exchange({ device: 'looking-on', epoch: 'none-such', since: 0, version: 99 }) as { head: number }).head;
    socket!.say(String(head));
    await pass(0);
    expect((await w.adapter.load()).data.notes.some((n) => n.blocks[0]!.text === 'made up elsewhere')).toBe(true);
    const before = w.requests.length;
    socket!.say(String(head));
    socket!.say('pong');
    await pass(0);
    expect(w.requests).toHaveLength(before);
  });

  it('asks at once when the server says that the session ended', async () => {
    const w = await start();
    w.reply = 401;
    Socket.live()[0]!.drop(4001);
    await pass(0);
    expect(syncStatus().state).toBe('signed-out');
  });

  it('does nothing while offline, and sends what waits on return', async () => {
    const w = await start();
    w.online(false);
    expect(syncStatus().state).toBe('offline');
    expect(Socket.live()).toHaveLength(0);
    const before = w.requests.length;
    await w.note('made up offline');
    await pass(10 * MINUTE);
    expect(w.requests).toHaveLength(before);
    expect(syncStatus()).toMatchObject({ state: 'offline', waiting: 1 });
    w.online(true);
    await settle();
    expect(w.has('made up offline')).toBe(true);
  });

  it('closes the socket when hidden, sends what waits once with keepalive, and opens again when shown', async () => {
    const w = await start();
    await w.note('made up, then hidden');
    w.show('hidden');
    await settle();
    expect(Socket.live()).toHaveLength(0);
    expect(w.requests.at(-1)!.keepalive).toBe(true);
    expect(w.has('made up, then hidden')).toBe(true);
    const before = w.requests.length;
    await pass(10 * MINUTE);
    expect(w.requests).toHaveLength(before);
    // The answer was not read, so the next round finds it was taken and does not send it twice.
    w.show('visible');
    await settle();
    expect(w.notes().rows.filter((r) => r.c === 'notes' && r.v?.includes('made up, then hidden'))).toHaveLength(1);
    expect(syncStatus()).toMatchObject({ state: 'ok', waiting: 0 });
    expect(Socket.live()).toHaveLength(1);
  });

  it('does not try keepalive with more than a browser sends that way', async () => {
    const w = await start();
    await w.note('made up long '.repeat(6000));
    const before = w.requests.length;
    w.show('hidden');
    await settle();
    expect(w.requests).toHaveLength(before);
  });

  it('tries again soon after being overtaken ten times in a row', async () => {
    const w = await start();
    const other = w.other();
    await other.sync();
    await other.adapter.dispatch({ type: 'note.capture', text: 'made up elsewhere', source: 'text' });
    await other.sync();
    const taken = vi.spyOn(w.adapter.sync, 'take').mockResolvedValue(false);
    w.show('visible');
    await pass(0);
    expect(syncStatus().state).toBe('trouble');
    taken.mockRestore();
    await pass(5000);
    expect(syncStatus().state).toBe('ok');
  });

  it('pauses until tomorrow when the day is full', async () => {
    const w = await start();
    vi.spyOn(w.shared, 'exchange').mockReturnValue({ state: 'full' });
    await w.note('made up on a full day');
    await pass(300);
    expect(syncStatus()).toMatchObject({ state: 'full', waiting: 1 });
    const before = w.requests.length;
    await w.note('made up too');
    await pass(60 * MINUTE);
    expect(w.requests).toHaveLength(before);
    vi.mocked(w.shared.exchange).mockRestore();
    // Past midnight UTC.
    await pass(24 * 60 * MINUTE);
    expect(syncStatus()).toMatchObject({ state: 'ok', waiting: 0 });
    expect(w.has('made up too')).toBe(true);
  });

  it('asks for the new version when the shared copy is newer', async () => {
    const w = await start((w) => { vi.spyOn(w.shared, 'exchange').mockReturnValue({ state: 'newer' }); });
    expect(syncStatus().state).toBe('update');
    expect(w.browser.serviceWorker.getRegistration).toHaveBeenCalled();
    await pass(60 * MINUTE);
    expect(w.requests).toHaveLength(1);
  });

  it('stops and says so when the shared copy was erased, and sends nothing of the old one', async () => {
    const w = await start();
    w.shared.erase([w.store.sync!.epoch!]);
    await w.note('made up before the erase');
    await pass(300);
    expect(syncStatus().state).toBe('erased');
    const before = w.requests.length;
    await w.note('made up after it');
    await pass(60 * MINUTE);
    expect(w.requests).toHaveLength(before);
    expect(w.notes().rows).toEqual([]);
  });

  it('says so, and sends nothing, when there is more than a day can ever take', async () => {
    const data = createSeed(NOW);
    data.notes = Array.from({ length: 12_100 }, (_, i) => ({ id: `note-many-${i}`, createdAt: NOW.toISOString(), date: '2026-03-11', source: 'text' as const, blocks: [{ id: `block-${i}`, kind: 'original' as const, by: 'me' as const, text: 'many', at: NOW.toISOString() }], tags: [], links: [], handles: [] }));
    const w = await start((w) => { w.adapter = new DeviceAdapter({ store: w.store, seed: () => data, small: null }); });
    await pass(0);
    expect(syncStatus().state).toBe('too-big');
    expect(w.requests.every((r) => !('push' in JSON.parse(r.body)))).toBe(true);
  });

  it('counts a change that did not last', async () => {
    const w = await start();
    const other = w.other();
    await other.sync();
    w.online(false);
    await w.run({ type: 'task.update', taskId: 'task-mste', patch: { title: 'Mine, earlier' } });
    vi.setSystemTime(Date.now() + MINUTE);
    await other.adapter.dispatch({ type: 'task.update', taskId: 'task-mste', patch: { title: 'Theirs, later' } });
    await other.sync();
    w.online(true);
    await pass(0);
    expect(syncStatus()).toMatchObject({ state: 'ok', lost: 1 });
    expect(w.store.asides.at(-1)).toMatchObject({ reason: 'conflict' });
  });
});

describe('the choice', () => {
  // 'off' is what an earlier build kept.
  for (const before of [null, 'off']) {
    it(`sends nothing on a device where it was never turned on${before ? ', or was turned off' : ''}, and starts when turned on`, async () => {
      if (before) localStorage.setItem(SYNC_KEY, before);
      else localStorage.removeItem(SYNC_KEY);
      const w = await start();
      await w.note('made up while off');
      w.online(true);
      w.show('hidden');
      w.show('visible');
      await pass(10 * MINUTE);
      expect([w.requests.length, Socket.all.length, syncStatus().state]).toEqual([0, 0, 'off']);
      setSync(true);
      await pass(0);
      expect(syncStatus().state).toBe('ok');
      expect(w.has('made up while off')).toBe(true);
    });
  }

  it('is kept for the next time the app opens, on and off', async () => {
    localStorage.removeItem(SYNC_KEY);
    for (const on of [true, false]) {
      setSync(on);
      vi.resetModules();
      const opened = await import('../../src/core/sync-choice');
      expect(opened.syncChosen()).toBe(on);
    }
  });

  it('is off, and holds until the app closes, where the browser refuses its small storage', () => {
    const refuse = () => { throw new DOMException('refused', 'SecurityError'); };
    vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse, removeItem: refuse });
    expect(syncChosen()).toBe(false);
    setSync(true);
    expect(syncChosen()).toBe(true);
    setSync(false);
    expect(syncChosen()).toBe(false);
  });

  it('turning off closes the socket and sends nothing more; on again continues', async () => {
    const w = await start();
    setSync(false);
    expect(syncStatus().state).toBe('off');
    expect(Socket.live()).toHaveLength(0);
    const before = w.requests.length;
    await w.note('made up, kept back');
    await pass(10 * MINUTE);
    expect(w.requests).toHaveLength(before);
    setSync(true);
    await pass(300);
    expect(w.has('made up, kept back')).toBe(true);
  });

  for (const obeys of [true, false]) {
    it(`a reset while a push is on its way sends no sample data, and brings nothing back${obeys ? '' : ' (a request that cannot be stopped)'}`, async () => {
      const w = await start((w) => { w.obeysAbort = obeys; });
      await w.note('made up before the reset');
      const gate = held();
      w.gate = gate.promise;
      await pass(300);
      // What the data context does, in this order.
      setSync(false);
      await w.adapter.reset();
      const sent = w.requests.length;
      w.gate = null;
      gate.release();
      await pass(10 * MINUTE);
      expect(w.requests).toHaveLength(sent);
      expect(w.store.sync).toBeNull();
      expect((await w.adapter.load()).data.notes.some((n) => n.blocks[0]!.text === 'made up before the reset')).toBe(false);
      // The server has the note only if the request could not be stopped.
      expect(w.has('made up before the reset')).toBe(!obeys);
    });
  }

  it('a reset while an answer is on its way does not put the old data back', async () => {
    const w = await start((w) => { w.obeysAbort = false; });
    const other = w.other();
    await other.sync();
    await other.adapter.dispatch({ type: 'note.capture', text: 'made up elsewhere', source: 'text' });
    await other.sync();
    const after = held();
    w.after = after.promise;
    w.show('visible');
    await settle();
    setSync(false);
    await w.adapter.reset();
    w.after = null;
    after.release();
    await pass(10 * MINUTE);
    expect((await w.adapter.load()).data.notes.some((n) => n.blocks[0]!.text === 'made up elsewhere')).toBe(false);
    expect(w.store.sync).toBeNull();
    // Turned on again, it joins, and both sides have everything.
    setSync(true);
    await pass(300);
    expect((await w.adapter.load()).data.notes.some((n) => n.blocks[0]!.text === 'made up elsewhere')).toBe(true);
  });
});
