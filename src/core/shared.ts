// What stays on a device, and what travels between a device and the shared copy. The app and the Worker both use it,
// so it imports nothing that runs.

import type { DeviceKind } from './account-api';

/**
 * The one place that says what never leaves a device: people, the links made to them, and the part of Mind that each
 * device makes for itself from its saved records (which also says who a person is). Change it here only.
 */
export function isLocal(c: string, v: unknown): boolean {
  const row = (v ?? {}) as { kind?: unknown; source?: unknown; target?: unknown; to?: unknown };
  if (c === 'people') return true;
  if (c === 'mind.nodes') return !['hub', 'workout', 'task'].includes(String(row.kind));
  if (c === 'mind.edges') return !(/^(workout|task):/.test(String(row.source)) && String(row.target).startsWith('hub:'));
  return c === 'noteLinks' && String(row.to).startsWith('person:');
}

/** A record's JSON may be this long, in characters. */
export const MAX_ROW = 1_500_000;
export const MAX_PUSH_ROWS = 1000;
/**
 * Rows written in one UTC day, as SQLite really counts them: a row and its index entry are 2, and one that waits in
 * parts first is about 5. Well under the free 100,000, past which the sign-in in the same object would stop too.
 */
export const MAX_DAY = 60_000;
export const STAGED_COST = 5;

/** One record. `v` is its JSON, already made, so the server never builds or reads it; null for a removed one. */
export interface WireRow {
  c: string;
  p: number;
  v: string | null;
  /** In a push: when the person changed it, if a waiting command says so. The server's own clock caps it. */
  at?: number;
}

export interface SyncRequest {
  device: string;
  /** Which shared copy this is. null before the first answer. */
  epoch: string | null;
  /** The number of the last change this device has seen. */
  since: number;
  /** The version of the saved data. */
  version: number;
  /** What sends it. A shared copy that a PC has synced with is ready for the other devices. */
  kind?: DeviceKind;
  /** `seq` is the number of the last waiting command these rows hold. */
  push?: { seq: number; rows: WireRow[]; part?: { id: string; index: number; last: boolean } };
}

export type SyncAnswer =
  | { state: 'newer' }
  | { state: 'full' }
  | { state: 'ok'; epoch: string; head: number; version: number; applied: boolean; fresh: boolean; seen: number; rows: (WireRow & { at: number })[]; cursor: number; more: boolean };
