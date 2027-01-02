// A run that is under way: its clock and its distance. Pure; the screen keeps it as a draft on the device.
// The clock is the time of day, so a locked phone costs nothing. Distance needs the screen on: a web app on an iPhone is
// given no place while the phone is locked (WebKit bug 193946). Places are never kept, only the distance between them.

export const RUN_DRAFT = 'body:run';

export interface Place {
  lat: number;
  lon: number;
  /** How far off it may be, in metres. */
  accuracy: number;
  at: number;
}

export interface Track {
  startedAt: number;
  /** When it was paused, while it is. */
  pausedAt?: number;
  /** How long it was paused for before that, in ms. */
  pausedMs: number;
  metres: number;
  /** Whether the way was lost for a while, so that the distance is only the least it can be. */
  lost?: true;
  endedAt?: number;
  planId?: string;
  /** The row of the weekly plan it was started from. */
  splitId?: string;
  title: string;
}

export const startTrack = (now: number, more: Pick<Track, 'title'> & Partial<Pick<Track, 'planId' | 'splitId'>>): Track => ({ startedAt: now, pausedMs: 0, metres: 0, ...more });

/** Seconds run, without the pauses. */
export const ranFor = (t: Track, now: number): number => Math.max(0, Math.floor(((t.endedAt ?? t.pausedAt ?? now) - t.startedAt - t.pausedMs) / 1000));

export const pause = (t: Track, now: number): Track => (t.pausedAt === undefined ? { ...t, pausedAt: now } : t);
export function resume(t: Track, now: number): Track {
  if (t.pausedAt === undefined) return t;
  const { pausedAt, ...rest } = t;
  return { ...rest, pausedMs: t.pausedMs + now - pausedAt };
}
export const end = (t: Track, now: number): Track => ({ ...resume(t, t.pausedAt ?? now), endedAt: t.pausedAt === undefined ? now : t.pausedAt });

/** Metres between two places on a round Earth. */
export function between(a: Place, b: Place): number {
  const rad = Math.PI / 180;
  const [dLat, dLon] = [(b.lat - a.lat) * rad, (b.lon - a.lon) * rad];
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** A place this far off says nothing about a run. */
const VAGUE_M = 35;
/** Longer than this without a place, and the way between is not known. */
export const LOST_MS = 20_000;
/** No one runs faster than this, in metres a second: such a jump is the phone finding itself. */
const TOO_FAST = 12;

/**
 * The next place. `from` is the last one counted from. A step shorter than the places are sure of is not counted until
 * it adds up, or standing still would become a distance.
 */
export function step(t: Track, from: Place | undefined, to: Place): { track: Track; from: Place | undefined } {
  if (t.pausedAt !== undefined || t.endedAt !== undefined) return { track: t, from: undefined };
  if (!(to.accuracy <= VAGUE_M)) return { track: t, from };
  if (!from) return { track: t, from: to };
  const metres = between(from, to);
  const ms = to.at - from.at;
  if (ms <= 0) return { track: t, from };
  if (metres / (ms / 1000) > TOO_FAST) return { track: t, from: ms > LOST_MS ? to : from };
  const lost = ms > LOST_MS && metres > VAGUE_M;
  if (metres < Math.max(5, Math.min(from.accuracy, to.accuracy) / 2)) return { track: t, from };
  return { track: { ...t, metres: t.metres + metres, ...(lost ? { lost: true as const } : {}) }, from: to };
}

/** Kept to two places, as a distance is typed. */
export const kmOf = (t: Track): number => Math.round(t.metres / 10) / 100;

export function parseTrack(text: string): Track | null {
  try {
    const t = JSON.parse(text) as Track;
    return typeof t.startedAt === 'number' && typeof t.pausedMs === 'number' && typeof t.metres === 'number' && typeof t.title === 'string' ? t : null;
  } catch {
    return null;
  }
}
