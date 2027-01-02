// Sync on this device: what to send, how to take what others did, and one round of both. A synced device keeps the
// BASE (the shared copy as it last saw it) and the OUTBOX (the commands run since). Current is the base, then the
// outbox, then the rows that stay here. When the server is further on, the outbox runs again on its newer copy.
// Pure but for `round`, which goes through the adapter's `sync` and an exchange function. Loaded only with import().
import { blankData } from './blank';
import { applyCommand, AUDIT_CAP, type Command, type CommandResult } from './commands';
import { fitsRow, isAppData, LISTS, SCHEMA_VERSION, type Ran, type Stored } from './data-adapter';
import { dayKey, weekStart } from './dates';
import type { Aside, Paused, SyncRecord, Unread, Waiting } from './device-store';
import { migrate, takesOut } from './migrate';
import { personNode, withMap } from './mind-map';
import { EVENT_CAP, fuelDay } from './neural-bus';
import { assemble, difference, identity, SINGLES, type Change, type Layout, type StoredRow } from './rows';
import { emptyMuscleSets, hardest, KAWING_ACTIVE_LIMIT, kawingActiveCount } from './rules';
import { mayBeKey, withoutSecrets } from './secrets';
import { isLocal, MAX_DAY, MAX_ROW, STAGED_COST, travel, type SyncAnswer, type SyncRequest, type WireRow } from './shared';
import { foldTopic } from './topic-commands';
import { foldName, linkId, topicIdFor, topicNames } from './topics';
import { MUSCLE_GROUPS, RELATION_KEYS } from './types';
import type { AppData, FuelDay, Habit, HabitLog, MuscleSets, Note, NoteLink, Person, Priority, Topic, WorkoutSession } from './types';

type Row = Record<string, unknown>;

const key = (c: string, p: number) => `${c}|${p}`;
const listAt = (data: AppData, path: string) => path.split('.').reduce<unknown>((o, k) => (o as Row)[k], data);
/** What names a record: its list and id. A single value has no id. */
const rowKey = (c: string, v: unknown) => `${c}|${SINGLES.includes(c) ? '' : identity(v)}`;
const find = (data: AppData, c: string, id: string): Row | undefined => {
  const value = listAt(data, c);
  return Array.isArray(value) ? (value as Row[]).find((r) => identity(r) === id) : ((value ?? undefined) as Row | undefined);
};

/** Equal as saved: the order of keys does not count, and a field left out is one that is undefined. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  return Object.keys({ ...a, ...b }).every((k) => same((a as Row)[k], (b as Row)[k]));
}

/* Rows */

/** A row as it travels: a person goes without keys. The device that has them keeps its own words. */
function travels(c: string, v: unknown): unknown {
  if (c !== 'people') return v;
  const clean = withoutSecrets(v);
  return same(clean, v) ? v : clean;
}

/** Whether a record was taken while people travelled otherwise than now, or is stale for its own reason. */
export const stale = (record: SyncRecord) => !!record.stale || !!record.people !== travel.people;
export const mark = (): Pick<SyncRecord, 'people'> => (travel.people ? { people: true } : {});

/** The rows of a layout that travel, by list and position. */
export function sharedRows(layout: Layout): Map<string, StoredRow> {
  const rows = new Map<string, StoredRow>();
  for (const [c, { list, at }] of Object.entries(layout)) {
    list.forEach((v, i) => { if (!isLocal(c, v)) rows.set(key(c, at[i]!), { c, p: at[i]!, v: travels(c, v) }); });
  }
  return rows;
}

const layoutOf = (rows: Iterable<StoredRow>): Layout => assemble([...rows].sort((a, b) => a.p - b.p), LISTS).layout;
/** The shared records of a layout as data. People are none, and the rest of this device's own rows are left out. */
export const dataOf = (layout: Layout): AppData => assemble([...sharedRows(layout).values()], LISTS).data as AppData;

/**
 * The rows of the base that are missing here only because a person here has a topic's name: the topic, and what links
 * to it. They count as unchanged, so that folding a topic into a person never takes it from the other devices.
 */
function folded(base: Layout, now: Layout): Set<string> {
  const out = new Set<string>();
  const names = new Set((now.people!.list as Person[]).flatMap((p) => [p.name, ...(p.also ?? [])]).map(foldName));
  if (!names.size) return out;
  const here = new Set((now.topics!.list as Topic[]).flatMap(topicNames).map(foldName));
  const gone = new Set<string>();
  const { topics, noteLinks } = base;
  (topics!.list as Topic[]).forEach((topic, i) => {
    const mine = topicNames(topic).map(foldName);
    // A topic whose name another topic here has went into that one, and its removal is sent.
    if (!mine.some((n) => names.has(n)) || mine.some((n) => here.has(n))) return;
    gone.add(`topic:${topic.id}`);
    out.add(key('topics', topics!.at[i]!));
  });
  const notes = new Set((now.notes!.list as Note[]).map((n) => n.id));
  (noteLinks!.list as NoteLink[]).forEach((link, i) => { if (gone.has(link.to) && notes.has(link.noteId)) out.add(key('noteLinks', noteLinks!.at[i]!)); });
  return out;
}

/** What to send: each shared row that differs from the base, null where the base has one and this device does not. */
export function outgoing(base: Layout, now: Layout): WireRow[] {
  const before = sharedRows(base);
  const after = sharedRows(now);
  const kept = folded(base, now);
  const rows: WireRow[] = [];
  for (const [id, { c, p, v }] of after) {
    const old = before.get(id);
    if (old && old.v === v) continue;
    const text = JSON.stringify(v);
    if (!old || JSON.stringify(old.v) !== text) rows.push({ c, p, v: text });
  }
  for (const [id, { c, p }] of before) if (!after.has(id) && !kept.has(id)) rows.push({ c, p, v: null });
  return rows;
}

/** The base with the server's rows applied. */
export function advance(base: Layout, rows: WireRow[]): Layout {
  const all = sharedRows(base);
  for (const { c, p, v } of rows) {
    const value: unknown = v === null ? null : JSON.parse(v);
    if (v === null || isLocal(c, value)) all.delete(key(c, p));
    else all.set(key(c, p), { c, p, v: value });
  }
  return layoutOf(all.values());
}

/** What the server holds after taking this device's rows: its shared rows, and the folded ones it never lost. */
export function sent(base: Layout, now: Layout): Layout {
  const rows = sharedRows(now);
  const old = sharedRows(base);
  for (const id of folded(base, now)) rows.set(id, old.get(id)!);
  return layoutOf(rows.values());
}

/**
 * A layout with no other row where a folded, a paused or an unreadable one stays in the shared copy: a new row there
 * would be sent over it.
 */
function avoid(layout: Layout, base: Layout, paused: Paused[] = [], unread: Unread[] = []): Layout {
  const taken = new Map<string, string | null>([...folded(base, layout)].map((id) => [id, null]));
  if (paused.length) {
    const names = new Set(paused.map((w) => `${w.c}|${w.id}`));
    for (const [at, { c, v }] of sharedRows(base)) if (names.has(rowKey(c, v))) taken.set(at, rowKey(c, v));
  }
  if (unread.length) {
    const held = sharedRows(base);
    // Where the base has a row there, it is the same record in an older form, which may stay.
    for (const { c, p } of unread) if (!held.has(key(c, p))) taken.set(key(c, p), null);
  }
  if (!taken.size) return layout;
  return Object.fromEntries(Object.entries(layout).map(([c, held]) => {
    let last = -Infinity;
    const at = held.at.map((p, i) => {
      let free = p > last ? p : last + 1;
      // A paused record may stay in its own place.
      const full = () => taken.has(key(c, free)) && taken.get(key(c, free)) !== rowKey(c, held.list[i]);
      while (full()) free = held.at[i + 1]! > free ? (free + held.at[i + 1]!) / 2 : free + 1;
      return (last = free);
    });
    return [c, at.every((p, i) => p === held.at[i]) ? held : { list: held.list, at }];
  }));
}

/** The lists that hold both shared rows and this device's own. Their order means nothing. */
const MIXED = ['mind.nodes', 'mind.edges', 'noteLinks'];

/**
 * Where the rows of `data` go: a row the base has stays at its position, and this device's own stay where they are
 * saved, so that taking one change does not write them all again. Gives the data in the order of those positions.
 */
export function settle(base: Layout, data: AppData, saved: Layout, paused?: Paused[], unread?: Unread[]): { data: AppData; layout: Layout } {
  const held = sharedRows(base);
  const own = Object.entries(saved).flatMap(([c, { list, at }]) => list.flatMap((v, i) => (isLocal(c, v) && !held.has(key(c, at[i]!)) ? [{ c, p: at[i]!, v }] : [])));
  const from = layoutOf([...held.values(), ...own]);
  let next = data;
  // People who travel share their list with the owner's own card, which does not.
  for (const path of travel.people ? [...MIXED, 'people'] : MIXED) {
    const place = new Map(from[path]!.list.map((v, i) => [identity(v), from[path]!.at[i]!]));
    const at = (row: unknown) => place.get(identity(row)) ?? Number.MAX_SAFE_INTEGER;
    next = put(next, path, [...(listAt(next, path) as unknown[])].sort((a, b) => at(a) - at(b)));
  }
  return { data: next, layout: avoid(difference(from, next, LISTS).layout, base, paused, unread) };
}

/** What to write to bring the saved rows from one layout to another. */
export function between(before: Layout, after: Layout): Change {
  const change: Change = { puts: [], gone: [] };
  for (const [c, { list, at }] of Object.entries(after)) {
    if (after[c] === before[c]) continue;
    const old = new Map(before[c]!.at.map((p, i) => [p, before[c]!.list[i]]));
    list.forEach((v, i) => {
      if (!old.has(at[i]!) || old.get(at[i]!) !== v) change.puts.push({ c, p: at[i]!, v });
      old.delete(at[i]!);
    });
    for (const p of old.keys()) change.gone.push([c, p]);
  }
  return change;
}

/** What turns the saved rows back into the base. */
export function undoOf(base: Layout, layout: Layout): SyncRecord['undo'] {
  const before = sharedRows(base);
  const after = sharedRows(layout);
  const undo: SyncRecord['undo'] = [];
  for (const [id, row] of before) if (!after.has(id) || after.get(id)!.v !== row.v) undo.push(row);
  for (const [id, { c, p }] of after) if (!before.has(id)) undo.push({ c, p });
  return undo;
}

/** The base: the saved rows with `undo` laid over them. */
export function lay(layout: Layout, undo: SyncRecord['undo']): Layout {
  const rows = sharedRows(layout);
  for (const row of undo) {
    if ('v' in row) rows.set(key(row.c, row.p), row as StoredRow);
    else rows.delete(key(row.c, row.p));
  }
  return layoutOf(rows.values());
}

/* This device's own rows */

/* People, when they travel */

const namesOf = (p: Person) => [p.name, ...(p.also ?? [])].map(foldName);
/** A name, an earlier name or a handle in common: what one device already forbids two people to share. */
const samePerson = (a: Person, b: Person) => (!!a.handle && a.handle === b.handle) || namesOf(a).some((n) => namesOf(b).includes(n));
const LISTED = ['tags', 'groups', 'knows', ...RELATION_KEYS] as const;

/** One person met twice: what `s` says, with what only `m` knows. */
function mergePerson(s: Person, m: Person): Person {
  const out: Person = { ...m, ...s, id: s.id };
  for (const field of LISTED) if (s[field] || m[field]) out[field] = union(s[field] ?? [], m[field] ?? []);
  const told = new Set(s.facts.map((f) => f.text));
  out.facts = [...s.facts, ...m.facts.filter((f) => !told.has(withoutSecrets(f.text)))];
  const also = union(s.also ?? [], [...(m.also ?? []), m.name]).filter((n) => foldName(n) !== foldName(s.name));
  if (also.length) out.also = also;
  return same(out, s) ? s : out;
}

/** This device's data with its people under the ids the shared copy knows them by, and what points at them moved along. */
function asShared(mine: AppData, shared: Person[], was: Person[] = []): { data: AppData; renamed: Map<string, string> } {
  const known = new Set([...shared, ...was].map((p) => p.id));
  const held = new Set(mine.people.map((p) => p.id));
  const renamed = new Map<string, string>();
  for (const m of mine.people) {
    if (m.is_self || known.has(m.id)) continue;
    const s = shared.find((p) => !p.is_self && !held.has(p.id) && samePerson(p, m));
    if (s) {
      renamed.set(m.id, s.id);
      held.add(s.id);
    }
  }
  if (!renamed.size) return { data: mine, renamed };
  const people = mine.people.map((p) => (renamed.has(p.id) ? { ...p, id: renamed.get(p.id)! } : p));
  const noteLinks = mine.noteLinks.map((l) => {
    const to = movedTo(l.to, renamed);
    return to === l.to ? l : { ...l, to, id: linkId(l.noteId, to) };
  });
  return { data: { ...mine, people, noteLinks: [...new Map(noteLinks.map((l) => [l.id, l])).values()] }, renamed };
}

const movedTo = (to: string, renamed: Map<string, string>) => (to.startsWith('person:') ? `person:${renamed.get(to.slice(7)) ?? to.slice(7)}` : to);

/** A waiting command, with the ids its people go by now. */
function moved(command: Command, renamed: Map<string, string>): Command {
  if (!renamed.size) return command;
  const id = (of: string) => renamed.get(of) ?? of;
  switch (command.type) {
    case 'person.save':
      return command.person.id ? { ...command, person: { ...command.person, id: id(command.person.id) } } : command;
    case 'person.remove':
      return { ...command, personId: id(command.personId) };
    case 'link.accept':
    case 'link.dismiss':
      return { ...command, to: movedTo(command.to, renamed) };
    default:
      return command;
  }
}

/** The shared people as this device holds them, then those the shared copy has never had. `was`: what it had before. */
function peopleOf(shared: Person[], mine: Person[], was?: Person[]): Person[] {
  const own = new Map(mine.map((p) => [p.id, p]));
  const known = new Set(was?.map((p) => p.id));
  const out = shared.map((p) => {
    const m = own.get(p.id);
    if (!m) return p;
    own.delete(p.id);
    // Sent without its keys: here it stays as typed.
    if (same(withoutSecrets(m), p)) return m;
    return known.has(p.id) ? p : mergePerson(p, m);
  });
  // One that was there and is gone was removed on another device.
  return [...out, ...[...own.values()].filter((p) => isLocal('people', p) || !known.has(p.id))];
}

/** Mind's people are those this device holds: a node for each, and none for one who is gone. */
function mapPeople(data: AppData): AppData {
  const ids = new Set(data.people.map((p) => `person:${p.id}`));
  const gone = (id: string) => id.startsWith('person:') && !ids.has(id);
  const nodes = data.mind.nodes.filter((n) => !gone(n.id));
  const edges = data.mind.edges.filter((e) => !gone(e.source) && !gone(e.target));
  const drawn = new Set(nodes.map((n) => n.id));
  const at = nodes.find((n) => n.id === 'hub:pulse')?.createdAt ?? new Date(0).toISOString();
  for (const person of data.people) {
    const node = personNode(person, at);
    if (drawn.has(node.id)) continue;
    nodes.push(node);
    edges.push({ id: `${node.id}>hub:network`, source: node.id, target: 'hub:network', kind: 'belongs' });
  }
  return { ...data, mind: { nodes, edges } };
}

/** The shared data with this device's own rows after it. */
function unfolded(shared: AppData, device: AppData, was?: AppData | null): AppData {
  const mine = travel.people ? asShared(device, shared.people, was?.people).data : device;
  const people = travel.people ? peopleOf(shared.people, mine.people, was?.people) : mine.people;
  // A link to a person made before people travelled is in no waiting command: it stays until it is sent.
  const sent = new Set([...shared.noteLinks, ...(was?.noteLinks ?? [])].map((l) => l.id));
  const unsent = (l: NoteLink) => travel.people && l.to.startsWith('person:') && !sent.has(l.id) && people.some((p) => `person:${p.id}` === l.to);
  const data = {
    ...shared,
    people,
    noteLinks: [...shared.noteLinks, ...mine.noteLinks.filter((l) => isLocal('noteLinks', l) || unsent(l))],
    mind: { nodes: [...shared.mind.nodes, ...mine.mind.nodes.filter((n) => isLocal('mind.nodes', n))], edges: [...shared.mind.edges, ...mine.mind.edges.filter((e) => isLocal('mind.edges', e))] },
  };
  return travel.people ? mapPeople(data) : data;
}

/** Topics with the name of a person here are folded into them, and the part of Mind made here is made again. */
function finish(data: AppData): AppData {
  let next = data;
  for (const topic of data.topics) {
    const names = new Set(topicNames(topic).map(foldName));
    const person = next.people.find((p) => [p.name, ...(p.also ?? [])].some((n) => names.has(foldName(n))));
    if (person) next = foldTopic(next, person, topic);
  }
  return withMap(next);
}

/** The shared data as this device holds it. */
export const withLocal = (shared: AppData, mine: AppData): AppData => finish(unfolded(shared, mine));

/** Puts back the exercises that are used and missing, from the first of `from` that has each. */
function putBack(data: AppData, used: string[], ...from: (AppData | null)[]): AppData {
  const have = new Set(data.body.exercises.map((e) => e.id));
  const back = [...new Set(used)].filter((id) => !have.has(id)).flatMap((id) => from.map((d) => d?.body.exercises.find((e) => e.id === id)).find(Boolean) ?? []);
  return back.length ? { ...data, body: { ...data.body, exercises: [...data.body.exercises, ...back] } } : data;
}

/* What is held back: too large for the shared copy, refused by the server, or unreadable here */

/** How often one record is tried before it is set aside. */
export const TRIES = 5;

/** A short mark of a row's content, to tell whether the record refused is the one here now. */
const markOf = (v: string) => {
  let hash = 2166136261;
  for (let i = 0; i < v.length; i += 1) hash = Math.imul(hash ^ v.charCodeAt(i), 16777619);
  return hash >>> 0;
};

/** The server counts bytes. A character is three at most, so most rows need no counting. */
const tooLarge = (v: string) => v.length * 3 > MAX_ROW && new TextEncoder().encode(v).length > MAX_ROW;

/**
 * Parts the rows to send from those that must wait: the ones too large, any the server cannot read (`refused`, by
 * place), and any set aside for having been refused too often. A record that waits is never sent as removed, so to the
 * other devices it stays as they have it. `counted` holds what this round has counted already, so that one round
 * counts a record once however often it sends.
 */
export function holdBack(rows: WireRow[], base: Layout, before: Paused[] = [], refused = new Set<string>(), counted?: Map<string, Paused>) {
  const waits = new Map<string, Paused>();
  const send: WireRow[] = [];
  const kept: WireRow[] = [];
  const removals: WireRow[] = [];
  for (const row of rows) {
    const { c, p, v, at } = row;
    if (v === null) {
      removals.push(row);
      continue;
    }
    const value: unknown = JSON.parse(v);
    const name = rowKey(c, value);
    // A person with what may be a key waits here until it is changed.
    const doubt = c === 'people' && mayBeKey(value);
    const id = name.slice(c.length + 1);
    const old = before.find((w) => w.c === c && w.id === id);
    const done = counted?.get(name);
    const mark = old?.why || refused.has(key(c, p)) ? markOf(v) : undefined;
    const same = old?.why === 'refused' && old.hash === mark;
    if (done && done.hash === markOf(v)) waits.set(name, done);
    else if (doubt || tooLarge(v) || refused.has(key(c, p)) || (same && old.tries! >= TRIES)) {
      // Its own time stays until it changes: a row with no time was not changed here.
      const wait: Paused = { c, id, size: v.length, at: old && (old.size === v.length || at === undefined) ? old.at : (at ?? Date.now()) };
      if (doubt) Object.assign(wait, { why: 'key' });
      else if (!tooLarge(v)) {
        const counts = counted && !same ? 1 : same ? old.tries! + (counted && refused.has(key(c, p)) ? 1 : 0) : 0;
        Object.assign(wait, { why: 'refused', tries: counts, hash: mark ?? markOf(v) });
        if (counted && refused.has(key(c, p))) counted.set(name, wait);
      }
      waits.set(name, wait);
    } else {
      send.push(row);
      continue;
    }
    kept.push(row);
  }
  if (removals.length || kept.length) {
    const old = sharedRows(base);
    // A row that waits may stand where the base has another record, since removed or moved. Its place is emptied, or
    // the server would keep that one for ever.
    for (const { c, p, at } of kept) {
      const was = old.get(key(c, p));
      if (was && !waits.has(rowKey(c, was.v))) send.push({ c, p, v: null, ...(at === undefined ? {} : { at }) });
    }
    for (const row of removals) {
      const was = old.get(key(row.c, row.p));
      // Gone from this place only because it moved. Removing it would take it from the other devices.
      (was && waits.has(rowKey(row.c, was.v)) ? kept : send).push(row);
    }
  }
  return { send, kept, paused: [...waits.values()] };
}

/** `next` with the base's version of each row that was not sent, except where its place was sent as empty. */
function keeping(next: Layout, base: Layout, { kept, send }: { kept: WireRow[]; send: WireRow[] }): Layout {
  if (!kept.length) return next;
  const rows = sharedRows(next);
  const old = sharedRows(base);
  const emptied = new Set(send.filter((row) => row.v === null).map((row) => key(row.c, row.p)));
  for (const { c, p } of kept) {
    const row = emptied.has(key(c, p)) ? undefined : old.get(key(c, p));
    if (row) rows.set(key(c, p), row);
    else rows.delete(key(c, p));
  }
  return layoutOf(rows.values());
}

/** A record's own name, for the person to know it by; empty when it has none. */
export function nameOf(record: unknown): string {
  const { title, name, label, blocks } = (record ?? {}) as { title?: unknown; name?: unknown; label?: unknown; blocks?: { text?: unknown }[] };
  const text = [title, name, label, blocks?.[0]?.text].find((v): v is string => typeof v === 'string' && v.trim() !== '') ?? '';
  const line = text.trim().split('\n')[0]!;
  return line.length > 40 ? `${line.slice(0, 39).trimEnd()}…` : line;
}

/** Lists that two changes of one record are joined in. Blocks only add up; of the others, what one side took out stays out. */
const ADDS_UP = ['blocks', 'tags', 'links', 'handles', 'history', 'also'];
const entry = (e: unknown) => (typeof e === 'string' ? e : identity(e));

/** Two changes of one record, field by field. Where both changed one field, the later wins. */
function merge(was: Row, theirs: Row, mine: Row, mineLater: boolean): { row: Row; lost: boolean } {
  const row: Row = { ...theirs };
  let lost = false;
  for (const field of Object.keys({ ...theirs, ...mine })) {
    const [w, t, m] = [was[field], theirs[field], mine[field]];
    if (same(m, t) || same(m, w)) continue;
    let value = m;
    if (!same(t, w)) {
      if (ADDS_UP.includes(field) && Array.isArray(t) && Array.isArray(m)) {
        const all = new Map([...t, ...m].map((e) => [entry(e), e as unknown]));
        if (field !== 'blocks' && Array.isArray(w)) {
          const [theirs, ours] = [new Set(t.map(entry)), new Set(m.map(entry))];
          for (const had of w.map(entry)) if (!theirs.has(had) || !ours.has(had)) all.delete(had);
        }
        value = [...all.values()];
        if (field === 'blocks') (value as { at: string }[]).sort((a, b) => a.at.localeCompare(b.at));
      } else {
        lost = true;
        if (!mineLater) continue;
      }
    }
    if (value === undefined) delete row[field];
    else row[field] = value;
  }
  return { row, lost };
}

/** `data` with this record in the place of the one with its id, in its order where it is new; null takes it out. */
function replace(data: AppData, c: string, id: string, row: Row | null): AppData {
  if (SINGLES.includes(c)) return put(data, c, row);
  const list = [...(listAt(data, c) as Row[])];
  const i = list.findIndex((r) => identity(r) === id);
  if (i >= 0) list.splice(i, 1, ...(row ? [row] : []));
  else if (row) {
    const at = ORDER[c] ? list.findIndex((other) => ORDER[c]!(other, row) > 0) : -1;
    list.splice(at < 0 ? list.length : at, 0, row);
  }
  return put(data, c, list);
}

/** Kawing never has a fifth: only tasks that came from this device (`mine`) are parked, the newest first. */
function noFifth(data: AppData, mine: Set<unknown>): AppData {
  const kawing = new Set(data.focus.projects.filter((p) => p.track === 'kawing').map((p) => p.id));
  const extra = data.focus.tasks
    .filter((t) => t.status === 'active' && kawing.has(t.projectId) && mine.has(t.id))
    .sort((x, y) => y.createdAt.localeCompare(x.createdAt))
    .slice(0, Math.max(0, kawingActiveCount(data) - KAWING_ACTIVE_LIMIT));
  return extra.length ? put(data, 'focus.tasks', data.focus.tasks.map((t) => (extra.includes(t) ? { ...t, status: 'parked' } : t))) : data;
}

/**
 * The paused records put back over `data`. Each is taken from what this device holds now: its changes are not in what
 * the server has, so running the outbox again cannot be relied on for them. Where another device touched one too, the
 * rules for a clash hold: a deletion wins, different fields both stay, the later change of one field wins.
 */
function restore(data: AppData, { paused, was, theirs, mine, times, lost }: { paused: Paused[]; was: AppData | null; theirs: AppData; mine: AppData; times: Map<string, number>; lost: Lost[] }) {
  let next = data;
  const still: Paused[] = [];
  for (const wait of paused) {
    const { c, id, at } = wait;
    const own = find(mine, c, id);
    // Deleted here: that goes the ordinary way.
    if (!own) continue;
    const before = was ? find(was, c, id) : undefined;
    const other = find(theirs, c, id);
    const lose = (reason: string) => void lost.push({ at: new Date(at).toISOString(), reason, list: c, met: other ?? own });
    let row: Row | null = own;
    if (!other) {
      if (before) {
        lose('Deleted on another device.');
        row = null;
      }
    } else if (!before || !same(other, before)) {
      const later = at >= (times.get(`${c}|${id}`) ?? 0);
      const merged = merge(before ?? {}, other, own, later);
      row = merged.row;
      // The one that did not last is the one copied aside.
      if (merged.lost) lost.push({ at: new Date(at).toISOString(), reason: later ? 'Replaced by a later change from this device.' : 'A later change from another device stands.', list: c, met: later ? other : own });
    }
    next = replace(next, c, id, row);
    // Where the other side's version stands, nothing of it is left to send.
    if (row && !(other && same(row, other))) still.push(wait);
  }
  return { data: noFifth(next, new Set(still.filter((w) => w.c === 'focus.tasks').map((w) => w.id))), paused: still };
}

/** Every record of a layout that is too large to be sent. */
const oversized = (layout: Layout, before: Paused[]) =>
  holdBack([...sharedRows(layout).values()].map(({ c, p, v }) => ({ c, p, v: JSON.stringify(v) })), layout, before).paused;

/** What was paused, with what is paused now in place of its older entry. */
const together = (before: Paused[], now: Paused[]) => [...new Map([...before, ...now].map((w) => [`${w.c}|${w.id}`, w])).values()];

/* The outbox */

/** A command as it waits: what it did here, said so that it does the same again. null for one that stays here. */
export function pin(command: Command, data: AppData, now: Date): Command | null {
  switch (command.type) {
    case 'person.save':
      return travel.people && !command.person.is_self ? command : null;
    case 'person.remove':
      return travel.people ? command : null;
    case 'link.accept':
    case 'link.dismiss':
      return !travel.people && command.to.startsWith('person:') ? null : command;
    case 'link.undo':
      return !travel.people && command.linkId.includes('>person:') ? null : command;
    case 'habit.toggle': {
      const date = command.date ?? dayKey(now);
      return { ...command, date, done: command.done ?? !data.rhythm.habits.find((h) => h.id === command.habitId)?.history.includes(date) };
    }
    case 'priority.toggle':
      return data.priority ? { ...command, of: { date: data.priority.date, title: data.priority.title } } : command;
    default:
      return command;
  }
}

/** The commands that ran here, numbered after `seq`, as the outbox keeps them. */
const waiting = (ran: Ran[], seq: number): Waiting[] =>
  ran.flatMap(({ command, waits = command, now, ids }) => (waits ? [{ command: waits, now: now.toISOString(), day: dayKey(now), ids }] : [])).map((w, i) => ({ seq: seq + i + 1, ...w }));

/** What a save on a joined device writes: the rows, and the record with its outbox. */
export function written(before: Layout, layout: Layout, change: Change, sync: SyncRecord, rev: number, ran: Ran[]) {
  const added = waiting(ran, sync.seq);
  const record: SyncRecord = { ...sync, rev, seq: sync.seq + added.length, outbox: [...sync.outbox, ...added] };
  if (stale(sync)) return { change, layout, record: { ...record, stale: true, since: 0, undo: [] } };
  const base = lay(before, sync.undo);
  const clear = avoid(layout, base, sync.paused, sync.unread);
  return { change: clear === layout ? change : between(before, clear), layout: clear, record: { ...record, undo: undoOf(base, clear) } };
}

/* Running the outbox again */

/** What a command changes that another device may have changed too. */
interface Aim {
  /** The records it changes, as rowKey names them, for their times. */
  rows: string[];
  /** The fields it sets. Without it nothing can clash, and the aim only dates its records. */
  read?: (data: AppData) => unknown;
  /** The command without what it sets here, or null when nothing is left of it. */
  without?: (command: Command) => Command | null;
  /** A deletion happens whatever was changed. */
  wins?: boolean;
}

const pick = (row: Row | undefined, fields?: readonly string[]) => (row && fields ? fields.map((f) => row[f]) : row);
const aim = (c: string, id: string, fields?: readonly string[]): Aim => ({ rows: [`${c}|${id}`], read: (d) => pick(find(d, c, id), fields) });
const dated = (c: string, id: string): Aim => ({ rows: [`${c}|${id}`] });
const deletion = (c: string, id: string): Aim => ({ ...aim(c, id), wins: true });
const unpatched = (fields: readonly string[]) => (command: Command): Command | null => {
  const patch = { ...(command as unknown as { patch: Row }).patch };
  for (const field of fields) delete patch[field];
  return Object.keys(patch).length ? ({ ...command, patch } as Command) : null;
};
/** An amount's target, unit and step are one field. */
const TASK_FIELDS = [['title'], ['due'], ['delegateTo'], ['status'], ['target', 'unit', 'step']];

function aimsOf(command: Command, now: Date, today = dayKey(now)): Aim[] {
  const day = ('date' in command && command.date) || today;
  switch (command.type) {
    // A person is saved as a whole, so the later save of one wins as a whole.
    case 'person.save':
      return command.person.id ? [aim('people', command.person.id)] : [];
    case 'person.remove':
      return [deletion('people', command.personId)];
    case 'task.update':
      return TASK_FIELDS.filter((fields) => fields.some((f) => (command.patch as Row)[f] !== undefined)).map((fields) => ({ ...aim('focus.tasks', command.taskId, fields), without: unpatched(fields) }));
    case 'task.progress':
      return [command.amount === undefined ? dated('focus.tasks', command.taskId) : aim('focus.tasks', command.taskId, ['amount'])];
    case 'task.complete':
      return [dated('focus.tasks', command.taskId)];
    case 'task.remove':
      return [deletion('focus.tasks', command.taskId)];
    case 'settings.update':
      return Object.keys(command.patch).map((field) => ({ ...aim('settings', '', [field]), without: unpatched([field]) }));
    case 'me.save':
      return [aim('settings', '', ['me'])];
    case 'agents.setAccess':
      return (['read', 'write'] as const).filter((f) => command[f] !== undefined).map((field) => ({
        ...aim('core.access', '', [field]),
        without: (c: Command) => {
          const next = { ...(c as typeof command) };
          delete next[field];
          return next.read === undefined && next.write === undefined ? null : next;
        },
      }));
    case 'priority.set':
      return [aim('priority', '')];
    case 'priority.toggle':
      return [dated('priority', '')];
    case 'sleep.log':
      return [aim('sleep', day, ['hours', 'quality'])];
    case 'meal.edit':
      return [aim('body.meals', command.mealId, ['name', 'kcal', 'proteinG', 'carbsG', 'fatG', 'slot', 'date'])];
    case 'meal.remove':
      return [deletion('body.meals', command.mealId)];
    case 'food.save':
      return command.food.id ? [aim('body.usuals', command.food.id, ['name', 'kcal', 'proteinG', 'carbsG', 'fatG'])] : [];
    case 'food.remove':
      return [deletion('body.usuals', command.foodId)];
    case 'kitchen.set':
      // Field by field, so that ticking a thing off on one device keeps the price typed on another.
      return command.items.flatMap(({ id, ...patch }) => Object.keys(patch).map((field) => ({
        ...aim('body.kitchen', id, [field]),
        without: (c: Command) => {
          const items = (c as typeof command).items.map((item) => (item.id === id ? (Object.fromEntries(Object.entries(item).filter(([key]) => key !== field)) as typeof item) : item)).filter((item) => Object.keys(item).length > 1);
          return items.length ? { ...(c as typeof command), items } : null;
        },
      })));
    case 'workout.edit':
      return [aim('body.sessions', command.sessionId, ['title', 'sets', 'run', 'durationMin', 'effort', 'note', 'date'])];
    case 'workout.remove':
      return [deletion('body.sessions', command.sessionId)];
    case 'exercise.save':
      // One added from the library is the same on every device, so nothing of it can clash.
      return command.exercise.id && !command.add ? [aim('body.exercises', command.exercise.id, ['name', 'primary', 'secondary'])] : [];
    case 'exercise.remove':
      return [deletion('body.exercises', command.exerciseId)];
    case 'routine.save': {
      const { id } = command.workout;
      // Its days are rows of the weekly split.
      return id ? [{ rows: [`body.workouts|${id}`], read: (d) => [find(d, 'body.workouts', id), d.body.split.filter((s) => s.workoutId === id).map((s) => s.weekday)] }] : [];
    }
    case 'routine.delete':
      return [deletion('body.workouts', command.workoutId)];
    case 'body.saveSnapshot':
      return [aim('body.monthly', command.snapshot.month)];
    case 'matrix.update':
      return [aim('focus.thesisMatrix', command.cellId, ['status', 'strengthMpa'])];
    case 'plan.slot':
      return [{ ...aim('body.split', command.splitId, ['weekday', 'time']), wins: !command.slot }];
    case 'fuel.setIntensity':
      // Only the level chosen by hand: a workout logged elsewhere raises the level without choosing one.
      return [aim('body.fuelDays', day, ['hand'])];
    case 'habit.add':
    case 'habit.set':
    case 'habit.skip':
    case 'habit.toggle': {
      const log = `${command.habitId}:${day}`;
      const rows = [`rhythm.logs|${log}`, `rhythm.habits|${command.habitId}`];
      if (command.type === 'habit.add') return [{ rows }];
      return [{
        rows,
        read: (d) => {
          const held = find(d, 'rhythm.logs', log) as HabitLog | undefined;
          return [held?.amount, held?.skipped, (find(d, 'rhythm.habits', command.habitId) as Habit | undefined)?.history.includes(day)];
        },
      }];
    }
    case 'habit.save':
      return command.habit.id ? [aim('rhythm.habits', command.habit.id, ['label', 'detail', 'icon', 'target', 'unit', 'step', 'days'])] : [];
    case 'habit.archive':
      return [aim('rhythm.habits', command.habitId, ['archivedOn'])];
    case 'topic.rename':
      // An earlier name that lost is kept as another name.
      return [{ ...aim('topics', command.topicId, ['name']), without: () => ({ type: 'topic.addName', topicId: command.topicId, name: command.name }) }];
    case 'topic.addName':
    case 'topic.removeName':
      return [dated('topics', command.topicId)];
    case 'topic.merge':
      return [dated('topics', command.topicId), dated('topics', command.intoId)];
    case 'link.accept':
    case 'link.dismiss':
      return [aim('noteLinks', linkId(command.noteId, command.to), ['state'])];
    case 'topic.gather':
      // Links are only added, so nothing here can clash.
      return command.noteIds.map((noteId) => dated('noteLinks', linkId(noteId, `topic:${topicIdFor(command.name, new Set())}`)));
    default:
      return [];
  }
}

/**
 * Puts on each row the time the person changed it, so that the later change can win whichever is sent first. A row
 * that changed on the side of a command takes the latest command's time, which is still earlier than the sending.
 */
function stamp(rows: WireRow[], outbox: Waiting[]): WireRow[] {
  const times = new Map<string, number>();
  let latest = 0;
  for (const { command, now } of outbox) {
    const at = new Date(now);
    latest = Math.max(latest, at.getTime());
    for (const { rows: ids } of aimsOf(command, at)) for (const id of ids) times.set(id, Math.max(at.getTime(), times.get(id) ?? 0));
  }
  if (!latest) return rows;
  return rows.map((row) => ({ ...row, at: (row.v === null ? undefined : times.get(rowKey(row.c, JSON.parse(row.v)))) ?? latest }));
}

/** Runs a command as it ran before: with its time and the ids it was given. */
function apply(data: AppData, command: Command, now: Date, ids: string[], today?: string): CommandResult {
  let used = 0;
  const newId = (prefix: string) => {
    const i = used++;
    // A new id only where there was none, or where the command now makes another kind of record.
    if (!ids[i]?.startsWith(`${prefix}-`)) ids[i] = `${prefix}-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    return ids[i]!;
  };
  try {
    return applyCommand(data, command, { now, newId, replay: true, ...(today ? { today } : {}) });
  } catch {
    return { ok: false, error: { code: 'invalid', message: 'That change could not be made again.' } };
  }
}

const REMOVALS: Command['type'][] = ['person.remove', 'task.remove', 'meal.remove', 'food.remove', 'workout.remove', 'exercise.remove', 'routine.delete', 'note.undoCapture', 'link.undo', 'topic.scatter'];
/** `data` with these commands run on it again. */
const rerun = (data: AppData, commands: Waiting[]): AppData =>
  commands.reduce((held, { command, now, day, ids }) => {
    const result = apply(held, command, new Date(now), [...ids], day);
    return result.ok ? result.data : held;
  }, data);

/** Refusals that lose nothing: the thing to remove is gone already, or a machine's words are no longer needed. */
const needless = (command: Command, code: string) =>
  // Both decided the same about a pair: nothing of this one is lost.
  code === 'done' || (command.type === 'note.addWords' && command.by === 'ai') || (code === 'not_found' && (REMOVALS.includes(command.type) || (command.type === 'plan.slot' && !command.slot)));

const exercisesOf = (command: Command): string[] => {
  if (command.type === 'workout.complete' || command.type === 'workout.edit') return command.sets.map((s) => s.exerciseId);
  if (command.type === 'routine.save') return command.workout.items.map((i) => i.exerciseId);
  return command.type === 'plan.start' ? command.split.flatMap((s) => s.exercises.map((e) => e.exerciseId)) : [];
};

/** A change that did not last, with the record it met. It is copied aside, never dropped. */
export interface Lost {
  /** Left out for a paused record, whose change is not a command any more. Then `list` says what `met` is. */
  command?: Command;
  list?: string;
  at: string;
  reason: string;
  met?: unknown;
}

/** When the server last saw each record change. */
function timesOf(changes: (WireRow & { at: number })[]): Map<string, number> {
  const times = new Map<string, number>();
  for (const { c, v, at } of changes) {
    if (v === null) continue;
    const id = rowKey(c, JSON.parse(v));
    times.set(id, Math.max(at, times.get(id) ?? 0));
  }
  return times;
}

/**
 * The outbox run again on the shared data as it is now. `was` is the shared data the commands last ran on, null when
 * that is not known, and `changes` are the server's rows since then, with their times.
 */
export function rebase({ was, base, changes, mine, outbox, paused = [], before = null }: { was: AppData | null; base: AppData; changes: (WireRow & { at: number })[]; mine: AppData; outbox: Waiting[]; paused?: Paused[]; before?: AppData | null }) {
  const times = timesOf(changes);
  const { renamed } = travel.people ? asShared(mine, base.people, was?.people) : { renamed: new Map<string, string>() };
  let data = unfolded(base, mine, was);
  // A paused record that the shared copy never had is put there first, or a command on it would find nothing and act
  // as if it had been deleted. Not one that a waiting command makes again. What it holds in the end is set below.
  for (const { c, id } of paused) {
    const own = find(mine, c, id);
    if (own && !find(base, c, id) && !(before && find(before, c, id)) && !outbox.some((w) => w.ids.includes(id))) data = replace(data, c, id, own);
  }
  const kept: Waiting[] = [];
  const lost: Lost[] = [];
  const noted = new Set<string>();

  for (const entry of outbox) {
    const now = new Date(entry.now);
    const ids = [...entry.ids];
    const lose = (reason: string, met: unknown) => void lost.push({ command: entry.command, at: entry.now, reason, met });
    // One made here that the shared copy already has: the two are merged above, and this has nothing left to make.
    if (entry.command.type === 'person.save' && !entry.command.person.id && renamed.has(ids[0]!)) continue;
    let command: Command | null = moved(entry.command, renamed);
    /** Fields both sides changed, where this command is the later. */
    const over: Aim[] = [];
    for (const goal of aimsOf(command, now, entry.day)) {
      if (!goal.read || (was && same(goal.read(was), goal.read(base)))) continue;
      if (goal.wins || Math.max(0, ...goal.rows.map((id) => times.get(id) ?? 0)) <= now.getTime()) {
        over.push(goal);
        continue;
      }
      // Theirs is later. Where both did the same, nothing is lost.
      const tried = apply(data, command, now, ids, entry.day);
      if (tried.ok && same(goal.read(tried.data), goal.read(data))) continue;
      lose('A later change from another device stands.', goal.read(base));
      command = goal.without?.(command) ?? null;
      if (!command) break;
    }
    if (command?.type === 'priority.set') {
      const { taskId, ...rest }: Extract<Command, { type: 'priority.set' }> = command;
      if (base.priority && base.priority.date > (entry.day ?? dayKey(now))) {
        lose('The priority is already set for a later day.', base.priority);
        command = null;
      } else if (taskId && !data.focus.tasks.some((t) => t.id === taskId)) command = rest;
    }
    if (command?.type === 'priority.toggle' && command.of && !(data.priority?.title === command.of.title && data.priority.date === command.of.date)) {
      lose('The priority is another one now.', data.priority);
      command = null;
    }
    if (!command) continue;

    data = putBack(data, exercisesOf(command), was, mine);
    const result = apply(data, command, now, ids, entry.day);
    if (!result.ok) {
      if (!needless(command, result.error.code)) lose(result.error.message, aimsOf(command, now, entry.day)[0]?.read?.(data));
      continue;
    }
    data = result.data;
    kept.push({ ...entry, command, ids });
    for (const goal of over) {
      const met = goal.read!(base);
      const id = `${goal.rows[0]}|${JSON.stringify(met)}`;
      if (noted.has(id) || same(goal.read!(data), met)) continue;
      noted.add(id);
      lose('Replaced by a later change from this device.', met);
    }
  }
  const own = restore(data, { paused, was: before, theirs: base, mine, times, lost });
  return { data: finish(own.data), outbox: kept, lost, paused: own.paused };
}

/**
 * A join's result with what was done while it was on its way run on it. `mine` is what the device holds now: people do
 * not wait in the outbox, so one saved meanwhile is only there.
 */
export function caughtUp(mine: AppData, base: Layout, since: Ran[] | Waiting[], seq: number, paused: Paused[] = []) {
  const outbox = since.length && 'seq' in since[0]! ? (since as Waiting[]) : waiting(since as Ran[], seq);
  const shared = dataOf(base);
  // What grew too large meanwhile is paused from the start.
  const all = together(paused, oversized(difference(null, mine, LISTS).layout, paused));
  return { ...rebase({ was: shared, base: shared, changes: [], mine, outbox, paused: all }), seq: outbox.at(-1)?.seq ?? seq };
}

/* Joining: a device with no base meets a shared copy that has data */

/**
 * A blank start made at the same time as this device's. Joining compares with it, so that every record counts as the
 * person's.
 */
function blankOf(data: AppData): AppData {
  const at = new Date(data.mind.nodes.find((n) => n.id === 'hub:pulse')?.createdAt ?? 0);
  return blankData(Number.isNaN(at.getTime()) ? new Date(0) : at);
}

type Merge = (s: Row, m: Row, a: Row | undefined, b: Row | undefined) => Row;

/** Joined lists keep their order, and what is added takes its place in these. */
const ORDER: Record<string, (a: Row, b: Row) => number> = {
  notes: (a, b) => String(b.createdAt).localeCompare(String(a.createdAt)),
  events: (a, b) => String(a.at).localeCompare(String(b.at)),
  'body.sessions': (a, b) => String(a.date).localeCompare(String(b.date)) || String(a.completedAt).localeCompare(String(b.completedAt)),
  sleep: (a, b) => String(a.date).localeCompare(String(b.date)),
  'body.monthly': (a, b) => String(a.month).localeCompare(String(b.month)),
};
/** devices, vault and telemetry are the shared copy's; weekly sums follow the sessions. */
const NOT_JOINED = ['core.devices', 'core.vault', 'core.telemetry', 'body.weekly'];

const union = (a: string[], b: string[]) => {
  const all = [...new Set([...a, ...b])];
  return all.length === a.length ? a : all;
};
const put = (data: AppData, path: string, value: unknown): AppData => {
  const [first, second] = path.split('.') as [keyof AppData, string?];
  return { ...data, [first]: second ? { ...(data[first] as object), [second]: value } : value };
};

function addSets(weekly: AppData['body']['weekly'], session: WorkoutSession, sign: 1 | -1) {
  const start = weekStart(session.date);
  const held = weekly.find((w) => w.weekStart === start);
  const sets: MuscleSets = { ...(held?.sets ?? emptyMuscleSets()) };
  for (const muscle of MUSCLE_GROUPS) sets[muscle] = Math.max(0, sets[muscle] + sign * (session.muscles[muscle] ?? 0));
  return held ? weekly.map((w) => (w === held ? { ...held, sets } : w)) : [...weekly, { weekStart: start, sets }].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

/**
 * The shared data with what is this device's own added: what the person made and changed here. Nothing shared is
 * removed, and joining again with the result changes nothing.
 */
export function join({ shared, mine: device }: { shared: AppData; mine: AppData }): AppData {
  const mine = travel.people ? asShared(device, shared.people).data : device;
  const [a, b] = [blankOf(mine), blankOf(shared)];
  /** Whether the person made or changed this row, or one field of it: whether a blank start lacks it. */
  const touched = (row: Row, was: Row | undefined, field?: string) => !same(field ? row[field] : row, field ? was?.[field] : was);
  /** Field by field: mine where it was changed here and the shared one is as a blank start has it. */
  const fields = (s: Row, m: Row, was: Row | undefined, theirWas: Row | undefined, skip: string[] = []) => {
    let out = s;
    for (const field of Object.keys({ ...s, ...m })) {
      if (skip.includes(field) || same(s[field], m[field]) || !touched(m, was, field) || touched(s, theirWas, field)) continue;
      out = { ...out, [field]: m[field] };
      if (m[field] === undefined) delete out[field];
    }
    return out;
  };
  const merges: Record<string, Merge> = {
    people: (s, m) => mergePerson(s as unknown as Person, m as unknown as Person) as unknown as Row,
    notes: (s, m, was, theirWas) => {
      const out = fields(s, m, was, theirWas, ['blocks', 'tags', 'links', 'handles']) as unknown as Note;
      const [theirs, ours] = [s as unknown as Note, m as unknown as Note];
      const have = new Set(theirs.blocks.map((x) => x.id));
      const more = ours.blocks.filter((x) => !have.has(x.id));
      const [tags, links, handles] = [union(theirs.tags, ours.tags), union(theirs.links, ours.links), union(theirs.handles, ours.handles)];
      if (!more.length && tags === theirs.tags && links === theirs.links && handles === theirs.handles) return out as unknown as Row;
      const blocks = more.length ? [...theirs.blocks, ...more].sort((x, y) => x.at.localeCompare(y.at)) : theirs.blocks;
      return { ...out, blocks, tags, links, handles } as unknown as Row;
    },
    'rhythm.habits': (s, m, was, theirWas) => {
      const out = fields(s, m, was, theirWas, ['history']);
      const had = new Set((was as Habit | undefined)?.history);
      const history = union((s as unknown as Habit).history, (m as unknown as Habit).history.filter((d) => !had.has(d)));
      return history === (s as unknown as Habit).history ? out : { ...out, history: [...history].sort() };
    },
    topics: (s, m, was, theirWas) => {
      const out = fields(s, m, was, theirWas, ['also']) as unknown as Topic;
      const ours = m as unknown as Topic;
      // A name that did not win is kept as another name.
      const also = union((s as unknown as Topic).also, [...ours.also, ours.name].filter((n) => n !== out.name));
      return (also === (s as unknown as Topic).also ? out : { ...out, also }) as unknown as Row;
    },
    'body.fuelDays': (s, m, was, theirWas) => {
      if (!touched(m, was)) return s;
      if (!touched(s, theirWas)) return m;
      const [theirs, ours] = [s as unknown as FuelDay, m as unknown as FuelDay];
      const next = fuelDay(theirs.date, hardest(theirs.intensity, ours.intensity)!, theirs.hand ?? ours.hand) as unknown as Row;
      return same(next, s) ? s : next;
    },
  };

  let out = shared;
  const fromMine = new Set<unknown>();
  // While people do not travel, isLocal keeps every one of them out below.
  for (const path of LISTS.filter((p) => !NOT_JOINED.includes(p))) {
    const byId = (data: AppData) => new Map((listAt(data, path) as Row[]).map((r) => [identity(r), r]));
    const [wasMine, wasTheirs] = [byId(a), byId(b)];
    const theirs = listAt(shared, path) as Row[];
    const place = new Map(theirs.map((r, i) => [identity(r), i]));
    let list = theirs;
    const added: Row[] = [];
    for (const row of listAt(mine, path) as Row[]) {
      if (isLocal(path, row)) continue;
      const id = identity(row);
      const i = place.get(id);
      if (i === undefined) {
        if (touched(row, wasMine.get(id))) added.push(row);
        continue;
      }
      const next = (merges[path] ?? fields)(theirs[i]!, row, wasMine.get(id), wasTheirs.get(id));
      if (next === theirs[i]) continue;
      if (list === theirs) list = [...theirs];
      list[i] = next;
      if (next.status !== theirs[i]!.status) fromMine.add(id);
    }
    if (added.length) {
      list = [...list];
      for (const row of added) {
        const at = ORDER[path] ? list.findIndex((other) => ORDER[path]!(other, row) > 0) : -1;
        list.splice(at < 0 ? list.length : at, 0, row);
        fromMine.add(identity(row));
      }
    }
    if (path === 'events' && list.length > EVENT_CAP) list = list.slice(-EVENT_CAP);
    if (path === 'core.audit' && list.length > AUDIT_CAP) list = list.slice(-AUDIT_CAP);
    if (list !== theirs) out = put(out, path, list);
  }

  // Only the sessions that are new or differ move the weekly sums, so a second join adds nothing.
  const before = new Map(shared.body.sessions.map((s) => [s.id, s]));
  let { weekly } = out.body;
  for (const session of out.body.sessions) {
    const old = before.get(session.id);
    if (old && old.date === session.date && same(old.muscles, session.muscles)) continue;
    if (old) weekly = addSets(weekly, old, -1);
    weekly = addSets(weekly, session, 1);
  }
  if (weekly !== out.body.weekly) out = put(out, 'body.weekly', weekly);

  // The later day's priority; on one day, the shared one.
  const priority = (s: Priority | null, m: Priority | null): Priority | null => (m && s ? (m.date > s.date ? m : s) : s ?? m);
  const single = (path: string) => fields(listAt(shared, path) as Row, listAt(mine, path) as Row, listAt(a, path) as Row, listAt(b, path) as Row);
  for (const path of ['settings', 'core.access']) out = put(out, path, single(path));
  out = { ...out, priority: priority(shared.priority, mine.priority) };

  out = noFifth(out, fromMine);

  const used = [...out.body.sessions.flatMap((s) => s.sets), ...out.body.split.flatMap((s) => s.exercises), ...out.body.workouts.flatMap((w) => w.items)];
  return withLocal(putBack(out, used.map((u) => u.exerciseId), mine), device);
}

/* One round */

export type Exchange = (request: SyncRequest) => Promise<SyncAnswer>;

/** What the device holds, as one step of a round sees it. */
export interface Held {
  data: AppData;
  layout: Layout;
  /** null when not joined, or when an upgrade lost track of it. */
  base: Layout | null;
  record: SyncRecord | null;
  rev: number;
  device: string;
  /** Goes up with each reset or restore. */
  resets: number;
}

export interface Taken {
  rev: number;
  device: string;
  data: AppData;
  base: Layout;
  epoch: string;
  since: number;
  seq: number;
  outbox: Waiting[];
  paused?: Paused[];
  unread?: Unread[];
  aside?: Pick<Aside, 'reason' | 'text'>;
}

/** The adapter's side of a round. Each step waits its turn with the changes, and none uses the network. */
export interface LocalSync {
  /** How many changes wait to be sent; 0 while not joined. */
  count(): Promise<number>;
  /** null while nothing can be saved. */
  peek(): Promise<Held | null>;
  /** The server took what `peek` gave: the outbox up to `seq` is done, and `base` is what it holds now. */
  confirm(taken: { device: string; seq: number; epoch: string; since: number; base: Layout; paused?: Paused[]; unread?: Unread[] }): Promise<void>;
  /** The person asks for a record set aside to be tried again. */
  retry(c: string, id: string): Promise<void>;
  /** Puts a rebased or joined result in place, unless something changed since `rev`. */
  take(taken: Taken): Promise<boolean>;
  /** Keeps a copy of the shared data as it was before an upgrade, unless the same one is kept already. */
  keep(text: string): Promise<void>;
}

/** `paused`: the names of what is too large to send, empty for one without a name. */
export type RoundResult = { ok: true; waiting: number; lost: number; paused?: string[]; held?: HeldBack[] } | { ok: false; reason: 'newer' | 'erased' | 'full' | 'big' | 'damaged' | 'later' | 'volatile' };

const TURNS = 10;
const PART_ROWS = 300;
const PART_SIZE = 400 * 1024;

/** What waits, as one push; null when there is nothing, or no base to compare with. */
export function pushOf({ layout, base, record, device }: Held): SyncRequest | null {
  if (!record || !base) return null;
  const rows = holdBack(stamp(outgoing(base, layout), record.outbox), base, record.paused).send;
  return rows.length ? { device, epoch: record.epoch, since: record.since, version: SCHEMA_VERSION, push: { seq: record.seq, rows } } : null;
}

/** Sends a push, in parts when it is large. */
async function send(exchange: Exchange, request: SyncRequest, rows: WireRow[], seq: number): Promise<SyncAnswer | { state: 'big' }> {
  if (!rows.length) return exchange(request);
  // Parts that can never all fit would use up the day, every day, and stop the other devices too.
  if (rows.length * STAGED_COST > MAX_DAY) return { state: 'big' };
  const parts: WireRow[][] = [[]];
  let size = 0;
  for (const row of rows) {
    const length = row.v?.length ?? 0;
    const full = parts.at(-1)!;
    if (full.length >= PART_ROWS || (full.length && size + length > PART_SIZE)) {
      parts.push([]);
      size = 0;
    }
    parts.at(-1)!.push(row);
    size += length;
  }
  const id = parts.length > 1 ? crypto.randomUUID() : null;
  let answer!: SyncAnswer;
  const left: [string, number][] = [];
  let missed = 0;
  for (const [index, part] of parts.entries()) {
    answer = await exchange({ ...request, push: { seq, rows: part, ...(id ? { part: { id, index, last: index === parts.length - 1 } } : {}) } });
    if (answer.state !== 'ok') break;
    left.push(...(answer.refusedRows ?? []));
    missed += answer.refused ?? 0;
  }
  return answer.state === 'ok' && missed ? { ...answer, refused: missed, refusedRows: left } : answer;
}

/** The server could not read what was sent. */
const unreadable = (error: unknown) => !!(error as { unreadable?: boolean } | null)?.unreadable;

/** Whether the server can read these rows. The try names a copy the server does not have, so it takes none of them. */
async function readable(exchange: Exchange, { device, version }: SyncRequest, rows: WireRow[]): Promise<boolean> {
  try {
    await exchange({ device, epoch: 'no-copy-at-all', since: 0, version, push: { seq: 0, rows } });
    return true;
  } catch (error) {
    if (!unreadable(error)) throw error;
    return false;
  }
}

/** The rows the server cannot read, found by halving. */
async function culprits(exchange: Exchange, request: SyncRequest, rows: WireRow[]): Promise<WireRow[]> {
  if (await readable(exchange, request, rows)) return [];
  if (rows.length <= 1) return rows;
  const half = Math.ceil(rows.length / 2);
  return [...(await culprits(exchange, request, rows.slice(0, half))), ...(await culprits(exchange, request, rows.slice(half)))];
}

/** Sends what can go of `rows`, and says what waits. A row the server cannot read waits too, and the rest still go. */
async function offer(exchange: Exchange, request: SyncRequest, rows: WireRow[], base: Layout, before: Paused[] | undefined, seq: number, counted = new Map<string, Paused>()) {
  let parts = holdBack(rows, base, before, new Set(), counted);
  const sendParts = async () => {
    const answer = await send(exchange, request, parts.send, seq);
    if (answer.state !== 'ok' || !answer.refused) return { ...parts, answer };
    // The server took the rest. What it left out waits here, like any record it will not take. Where it does not name
    // them all, any row may be one of them: the whole push waits as unsent, so that none is taken for sent.
    const named = (answer.refusedRows ?? []).map(([c, p]) => key(c, p));
    const left = named.length < answer.refused ? parts.send.map(({ c, p }) => key(c, p)) : named;
    return { ...holdBack(rows, base, before, new Set(left), counted), answer };
  };
  try {
    return await sendParts();
  } catch (error) {
    // Refused without any row too: it is not one of them.
    if (!unreadable(error) || !parts.send.length || !(await readable(exchange, request, []))) throw error;
    const bad = await culprits(exchange, request, parts.send);
    if (!bad.length) throw error;
    parts = holdBack(rows, base, before, new Set(bad.map((row) => key(row.c, row.p))), counted);
    return await sendParts();
  }
}

/**
 * The changes that can be used, and those that cannot, kept as they came. Each of the latter is read again once a
 * round (`seen`), a few times over: a newer app may manage. A newer row at the same place takes its place.
 */
function sortOut(changes: (WireRow & { at: number })[], unread: Unread[], version: number, seen: Set<string>) {
  const place = (row: { c: string; p: number }) => key(row.c, row.p);
  const next = new Map(unread.map((row) => [place(row), row]));
  const usable: (WireRow & { at: number })[] = [];
  for (const row of changes) {
    // An older copy is upgraded as a whole first, so only rows of this version are judged one by one.
    if (version !== SCHEMA_VERSION || row.v === null || fitsRow(row.c, row.v)) {
      next.delete(place(row));
      usable.push(row);
    } else if (next.get(place(row))?.v !== row.v) {
      next.set(place(row), { c: row.c, p: row.p, v: row.v, at: row.at, tries: 0 });
    }
  }
  for (const [at, row] of next) {
    if (row.tries >= TRIES || seen.has(at)) continue;
    seen.add(at);
    if (version === SCHEMA_VERSION && fitsRow(row.c, row.v)) {
      next.delete(at);
      usable.push({ c: row.c, p: row.p, v: row.v, at: row.at });
    } else next.set(at, { ...row, tries: row.tries + 1 });
  }
  return { usable, unread: [...next.values()] };
}

/** What a person is told about one record that is held back. */
export interface HeldBack {
  c: string;
  /** The record's id, or for one that could not be read, its place in the shared copy. */
  id: string;
  name: string;
  why: 'big' | 'refused' | 'key' | 'unreadable';
  tries: number;
}

const parsed = (v: string): unknown => {
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
};

const heldBack = (data: AppData, paused: Paused[], unread: Unread[]): HeldBack[] => [
  ...paused.map(({ c, id, why, tries }): HeldBack => ({ c, id, name: nameOf(find(data, c, id)), why: why ?? 'big', tries: tries ?? 0 })),
  ...unread.map(({ c, p, v, tries }): HeldBack => ({ c, id: String(p), name: nameOf(parsed(v)), why: 'unreadable', tries })),
];

/** One held record as text, to be saved as a file: what this device has, or for one it could not read, what came. */
export function heldText(held: Held, { c, id, why }: HeldBack): string | null {
  if (why === 'unreadable') return held.record?.unread?.find((row) => row.c === c && String(row.p) === id)?.v ?? null;
  const record = find(held.data, c, id);
  return record ? JSON.stringify(record, null, 2) : null;
}

/** The shared data in a layout, upgraded to this app's version; null when it cannot be used. */
function readShared(layout: Layout, version: number): AppData | null {
  try {
    const data = version < SCHEMA_VERSION ? migrate(version, dataOf(layout)) : dataOf(layout);
    return data && isAppData(data) ? data : null;
  } catch {
    return null;
  }
}

/**
 * Keeps an older shared copy as it was, before this version takes anything out of it: what is in it may be nowhere
 * else. False when it could not be kept, and then the copy is left alone.
 */
async function keepOld(local: LocalSync, layout: Layout, version: number): Promise<boolean> {
  if (version >= SCHEMA_VERSION) return true;
  const data = dataOf(layout);
  if (!takesOut(version, data)) return true;
  try {
    await local.keep(JSON.stringify({ version, data }));
    return true;
  } catch {
    return false;
  }
}

/** A device's own data as a backup file, to copy aside before it joins. */
const copy = (data: AppData) => JSON.stringify({ version: SCHEMA_VERSION, savedAt: new Date().toISOString(), data } satisfies Stored);

/** Syncs until everything is sent and seen. An exchange that throws passes on; nothing waiting is lost by it. */
export async function round(local: LocalSync, exchange: Exchange): Promise<RoundResult> {
  const empty = layoutOf([]);
  let lost = 0;
  let first: Held | null = null;
  /** What is held back, by name, and in full for the screen. */
  let names: string[] = [];
  let items: HeldBack[] = [];
  const done = (): RoundResult => ({ ok: true, waiting: 0, lost, ...(names.length ? { paused: names } : {}), ...(items.length ? { held: items } : {}) });
  /** Counted this round already, so that a record refused or unreadable counts once however many turns it takes. */
  const counted = new Map<string, Paused>();
  const seen = new Set<string>();
  let unreadNow: Unread[] | undefined;
  /** All the server holds has been taken here. */
  let caught = false;
  for (let turn = 0; turn < TURNS; turn += 1) {
    const held = await local.peek();
    if (!held) return { ok: false, reason: 'volatile' };
    // A reset or a restore turns sync off: a round under way must neither put the old data back nor send the new.
    if (first && (held.resets !== first.resets || (first.record && !held.record))) return { ok: false, reason: 'later' };
    first ??= held;
    const { data, layout, base, record, rev, device } = held;
    const all = record && base ? stamp(outgoing(base, layout), record.outbox) : [];
    const parts = holdBack(all, base ?? empty, record?.paused, new Set(), counted);
    const rows = parts.send;
    const tell = (waits: Paused[]) => {
      names = waits.map(({ c, id }) => nameOf(find(data, c, id)));
      items = heldBack(data, waits, unreadNow ?? record?.unread ?? []);
    };
    tell(parts.paused);
    if (caught && record && !rows.length && !record.outbox.length) return done();

    const request: SyncRequest = { device, epoch: record?.epoch ?? null, since: record && base ? record.since : 0, version: SCHEMA_VERSION };
    const offered = await offer(exchange, request, all, base ?? empty, record?.paused, record?.seq ?? 0, counted);
    let { answer } = offered;
    tell(offered.paused);
    if (answer.state !== 'ok') return { ok: false, reason: answer.state };
    if (answer.applied) {
      await local.confirm({ device, seq: record!.seq, epoch: answer.epoch, since: answer.head, base: keeping(sent(base!, layout), base!, offered), paused: offered.paused, unread: unreadNow });
      caught = true;
      continue;
    }
    const { epoch, fresh } = answer;
    const changes = [...answer.rows];
    while (answer.more) {
      const next = await exchange({ ...request, epoch, since: answer.cursor });
      if (next.state !== 'ok') return { ok: false, reason: next.state };
      // Emptied between two pages: from the start again.
      if (next.fresh) break;
      answer = next;
      changes.push(...next.rows);
    }
    if (answer.more) continue;
    const sorted = sortOut(changes, unreadNow ?? record?.unread ?? [], answer.version, seen);
    unreadNow = sorted.unread;
    items = heldBack(data, offered.paused, unreadNow);

    // No base here, or another shared copy than the one it was from: join, which never removes anything here.
    if (!record || fresh || epoch !== record.epoch || !answer.head) {
      const theirs = advance(empty, sorted.usable);
      let joined = data;
      let at = layout;
      let paused = together(record?.paused ?? [], oversized(layout, record?.paused ?? []));
      // An empty copy takes everything as it is.
      if (answer.head) {
        const shared = readShared(theirs, answer.version);
        if (!shared) return { ok: false, reason: 'damaged' };
        if (!(await keepOld(local, theirs, answer.version))) return { ok: false, reason: 'volatile' };
        // A paused record is this device's own to the last field, whatever the join makes of it.
        const own = restore(join({ shared, mine: data }), { paused, was: null, theirs: shared, mine: data, times: timesOf(sorted.usable), lost: [] });
        joined = own.data;
        paused = own.paused;
        if (!isAppData(joined)) return { ok: false, reason: 'damaged' };
        at = settle(theirs, joined, layout, paused, unreadNow).layout;
      }
      const out = outgoing(theirs, at);
      let since = answer.cursor;
      let waits = holdBack(out, theirs, paused);
      if (out.length) {
        const pushed = await offer(exchange, { device, epoch, since, version: SCHEMA_VERSION }, out, theirs, paused, record?.seq ?? 0, counted);
        if (pushed.answer.state !== 'ok') return { ok: false, reason: pushed.answer.state };
        if (!pushed.answer.applied && pushed.send.length) continue;
        if (pushed.answer.applied) since = pushed.answer.head;
        waits = pushed;
      }
      names = waits.paused.map(({ c, id }) => nameOf(find(joined, c, id)));
      items = heldBack(joined, waits.paused, unreadNow);
      // The device keeps the result only now that the server has it.
      caught = await local.take({ rev, device, data: joined, base: keeping(sent(theirs, at), theirs, waits), epoch, since, seq: record?.seq ?? 0, outbox: [], paused: waits.paused, unread: unreadNow, aside: { reason: 'joined', text: copy(data) } });
      continue;
    }

    // What the server took already must not run again, so it leaves the outbox first.
    const outbox = record.outbox.filter((w) => w.seq > (answer as Extract<SyncAnswer, { state: 'ok' }>).seen);
    // Rows that cannot be read count as changes: they are taken in like any other, so that the server sees this device
    // has had them and takes from it again, and so that nothing new here is left standing on their places.
    if (base && !changes.length && outbox.length === record.outbox.length) {
      // Not taken though nothing was missed: once more.
      if (offered.send.length) continue;
      // Nothing to send or take. A count that went up, or a row that could not be read, is still to be kept.
      const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
      if (!record.outbox.length && same(offered.paused, record.paused ?? []) && same(sorted.unread, record.unread ?? []) && answer.cursor === record.since) return done();
      // Commands that left nothing to send, or only what is paused.
      await local.confirm({ device, seq: record.seq, epoch, since: answer.cursor, base: keeping(sent(base, layout), base, offered), paused: offered.paused, unread: sorted.unread });
      caught = true;
      continue;
    }
    const theirs = advance(base ?? empty, sorted.usable);
    const shared = readShared(theirs, answer.version);
    if (!shared) return { ok: false, reason: 'damaged' };
    if (!(await keepOld(local, theirs, answer.version))) return { ok: false, reason: 'volatile' };
    // What the server took from here is no other device's change, so it counts as known before the rest.
    const was = base && rerun(dataOf(base), record.outbox.filter((w) => !outbox.includes(w)));
    const paused = together(record.paused ?? [], base ? offered.paused : oversized(layout, record.paused ?? []));
    const next = rebase({ was, base: shared, changes: sorted.usable, mine: data, outbox, paused, before: base && dataOf(base) });
    if (!isAppData(next.data)) return { ok: false, reason: 'damaged' };
    caught = await local.take({
      rev, device, data: next.data, base: theirs, epoch, since: answer.cursor, seq: record.seq, outbox: next.outbox, paused: next.paused, unread: sorted.unread,
      ...(next.lost.length ? { aside: { reason: 'conflict' as const, text: JSON.stringify(next.lost) } } : {}),
    });
    if (caught) lost += next.lost.length;
  }
  return { ok: false, reason: 'later' };
}
