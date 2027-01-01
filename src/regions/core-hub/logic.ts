import { dayKey, daysBetween } from '../../core/dates';
import type { TelemetryView } from '../../core/telemetry-types';
import type { AppData } from '../../core/types';

/** How long ago a timestamp was. A time ahead of the clock reads as now. */
export function ago(iso: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  const days = Math.floor(minutes / 1440);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

/**
 * Whether the PC is on, from an answer this device holds. An answer grows old: the PC may have gone off since, or come
 * back. So "on" lasts only as long as the PC's last report does, and "off" only as long as the answer itself is new.
 */
export function pcState(view: Pick<TelemetryView, 'pc_online' | 'age_ms' | 'quiet_after_ms'>, at: number, now: number): 'on' | 'off' | 'unknown' {
  const held = now - at;
  // A device clock that was turned back says nothing.
  if (held < 0) return 'unknown';
  if (view.pc_online) return held + (view.age_ms ?? 0) <= view.quiet_after_ms ? 'on' : 'unknown';
  return held <= view.quiet_after_ms ? 'off' : 'unknown';
}

/** How long something went on. */
export function lasted(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return 'under a minute';
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  const days = Math.floor(minutes / 1440);
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

/** At or under 20 %, where phones warn too. */
export const batteryLow = (pct: number) => pct <= 20;

export function formatSize(sizeKb: number): string {
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = sizeKb;
  let unit = 0;
  for (; value >= 1024 && unit < units.length - 1; unit += 1) value /= 1024;
  // One decimal only where it says something: 1.5 MB, but 793 MB.
  return `${value < 10 ? Math.round(value * 10) / 10 : Math.round(value)} ${units[unit]}`;
}

/** The last `count` entries of a log kept oldest first, newest first. */
export const newestFirst = <T>(log: T[], count: number): T[] => log.slice(-count).reverse();

/** How old the last copy is, in whole days. */
export function copyAge(iso: string, now: Date): string {
  const days = Math.max(0, daysBetween(dayKey(new Date(iso)), dayKey(now)));
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days ago`;
}

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** What a copy holds, so the right one is chosen before it replaces anything. */
export const copyHolds = ({ notes, people, focus, body }: AppData): string =>
  `${count(notes.length, 'note')}, ${count(people.filter((p) => !p.is_self).length, 'person', 'people')}, ${count(focus.tasks.length, 'task')} and ${count(body.sessions.length, 'workout')}`;

/** Said wherever a copy that a restore would cut short can be restored. */
export const LEFT_OUT = 'It was made before an update, so restoring it leaves out the old sample and any edits you made to it.';
