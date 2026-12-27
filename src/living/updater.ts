// Keeps living pages up to date while the app is open: after things are quiet, one page at a time, one new passage at a
// time, in one tab. It runs only for a change (or a reload, coming back online, or "Update now"), so it can never
// loop on nothing. Loaded only once there is a page.
import type { DataAdapter, DispatchResult } from '../core/data-adapter';
import { applyCommand, type Command } from '../core/commands';
import type { AppData } from '../core/types';
import type { LivingCommand } from './commands';
import { answerCommand, live, nextRequest, onAsked, readSources, refreshOf, setStatus, type Problem } from './engine';
import { noteStore, otherStores, type SourceStore } from './sources';
import type { ReviseAnswer, ReviseRequest } from './wire';

export const QUIET_MS = 20_000;
/** The least between two updates of one page. */
export const PAGE_MS = 60_000;

export interface Deps {
  data: () => AppData;
  dispatch: (command: Command) => Promise<DispatchResult>;
  subscribe: DataAdapter['subscribe'];
  send: (request: ReviseRequest) => Promise<ReviseAnswer | { state: 'signed-out' | 'offline' }>;
  online: () => boolean;
  /** Runs `work` while no other tab does. */
  alone: (work: () => Promise<void>) => Promise<void>;
  /** Sources beside the notes, such as folders. */
  stores?: SourceStore[];
  now?: () => number;
}

/** What a page's update depends on. A change of anything else, its own lines too, starts nothing. */
const inputs = (data: AppData) => [data.notes, data.topics, data.noteLinks, data.living.pages.map((p) => [p.id, p.title, p.names, p.paused, p.trusted?.length]).join('|')];

export function createUpdater({ data, dispatch, subscribe, send, online, alone, stores = [], now = Date.now }: Deps) {
  const all = [noteStore(() => data().notes, () => () => undefined), ...stores];
  const ran = new Map<string, number>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | null = null;
  let again = false;
  let fullUntil = 0;
  let seen = inputs(data());
  let stopped = false;

  const schedule = (ms = QUIET_MS) => {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(() => void run(), ms);
  };

  /** Sends a command only when it would change something, so that nothing is saved for nothing. */
  const change = async (command: LivingCommand) => {
    const before = data();
    let ids = 0;
    const would = applyCommand(before, command, { now: new Date(now()), newId: (prefix) => `${prefix}-dry-${(ids += 1)}` });
    if (would.ok && would.data !== before) await dispatch(command);
  };

  const isPrivate = (source: string) => source.startsWith('note:') && !data().notes.some((n) => `note:${n.id}` === source && !n.private);
  const owner = () => [data().settings.me?.nickname, data().people.find((p) => p.is_self)?.name].filter((n): n is string => Boolean(n));

  /** One page: the offline turn, then one request for each new passage until there are none or something stops it. */
  async function update(pageId: string): Promise<Problem | undefined> {
    const find = () => data().living.pages.find((p) => p.id === pageId);
    // Another tab may have just read the same passages. A save catches this one up before anything is picked to send;
    // the message about that tab's change can arrive after its turn has ended.
    await dispatch({ type: 'living.apply', pageId, steps: [], read: [] });
    const { sources, gone } = await readSources(all, data().living);
    const page = find();
    if (!page) return undefined;
    // A paused page reads nothing new, and still loses what is gone.
    await change(page.paused ? { type: 'living.refresh', pageId, gone } : refreshOf(page, data(), sources, gone));
    // Bounded, so that a passage that would not stay read cannot spin.
    for (let turn = 0; turn < 500; turn += 1) {
      const current = find();
      if (!current || stopped) return undefined;
      const built = nextRequest(current, data(), sources, isPrivate);
      if (!built) return undefined;
      if (!online()) return 'offline';
      if (now() < fullUntil) return 'full';
      setStatus({ running: pageId });
      const answer = await send(built.request);
      if (answer.state === 'full') fullUntil = (Math.floor(now() / 86_400_000) + 1) * 86_400_000;
      if (answer.state !== 'done' && answer.state !== 'aside') return answer.state;
      // The page may have changed while the models worked. A note made private meanwhile is refused by the command.
      const latest = find();
      const command = latest && answerCommand(answer, built, live(latest, data()), data().living, owner());
      if (!command) return 'failed';
      const result = await dispatch(command);
      if (!result.ok || !find()?.read.includes(built.news[0]!.id)) return 'failed';
    }
    return undefined;
  }

  /** Every page that is due. `asked` is updated at once, paused or not. */
  function run(asked?: string): Promise<void> {
    clearTimeout(timer);
    if (running) {
      again = true;
      return running;
    }
    running = alone(async () => {
      let problem: Problem | undefined;
      let wait = 0;
      for (const { id, paused } of data().living.pages) {
        if (stopped) break;
        const since = now() - (ran.get(id) ?? -PAGE_MS);
        if (id !== asked && since < PAGE_MS) {
          wait = Math.max(wait, PAGE_MS - since);
          continue;
        }
        if (asked && id !== asked && paused) continue;
        ran.set(id, now());
        problem = (await update(id)) ?? problem;
        if (problem === 'signed-out' || problem === 'off') break;
      }
      setStatus(problem ? { problem } : {});
      // Only a page that was not due yet is come back to. A failure waits for the next change.
      if (wait) schedule(wait);
    })
      .catch(() => setStatus({ problem: 'failed' }))
      .finally(() => {
        running = null;
        if (again) {
          again = false;
          schedule();
        }
      });
    return running;
  }

  const unsubscribe = subscribe(() => {
    const next = inputs(data());
    if (next.every((part, i) => part === seen[i])) return;
    seen = next;
    schedule();
  });
  const watchers = stores.map((store) => store.watch(() => schedule()));
  const unask = onAsked((pageId) => {
    fullUntil = 0;
    void run(pageId);
  });
  // Once after a reload.
  schedule();

  return {
    run,
    /** Back online, or signed in again. */
    wake: () => schedule(),
    stop() {
      stopped = true;
      clearTimeout(timer);
      unsubscribe();
      unask();
      watchers.forEach((end) => end());
      setStatus({});
    },
  };
}

async function post(request: ReviseRequest): Promise<ReviseAnswer | { state: 'signed-out' | 'offline' }> {
  try {
    const response = await fetch('/api/revise', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request), redirect: 'manual' });
    if (response.status === 401 || response.status === 403 || response.type === 'opaqueredirect') return { state: 'signed-out' };
    const answer = (await response.json()) as ReviseAnswer;
    return typeof answer?.state === 'string' ? answer : { state: 'failed' };
  } catch {
    return { state: navigator.onLine ? 'failed' : 'offline' };
  }
}

/** The updater in the browser. Returns what stops it. */
export async function start(first: AppData, subscribe: DataAdapter['subscribe'], dispatch: Deps['dispatch']): Promise<() => void> {
  let latest = first;
  // Listens before the updater does, so that it reads what was just saved.
  const unsubscribe = subscribe((state) => (latest = state.data));
  const stores = await otherStores();
  const updater = createUpdater({
    data: () => latest,
    dispatch,
    subscribe,
    send: post,
    stores,
    online: () => navigator.onLine,
    // Browsers without locks run one update per tab, and the saved data still takes only one change at a time.
    alone: async (work) => (navigator.locks ? await navigator.locks.request('memoria:living', work) : await work()),
  });
  window.addEventListener('online', updater.wake);
  return () => {
    window.removeEventListener('online', updater.wake);
    updater.stop();
    unsubscribe();
  };
}
