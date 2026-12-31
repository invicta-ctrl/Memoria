// What stays on a device, and what travels between a device and the shared copy. The app and the Worker both use it,
// so it imports nothing that runs.

import type { DeviceKind } from './account-api';

/**
 * People travel between the owner's devices, and to a hub, only when this is on (docs/sync/step-3-people.md). It stays
 * off until the owner says yes. Tests turn it on.
 */
export const travel = { people: false };

/**
 * The one place that says what never leaves a device: the part of Mind that each device makes for itself from its saved
 * records (which also says who a person is), the owner's own card, which has its own route, and, while people do not
 * travel, people and the links made to them. Change it here only.
 */
export function isLocal(c: string, v: unknown): boolean {
  const row = (v ?? {}) as { kind?: unknown; source?: unknown; target?: unknown; to?: unknown; is_self?: unknown };
  if (c === 'people') return !travel.people || row.is_self === true;
  if (c === 'mind.nodes') return !['hub', 'workout', 'task'].includes(String(row.kind));
  if (c === 'mind.edges') return !(/^(workout|task):/.test(String(row.source)) && String(row.target).startsWith('hub:'));
  return c === 'noteLinks' && !travel.people && String(row.to).startsWith('person:');
}

/*
 * What a hub may read and write. A phone or web session takes everything. The server decides which a reader is from its
 * session, never from what a request says.
 */
export type Scope = 'pocket' | 'knowledge';
export type Knowledge = 'note' | 'tag' | 'link' | 'mute_tombstone' | 'heartbeat' | 'person';

/**
 * The fields of a knowledge record that a hub is shown and may change, by list. A list that is not here is pocket, and so
 * is every list made later until it is added. A link's reason is not here: it can name a project or a person.
 */
export const KNOWLEDGE_FIELDS: Readonly<Record<string, readonly string[]>> = {
  notes: ['id', 'createdAt', 'date', 'source', 'durationSec', 'blocks', 'tags', 'links', 'handles', 'private'],
  topics: ['id', 'name', 'also', 'createdAt'],
  noteLinks: ['id', 'noteId', 'to', 'state', 'by', 'at'],
  'core.devices': ['id', 'name', 'kind', 'lastSeen', 'batteryPct'],
  // Not the owner's own picture and birth date: that card never travels this way.
  people: ['id', 'type', 'name', 'also', 'tags', 'groups', 'closeness', 'knows', 'partner', 'parent', 'child', 'sibling', 'relative', 'friend', 'classmate', 'coworker', 'mentor', 'ring', 'handle', 'private', 'facts'],
};

/** Which knowledge a record is, or null for a pocket one. A link is knowledge only between notes, topics and tags. */
export function knowledgeOf(c: string, v: unknown): Knowledge | null {
  const row = (v ?? {}) as { to?: unknown; state?: unknown };
  if (c === 'notes') return 'note';
  if (c === 'topics') return 'tag';
  if (c === 'core.devices') return 'heartbeat';
  if (c === 'people') return isLocal(c, v) ? null : 'person';
  if (c !== 'noteLinks' || isLocal(c, v) || !/^(note|topic|tag|person|card):/.test(String(row.to))) return null;
  // "Not related" is the person's lasting no to a pair.
  return row.state === 'linked' ? 'link' : row.state === 'dismissed' ? 'mute_tombstone' : null;
}

/**
 * A record marked private does not reach the shared copy: neither a Cortex record nor anything a hub sends. The owner's
 * rule of 2026-12-31 lets a private note of up to 64 KB, and a private card, travel once the PC's own gates are proven;
 * until then this stays on. Change it here only.
 */
export const PRIVATE_STAYS = true;
/** What the server asks. Tests open it. */
export const gate = { privateStays: PRIVATE_STAYS };
/** The longest private note that may travel, as JSON, in bytes. */
export const PRIVATE_MAX = 65_536;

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
  | { state: 'erased' }
  | { state: 'ok'; epoch: string; head: number; version: number; applied: boolean; fresh: boolean; seen: number; rows: (WireRow & { at: number })[]; cursor: number; more: boolean; refused?: number; refusedRows?: [string, number][]; places?: Record<string, [number, number] | null> };
