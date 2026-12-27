// Suggested links, by rule: a note that names a thing in its words, or shares two rare marks with another note.
// Nothing here changes anything; the person accepts or refuses each one. No model and no network.
import { findNames, nameIndex, textWords, type NameIndex } from './names';
import { noteTitle } from './notes';
import { COMMON_MARK, fold } from './recall';
import { byDate, linkId, noteKeys, subject, subjects } from './topics';
import type { AppData, Note } from './types';

export interface Suggestion {
  to: string;
  title: string;
  /** In a few words. */
  why: string;
}

const said = new WeakMap<Note, string[][]>();
/** The person's own words in a note. Names in someone else's or an AI's words suggest nothing. */
function ownWords(note: Note): string[][] {
  let words = said.get(note);
  if (!words) said.set(note, (words = note.blocks.filter((b) => b.by === 'me').flatMap((b) => textWords(b.text))));
  return words;
}

const indexes = new WeakMap<AppData, NameIndex>();
/** Every topic, person and project by each name, a person also by handle and by a first name nobody else has. */
function known(data: AppData): NameIndex {
  let index = indexes.get(data);
  if (index) return index;
  const people = new Map(data.people.map((p) => [p.id, p]));
  const first = (name: string) => fold(name.split(' ')[0]!);
  const firsts = new Map<string, number>();
  for (const p of data.people) firsts.set(first(p.name), (firsts.get(first(p.name)) ?? 0) + 1);
  const all = subjects(data);
  const rank = { person: 0, project: 1, topic: 2, tag: 3 };
  // As a [[link]] resolves them: a person before a project, and both before a topic. First names come last.
  const names = all.sort((a, b) => rank[a.kind] - rank[b.kind]).flatMap((thing) => [...thing.names, people.get(thing.id)?.handle ?? ''].map((name) => [name, thing.key] as const));
  for (const thing of all) if (thing.kind === 'person' && firsts.get(first(thing.title)) === 1) names.push([thing.title.split(' ')[0]!, thing.key]);
  indexes.set(data, (index = nameIndex(names)));
  return index;
}

/** Pairs already decided, either way. */
const decided = (data: AppData) => new Set(data.noteLinks.map((l) => l.id));

/** The things named in a note's words that it is not linked to and that were not refused. */
function namedBy(data: AppData, note: Note, mine: Set<string>, done: Set<string>): [key: string, name: string][] {
  return [...findNames(ownWords(note), known(data))].filter(([key]) => !mine.has(key) && !done.has(linkId(note.id, key)));
}

export function suggestionsFor(data: AppData, note: Note, limit = 3): Suggestion[] {
  const keys = noteKeys(data);
  const mine = keys.get(note.id);
  if (!mine) return [];
  const done = decided(data);
  const title = (key: string) => subject(data, key)?.title ?? key;
  const named = namedBy(data, note, mine, done).slice(0, limit).map(([to, name]) => ({ to, title: title(to), why: `Names “${name}”` }));
  if (named.length >= limit) return named;

  const uses = new Map<string, number>();
  for (const joined of keys.values()) for (const key of joined) uses.set(key, (uses.get(key) ?? 0) + 1);
  const rare = [...mine].filter((key) => !key.startsWith('note:') && uses.get(key)! <= COMMON_MARK);
  if (rare.length < 2) return named;
  const near = data.notes
    .flatMap((other) => {
      if (other === note || mine.has(`note:${other.id}`) || done.has(linkId(note.id, `note:${other.id}`))) return [];
      const shared = rare.filter((key) => keys.get(other.id)!.has(key));
      return shared.length < 2 ? [] : [{ other, shared }];
    })
    .sort((a, b) => b.shared.length - a.shared.length || byDate(a.other, b.other))
    .slice(0, limit - named.length)
    .map(({ other, shared }) => ({ to: `note:${other.id}`, title: noteTitle(other), why: `Shares ${shared.slice(0, 2).map(title).join(', ')}` }));
  return [...named, ...near];
}

/** The notes that name a thing in their words without being linked to it, newest first. Refused ones stay away. */
export function mentionsOf(data: AppData, key: string): Note[] {
  if (!subject(data, key)) return [];
  const index = key.startsWith('tag:') ? nameIndex([[key.slice(4), key]]) : known(data);
  const keys = noteKeys(data);
  const done = decided(data);
  return data.notes.filter((note) => !keys.get(note.id)!.has(key) && !done.has(linkId(note.id, key)) && findNames(ownWords(note), index).has(key)).sort(byDate);
}

/** For the map: every note and thing it names without a link, at most three a note. */
export function namedEverywhere(data: AppData): { source: string; target: string }[] {
  const keys = noteKeys(data);
  const done = decided(data);
  return data.notes.flatMap((note) => namedBy(data, note, keys.get(note.id)!, done).slice(0, 3).map(([target]) => ({ source: `note:${note.id}`, target })));
}
