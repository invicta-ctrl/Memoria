// Suggested links, by rule: a note that names a thing in its words, or shares two rare marks with another note.
// Nothing here changes anything; the person accepts or refuses each one. No model and no network.
import { noteTitle } from './notes';
import { COMMON_MARK, fold } from './recall';
import { byDate, linkId, noteKeys, subject, subjects, type Subject } from './topics';
import type { AppData, Note } from './types';

export interface Suggestion {
  to: string;
  title: string;
  /** In a few words. */
  why: string;
}

/** Words only, spaced, so that a name is found whole whatever stands around it. */
const plain = (text: string) => ` ${fold(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

const said = new WeakMap<Note, string>();
/** The person's own words in a note. Names in someone else's or an AI's words suggest nothing. */
function ownWords(note: Note): string {
  let words = said.get(note);
  if (words === undefined) said.set(note, (words = plain(note.blocks.filter((b) => b.by === 'me').map((b) => b.text).join('\n'))));
  return words;
}

/** What to look for, with the name to show. A person's first name counts when nobody else has it. */
function needles(data: AppData, thing: Subject): [string, string][] {
  const names = [...thing.names];
  if (thing.kind === 'person') {
    const first = thing.names[0]!.split(' ')[0]!;
    if (data.people.filter((p) => fold(p.name.split(' ')[0]!) === fold(first)).length === 1) names.push(first);
  }
  // Under three letters a name is found everywhere.
  return names.map((name): [string, string] => [plain(name), name]).filter(([needle]) => needle.length >= 5);
}

const namedIn = (words: string, look: [string, string][]) => look.find(([needle]) => words.includes(needle))?.[1];

/** Pairs already decided, either way. */
const decided = (data: AppData) => new Set(data.noteLinks.map((l) => l.id));

export function suggestionsFor(data: AppData, note: Note, limit = 3): Suggestion[] {
  const keys = noteKeys(data);
  const mine = keys.get(note.id);
  if (!mine) return [];
  const done = decided(data);
  const open = (to: string) => !mine.has(to) && !done.has(linkId(note.id, to));

  const words = ownWords(note);
  const named = subjects(data).flatMap((thing) => {
    if (!open(thing.key)) return [];
    const name = namedIn(words, needles(data, thing));
    return name === undefined ? [] : [{ to: thing.key, title: thing.title, why: `Names “${name}”` }];
  });
  if (named.length >= limit) return named.slice(0, limit);

  const uses = new Map<string, number>();
  for (const joined of keys.values()) for (const key of joined) uses.set(key, (uses.get(key) ?? 0) + 1);
  const rare = [...mine].filter((key) => !key.startsWith('note:') && uses.get(key)! <= COMMON_MARK);
  if (rare.length < 2) return named;
  const label = (key: string) => subject(data, key)?.title ?? key;
  const near = data.notes
    .flatMap((other) => {
      if (other === note || !open(`note:${other.id}`)) return [];
      const shared = rare.filter((key) => keys.get(other.id)!.has(key));
      return shared.length < 2 ? [] : [{ other, shared }];
    })
    .sort((a, b) => b.shared.length - a.shared.length || byDate(a.other, b.other))
    .slice(0, limit - named.length)
    .map(({ other, shared }) => ({ to: `note:${other.id}`, title: noteTitle(other), why: `Shares ${shared.slice(0, 2).map(label).join(', ')}` }));
  return [...named, ...near];
}

/** The notes that name a thing in their words without being linked to it, newest first. Refused ones stay away. */
export function mentionsOf(data: AppData, key: string): Note[] {
  const thing = subject(data, key);
  if (!thing) return [];
  const look = needles(data, thing);
  const keys = noteKeys(data);
  const done = decided(data);
  return data.notes.filter((note) => !keys.get(note.id)!.has(key) && !done.has(linkId(note.id, key)) && namedIn(ownWords(note), look) !== undefined).sort(byDate);
}
