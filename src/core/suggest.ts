// Suggested links, by rule: a note that names a thing in its words, shares two rare marks with another note, or is about
// the same thing by its rarer words. And suggested topics, from notes that share their words. Nothing here changes
// anything; the person accepts or refuses each one. No model and no network.
import { findGroups } from './discover';
import { isHidden } from './learned';
import { findNames, nameIndex, textWords, type NameIndex } from './names';
import { noteTitle } from './notes';
import { COMMON_MARK, fold } from './recall';
import { stem } from './text';
import { byDate, foldName, linkId, linkNames, noteKeys, subject, subjects, toldApart } from './topics';
import type { AppData, Note } from './types';
import { alikeNotes, asWritten, wordsOf } from './vocabulary';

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

const ownTexts = (note: Note) => note.blocks.filter((b) => b.by === 'me').map((b) => b.text);

/** The things named in a note's words that it is not linked to and that were not refused. */
function namedBy(data: AppData, note: Note, mine: Set<string>, done: Set<string>): [key: string, name: string][] {
  return [...findNames(ownWords(note), known(data), ownTexts(note))].filter(([key]) => !mine.has(key) && !done.has(linkId(note.id, key)));
}

export function suggestionsFor(data: AppData, note: Note, limit = 3): Suggestion[] {
  const keys = noteKeys(data);
  const mine = keys.get(note.id);
  if (!mine) return [];
  const done = decided(data);
  const apart = toldApart(data, note.id);
  const title = (key: string) => subject(data, key)?.title ?? key;
  const named = namedBy(data, note, mine, done).slice(0, limit).map(([to, name]) => ({ to, title: title(to), why: `Names “${name}”` }));
  if (named.length >= limit) return named;

  const uses = new Map<string, number>();
  for (const joined of keys.values()) for (const key of joined) uses.set(key, (uses.get(key) ?? 0) + 1);
  const rare = [...mine].filter((key) => !key.startsWith('note:') && uses.get(key)! <= COMMON_MARK);
  const near = rare.length < 2 ? [] : data.notes
    .flatMap((other) => {
      if (other === note || apart.has(other.id) || mine.has(`note:${other.id}`) || done.has(linkId(note.id, `note:${other.id}`))) return [];
      const shared = rare.filter((key) => keys.get(other.id)!.has(key));
      return shared.length < 2 ? [] : [{ other, shared }];
    })
    .sort((a, b) => b.shared.length - a.shared.length || byDate(a.other, b.other))
    .slice(0, limit - named.length)
    .map(({ other, shared }) => ({ to: `note:${other.id}`, title: noteTitle(other), why: `Shares ${shared.slice(0, 2).map(title).join(', ')}` }));
  const byMarks = [...named, ...near];
  if (byMarks.length >= limit) return byMarks;

  // Words that belong to a name above, or to something the note is joined to, have been counted there.
  const told = new Set([...named.map((s) => s.title), ...[...mine].map(title)].flatMap((name) => textWords(name).flat().map(stem)));
  const taken = new Set(byMarks.map((s) => s.to));
  const byId = new Map(data.notes.map((n) => [n.id, n]));
  const alike = alikeNotes(data.notes, note, told)
    .filter(({ id }) => !apart.has(id) && !mine.has(`note:${id}`) && !taken.has(`note:${id}`) && !done.has(linkId(note.id, `note:${id}`)))
    .slice(0, limit - byMarks.length)
    .map(({ id, shares }) => ({ to: `note:${id}`, title: noteTitle(byId.get(id)!), why: `Both say ${shares.slice(0, 3).join(', ')}` }));
  return [...byMarks, ...alike];
}

export interface PossibleTopic {
  name: string;
  /** In a few words. */
  why: string;
  noteIds: string[];
}

/** Notes read for topics, newest first. Enough to find a subject, and little enough to be instant. */
const READ_FOR_TOPICS = 250;

/** Up to three topics the notes seem to have, from those in no topic or project yet. Often none. */
export function possibleTopics(data: AppData, limit = 3): PossibleTopic[] {
  const keys = noteKeys(data);
  const loose = data.notes.filter((note) => ![...keys.get(note.id)!].some((key) => key.startsWith('topic:') || key.startsWith('project:'))).slice(0, READ_FOR_TOPICS);
  const taken = linkNames(data);
  return findGroups(loose.map((note) => [...wordsOf(note)].flatMap(([word, times]) => Array<string>(times).fill(word)))).flatMap(({ words, members }) => {
    const word = words.find((w) => !taken.has(foldName(w)));
    // Two notes the person has told apart are not gathered again: the later of them is left out.
    const noteIds: string[] = [];
    for (const id of members.map((m) => loose[m]!.id)) {
      const apart = toldApart(data, id);
      if (!noteIds.some((kept) => apart.has(kept))) noteIds.push(id);
    }
    if (noteIds.length < 3) return [];
    if (!word || isHidden(noteIds)) return [];
    // As the notes wrote it: the way most of them did.
    const written = (key: string) => {
      const forms = new Map<string, number>();
      for (const note of members.map((m) => loose[m]!)) if (wordsOf(note).has(key)) forms.set(asWritten(note, key), (forms.get(asWritten(note, key)) ?? 0) + 1);
      return [...forms].sort((a, b) => b[1] - a[1] || Number(b[0] === key) - Number(a[0] === key))[0]?.[0] ?? key;
    };
    const name = written(word);
    return [{ name: name[0]!.toUpperCase() + name.slice(1), why: `Share ${words.slice(0, 3).map(written).join(', ')}`, noteIds }];
  }).slice(0, limit);
}

/** The notes that name a thing in their words without being linked to it, newest first. Refused ones stay away. */
export function mentionsOf(data: AppData, key: string): Note[] {
  if (!subject(data, key)) return [];
  const index = key.startsWith('tag:') ? nameIndex([[key.slice(4), key]]) : known(data);
  const keys = noteKeys(data);
  const done = decided(data);
  return data.notes.filter((note) => !keys.get(note.id)!.has(key) && !done.has(linkId(note.id, key)) && findNames(ownWords(note), index, ownTexts(note)).has(key)).sort(byDate);
}

/** For the map: every note and thing it names without a link, at most three a note. */
export function namedEverywhere(data: AppData): { source: string; target: string }[] {
  const keys = noteKeys(data);
  const done = decided(data);
  return data.notes.flatMap((note) => namedBy(data, note, keys.get(note.id)!, done).slice(0, 3).map(([target]) => ({ source: `note:${note.id}`, target })));
}
