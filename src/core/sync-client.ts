// The connection to the shared copy: when a round runs, the socket that says another device saved, and what the
// screen is told. Loaded with import(), after the first data and with the Core sheet, never in the first load.
import { useSyncExternalStore } from 'react';
import type { DataAdapter } from './data-adapter';
import { deviceKind } from './device-kind';
import type { SyncAnswer } from './shared';
import { heldText, pushOf, round, type Exchange, type HeldBack, type LocalSync } from './sync';
import { onSyncChoice, syncChosen } from './sync-choice';

/** 'full' is the server's day limit; 'too-big' is more than one day can ever take. */
export type SyncState = 'off' | 'starting' | 'ok' | 'working' | 'offline' | 'signed-out' | 'update' | 'erased' | 'full' | 'too-big' | 'trouble';
export interface SyncStatus {
  state: SyncState;
  /** When the last round went well. */
  at: number | null;
  /** Changes made here that the shared copy does not have yet. */
  waiting: number;
  /** Changes that did not last since the app opened. Each is copied aside. */
  lost: number;
  /** What is held back from syncing: too large, refused by the server, or unreadable here. */
  held: HeldBack[];
}

const DEBOUNCE = 300;
const FIRST_WAIT = 5_000;
const LONG_WAIT = 5 * 60_000;
const POLL = 30_000;
/** A phone keeps dead sockets, so one that has not answered by the next ping is dropped. */
const PING = 25_000;
/** A browser sends at most 64 KB after its page has gone. */
const KEEPALIVE = 60 * 1024;
/**
 * A request and its answer, together. An answer is a page of 512 KB, or one record of up to 1.5 MB, which as text inside
 * JSON can be twice that: two minutes carries 3 MB at 25 KB a second, about the slowest a phone is still online.
 */
const REQUEST_LIMIT = 2 * 60_000;

let status: SyncStatus = { state: 'off', at: null, waiting: 0, lost: 0, held: [] };
/** The running connection, for what the person asks of a record that is held back. */
let connection: { local: LocalSync; again: () => void } | null = null;

/** Tries a record that was set aside once more, from a fresh count. */
export async function retryHeld({ c, id }: HeldBack): Promise<void> {
  await connection?.local.retry(c, id);
  connection?.again();
}

/** A held record as text for a file; null when it is no longer there. */
export async function textOfHeld(item: HeldBack): Promise<string | null> {
  const now = await connection?.local.peek();
  return now ? heldText(now, item) : null;
}
const listeners = new Set<() => void>();

function show(next: Partial<SyncStatus>): void {
  if (Object.entries(next).every(([k, v]) => status[k as keyof SyncStatus] === v)) return;
  status = { ...status, ...next };
  for (const listener of listeners) listener();
}

export const syncStatus = (): SyncStatus => status;
export const useSync = (): SyncStatus =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, syncStatus);

class Failed extends Error {
  /** `unreadable`: a row may be the reason, which the round then looks for. */
  constructor(readonly kind: 'off' | 'signed-out' | 'refused' | 'network', readonly unreadable = false) {
    super(kind);
  }
}

const post = (body: string, init: RequestInit) =>
  fetch('/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, cache: 'no-store', redirect: 'manual', ...init });

/** Runs `work` with a signal that fires when `stop` does, or when the time is up: nothing waits for ever. */
async function within<T>(stop: AbortSignal, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  // By hand, because AbortSignal.any is not in every browser that opens Memoria.
  const limit = new AbortController();
  const end = () => limit.abort();
  if (stop.aborted) end();
  stop.addEventListener('abort', end);
  const timer = setTimeout(end, REQUEST_LIMIT);
  try {
    return await work(limit.signal);
  } finally {
    clearTimeout(timer);
    stop.removeEventListener('abort', end);
  }
}

/** Starts the connection and keeps it until the returned function is called. It does nothing while sync is off. */
export function startSync(adapter: DataAdapter): () => void {
  const local = adapter.sync!;
  /** Goes up when sync is turned off: nothing begun before may send, save or be shown. */
  let generation = 0;
  let abort = new AbortController();
  let running: Promise<void> | null = null;
  let again = false;
  /** Set when trying again soon would not help. Opening, showing or reconnecting the app lifts it. */
  let stopped = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let debounce: ReturnType<typeof setTimeout> | undefined;
  let wait = FIRST_WAIT;
  let socket: WebSocket | null = null;
  let reconnect: ReturnType<typeof setTimeout> | undefined;
  let socketWait = FIRST_WAIT;
  let ping: ReturnType<typeof setInterval> | undefined;
  /** What the socket is opened with, and the newest change known here. */
  let device: string | null = null;
  let head: number | null = null;

  const can = () => syncChosen() && navigator.onLine && document.visibilityState === 'visible';

  function run(): void {
    if (stopped || !can()) return;
    if (running) {
      again = true;
      return;
    }
    running = (async () => {
      do {
        again = false;
        await locked(one);
      } while (again && !stopped && can());
    })().catch(() => undefined).finally(() => { running = null; });
  }

  /** One round at a time per browser, where it can say so. */
  async function locked(work: () => Promise<void>): Promise<void> {
    if (!navigator.locks) return work();
    await navigator.locks.request('memoria-sync', { ifAvailable: true }, async (lock) => {
      if (lock) return work();
      // Another tab is at it, and may not have seen the latest change from this one.
      later(1000);
    });
  }

  function later(ms: number): void {
    clearTimeout(retry);
    retry = setTimeout(() => {
      retry = undefined;
      run();
    }, ms);
  }

  /** The app was opened, shown or reconnected, or a new day began: everything is tried again at once. */
  function resume(): void {
    stopped = false;
    wait = socketWait = FIRST_WAIT;
    clearTimers();
    run();
  }

  async function one(): Promise<void> {
    const mine = generation;
    const current = () => mine === generation && syncChosen();
    const exchange: Exchange = (request) => within(abort.signal, async (signal) => {
      if (!current()) throw new Failed('off');
      const response = await post(JSON.stringify({ ...request, kind: deviceKind() }), { signal });
      if (response.type === 'opaqueredirect' || response.status === 401 || response.status === 403) throw new Failed('signed-out');
      if (!response.ok) throw new Failed(response.status >= 500 ? 'network' : 'refused', response.status === 400);
      const answer = (await response.json()) as SyncAnswer;
      if (!['ok', 'newer', 'full', 'erased'].includes(answer.state)) throw new Failed('network');
      device = request.device;
      if (answer.state === 'ok') head = answer.head;
      return answer;
    });
    const watched: LocalSync = {
      ...local,
      take: async (taken) => {
        if (!current()) return false;
        const done = await local.take(taken);
        if (done && taken.aside?.reason === 'conflict') show({ lost: status.lost + (JSON.parse(taken.aside.text) as unknown[]).length });
        return done;
      },
    };
    const settle = async (state: SyncState) => {
      const waiting = await local.count().catch(() => status.waiting);
      if (current()) show({ state, waiting, ...(state === 'ok' ? { at: Date.now() } : {}) });
    };
    /** Trying soon would not help. */
    const stop = async (state: SyncState) => {
      stopped = true;
      clearTimers();
      disconnect();
      await settle(state);
    };
    try {
      if (status.waiting) show({ state: 'working' });
      const result = await round(watched, exchange);
      if (!current()) return;
      if (result.ok) {
        clearTimeout(retry);
        retry = undefined;
        wait = FIRST_WAIT;
        const held = result.held ?? [];
        if (JSON.stringify(held) !== JSON.stringify(status.held)) show({ held });
        await settle('ok');
        connect();
      } else if (result.reason === 'newer') {
        await stop('update');
        // The new version's banner is how the person gets on.
        void navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => undefined);
      } else if (result.reason === 'erased') {
        // What this device holds came from an account that was erased. Nothing of it is sent; the person is asked.
        await stop('erased');
      } else if (result.reason === 'full') {
        await stop('full');
        retry = setTimeout(resume, 86_400_000 - (Date.now() % 86_400_000) + 1000);
      } else if (result.reason === 'big') {
        await stop('too-big');
      } else {
        await settle('trouble');
        // Being overtaken ten times in a row is soon over; data that cannot be used is not.
        later(result.reason === 'later' ? wait : LONG_WAIT);
        wait = Math.min(wait * 2, LONG_WAIT);
      }
    } catch (error) {
      if (!current()) return;
      const kind = error instanceof Failed ? error.kind : 'network';
      if (kind === 'signed-out') return stop('signed-out');
      if (!navigator.onLine) return settle('offline');
      await settle('trouble');
      // A refusal comes back the same however soon it is asked.
      later(kind === 'refused' ? LONG_WAIT : wait);
      wait = Math.min(wait * 2, LONG_WAIT);
    }
  }

  function connect(): void {
    if (socket || reconnect !== undefined || !device || stopped || !can()) return;
    const url = new URL(`/api/sync/live?device=${device}`, location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const opened = new WebSocket(url);
    socket = opened;
    let answered = true;
    ping = setInterval(() => {
      if (!answered) return drop();
      answered = false;
      if (opened.readyState === 1) opened.send('ping');
    }, PING);
    // What was saved before it opened is not announced, so look once.
    opened.onopen = () => run();
    opened.onmessage = ({ data }) => {
      if (data === 'pong') {
        answered = true;
        socketWait = FIRST_WAIT;
      } else if (Number(data) !== head) run();
    };
    // 4001: the session ended. Asking at once says so on the screen.
    opened.onclose = ({ code }) => drop(code === 4001 ? 0 : undefined);
  }

  function disconnect(): void {
    clearInterval(ping);
    if (!socket) return;
    socket.onopen = socket.onmessage = socket.onclose = null;
    socket.close();
    socket = null;
  }

  /** A round says why it dropped, and opens it again when it goes well. */
  function drop(after = socketWait): void {
    disconnect();
    clearTimeout(reconnect);
    reconnect = setTimeout(() => {
      reconnect = undefined;
      run();
    }, after);
    socketWait = Math.min(socketWait * 2, LONG_WAIT);
  }

  function clearTimers(): void {
    for (const timer of [retry, debounce, reconnect]) clearTimeout(timer);
    retry = debounce = reconnect = undefined;
  }

  /** One try to send what waits as the page is hidden. If its answer is never seen, the next round drops it here. */
  async function flush(): Promise<void> {
    clearTimeout(debounce);
    await running;
    if (stopped || !syncChosen() || !navigator.onLine || !(await local.count())) return;
    await locked(async () => {
      const held = await local.peek();
      const request = held && pushOf(held);
      if (!request || !syncChosen()) return;
      const body = JSON.stringify({ ...request, kind: deviceKind() });
      // Limited too: it holds the lock that every other round waits for.
      if (new TextEncoder().encode(body).length < KEEPALIVE) await within(abort.signal, (signal) => post(body, { keepalive: true, signal }));
    });
  }

  async function changed(): Promise<void> {
    const waiting = await local.count().catch(() => status.waiting);
    if (!syncChosen()) return;
    show({ waiting });
    if (!waiting) return;
    clearTimeout(debounce);
    debounce = setTimeout(run, DEBOUNCE);
  }

  function choose(): void {
    if (syncChosen()) {
      if (status.state !== 'off') return;
      show({ state: navigator.onLine ? 'starting' : 'offline' });
      void changed();
      resume();
      return;
    }
    generation += 1;
    abort.abort();
    abort = new AbortController();
    again = stopped = false;
    device = head = null;
    clearTimers();
    disconnect();
    show({ state: 'off', waiting: 0, held: [] });
  }

  const shown = () => {
    if (document.visibilityState === 'visible') return resume();
    clearTimeout(reconnect);
    reconnect = undefined;
    disconnect();
    void flush().catch(() => undefined);
  };
  const offline = () => {
    clearTimers();
    disconnect();
    if (syncChosen()) show({ state: 'offline' });
  };

  const poll = setInterval(() => {
    // A socket that cannot be opened must not leave this device behind.
    if (socket?.readyState !== 1 && retry === undefined) run();
  }, POLL);
  document.addEventListener('visibilitychange', shown);
  window.addEventListener('online', resume);
  window.addEventListener('offline', offline);
  const unchoose = onSyncChoice(choose);
  const unsubscribe = adapter.subscribe(() => void changed());
  connection = { local, again: resume };
  choose();

  return () => {
    unsubscribe();
    unchoose();
    document.removeEventListener('visibilitychange', shown);
    window.removeEventListener('online', resume);
    window.removeEventListener('offline', offline);
    clearInterval(poll);
    generation += 1;
    abort.abort();
    clearTimers();
    disconnect();
    connection = null;
    status = { state: 'off', at: null, waiting: 0, lost: 0, held: [] };
  };
}
