// The PC's status, asked for while Core is on screen: every 15 seconds, at once on focus and on coming back online,
// resting while the page is hidden. With the disconnect alert on, it goes on after Core is closed, for as long as the
// app stays open. Nothing here is saved but that one choice, and nothing of it is in the first load.
import { useSyncExternalStore } from 'react';
import type { TelemetryView } from '../../core/telemetry-types';
import { pcState } from './logic';

export interface Telemetry {
  /** The last answer. null before the first, and where there is no such route (local development). */
  view: TelemetryView | null;
  /** When it was asked for, and when this was last looked at, by this device's clock. */
  at: number;
  now: number;
  state: 'loading' | 'ok' | 'offline' | 'trouble' | 'signed-out' | 'absent';
  /** The disconnect alert is on here, and the browser still allows it. */
  alerting: boolean;
}

const EVERY = 15_000;
const LONGEST = 60_000;
const ALERT_KEY = 'memoria:pc-alert';

function chosen(): boolean {
  try {
    return localStorage.getItem(ALERT_KEY) === 'on' && Notification.permission === 'granted';
  } catch {
    return false;
  }
}

let held: Telemetry = { view: null, at: 0, now: 0, state: 'loading', alerting: false };
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;
let fading: ReturnType<typeof setTimeout> | undefined;
let asking = false;
let failures = 0;
let stop: (() => void) | null = null;
/** Whether the bridge or the PC was down at the last answer. null: not known yet. */
let wasDown: boolean | null = null;

function show(next: Partial<Telemetry>): void {
  held = { ...held, ...next, now: Date.now() };
  for (const listener of listeners) listener();
  // Without a newer answer, the screen must stop saying what this one said once it is too old to know.
  clearTimeout(fading);
  const { view, at, now } = held;
  if (!stop || !view?.reported || pcState(view, at, now) === 'unknown') return;
  const good = view.quiet_after_ms - (view.pc_online ? view.age_ms ?? 0 : 0);
  fading = setTimeout(() => show({}), at + good - now + 50);
}

const ended = () => held.state === 'signed-out' || held.state === 'absent';

function schedule(): void {
  clearTimeout(timer);
  if (stop && !ended() && document.visibilityState === 'visible') timer = setTimeout(() => void ask(), Math.min(EVERY * 2 ** failures, LONGEST));
}

async function ask(): Promise<void> {
  if (asking || ended() || document.visibilityState !== 'visible') return;
  clearTimeout(timer);
  // Offline, only the ages on screen move on.
  if (!navigator.onLine) {
    show({ state: 'offline' });
    return schedule();
  }
  asking = true;
  // Counted from the question: an app that was frozen in between reads the answer much later than it was given.
  const at = Date.now();
  try {
    const response = await fetch('/api/telemetry', { cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(10_000) });
    if (response.status === 401 || response.type === 'opaqueredirect') show({ view: null, state: 'signed-out' });
    else if (response.status === 404 || (response.ok && !response.headers.get('Content-Type')?.includes('json'))) show({ view: null, state: 'absent' });
    else if (!response.ok) throw new Error('not answered');
    else {
      const view = (await response.json()) as TelemetryView;
      failures = 0;
      note(view);
      // The connection may have gone while the answer was on its way.
      show({ view, at, state: navigator.onLine ? 'ok' : 'offline' });
    }
  } catch {
    failures += 1;
    show({ state: navigator.onLine ? 'trouble' : 'offline' });
  } finally {
    asking = false;
    schedule();
  }
}

/** One notification each time it goes from up to down, while the alert is on. */
function note(view: TelemetryView): void {
  if (!view.reported) return;
  const down = !view.pc_online || view.snapshot?.services.bridge.status === 'down';
  if (down && wasDown === false && chosen()) {
    // `new Notification` does not work on phones, so it goes through the service worker.
    void navigator.serviceWorker.getRegistration()
      .then((registration) => registration?.showNotification('PC Bridge disconnected', { body: view.pc_online ? 'Your PC reports that its bridge is down.' : 'Your PC has stopped reporting.', tag: 'memoria-pc' }))
      .catch(() => undefined);
  }
  wasDown = down;
}

function start(): () => void {
  const now = () => {
    failures = 0;
    // Back after a while: what is still on screen is from before, so it grows old first and is asked for next.
    if (document.visibilityState === 'visible') show({});
    void ask();
  };
  const shown = () => (document.visibilityState === 'visible' ? now() : clearTimeout(timer));
  const offline = () => show({ state: 'offline' });
  window.addEventListener('focus', now);
  window.addEventListener('online', now);
  window.addEventListener('offline', offline);
  document.addEventListener('visibilitychange', shown);
  return () => {
    clearTimeout(timer);
    clearTimeout(fading);
    window.removeEventListener('focus', now);
    window.removeEventListener('online', now);
    window.removeEventListener('offline', offline);
    document.removeEventListener('visibilitychange', shown);
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    stop ??= start();
    // Signed in again, perhaps, since the last time.
    held = { ...held, now: Date.now(), state: 'loading', alerting: chosen() };
    failures = 0;
    void ask();
  }
  return () => {
    listeners.delete(listener);
    // A moment later, so that a screen that only re-subscribes does not start over.
    queueMicrotask(() => {
      if (listeners.size || held.alerting || !stop) return;
      stop();
      stop = null;
    });
  };
}

export const useTelemetry = (): Telemetry => useSyncExternalStore(subscribe, () => held);

/** Turns the alert on or off on this device. Answers why it stayed off, or ''. Asks for permission only here. */
export async function setAlert(on: boolean): Promise<string> {
  if (on) {
    const cannot = 'This browser cannot show notifications here, so the alert stays off.';
    if (!('Notification' in window) || !navigator.serviceWorker) return cannot;
    if ((await Notification.requestPermission()) !== 'granted') return 'Notifications are not allowed for Memoria, so the alert stays off. Allow them in the browser or phone settings, then try again.';
    if (!(await navigator.serviceWorker.getRegistration())?.showNotification) return cannot;
  }
  try {
    if (on) localStorage.setItem(ALERT_KEY, 'on');
    else localStorage.removeItem(ALERT_KEY);
  } catch {
    return 'This device would not keep that choice, so the alert stays off.';
  }
  show({ alerting: on });
  return '';
}
