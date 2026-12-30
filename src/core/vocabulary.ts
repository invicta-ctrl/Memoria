// Which words matter, learned from the notes themselves: how many notes hold each word, kept up to date as notes come and
// go, so a rare word weighs a lot and one that becomes common stops counting. Held in memory and never saved.
import { isTelling } from './discover';
import { textWords } from './names';
import { likeness, SAME, stem, unprefixed } from './text';
import type { Note } from './types';

/** Shared words needed, and how much of what a note is about they must make up. */
const MIN_SHARED = 2;
const MIN_ALIKE = 0.25;
const TELLING = 12;
/** A word on more notes than this says too little about any one of them. */
const TOO_COMMON = 200;
/** How many of the notes that share words are compared as they are written, at most. */
const COMPARED = 50;

const spoken = new WeakMap<Note, string[]>();
/** The person's own words of a note, in order, with each hyphened Tagalog verb as its word. */
function inOrder(note: Note): string[] {
  let words = spoken.get(note);
  if (!words) spoken.set(note, (words = note.blocks.filter((b) => b.by === 'me').flatMap((b) => textWords(unprefixed(b.text)).flat())));
  return words;
}

const counted = new WeakMap<Note, Map<string, number>>();
/** For each word counted under its stem, how this note wrote it: only those that differ. */
const spelt = new WeakMap<Note, Map<string, string>>();

/** A counted word as the note wrote it. */
export const asWritten = (note: Note, word: string): string => {
  wordsOf(note);
  return spelt.get(note)?.get(word) ?? word;
};
/** How often each telling word stands in the person's own words of a note. Links and addresses are left out. */
export function wordsOf(note: Note): Map<string, number> {
  let words = counted.get(note);
  if (words) return words;
  counted.set(note, (words = new Map()));
  const written = new Map<string, string>();
  const plain = new Set<string>();
  for (const own of inOrder(note)) {
    const word = stem(own);
    if (!isTelling(word)) continue;
    words.set(word, (words.get(word) ?? 0) + 1);
    if (own === word) plain.add(word);
    else if (!written.has(word)) written.set(word, own);
  }
  for (const word of plain) written.delete(word);
  spelt.set(note, written);
  return words;
}

/** Word to the notes that hold it. */
type Vocabulary = Map<string, Set<string>>;
let held: { notes: readonly Note[]; byId: Map<string, Note>; words: Vocabulary } = { notes: [], byId: new Map(), words: new Map() };

/** Only the notes that changed since the last call are counted. A saved note is a new object, and the others stay as they were. */
export function vocabularyOf(notes: readonly Note[]): Vocabulary {
  if (held.notes === notes) return held.words;
  const { byId: old, words } = held;
  const byId = new Map(notes.map((note) => [note.id, note]));
  for (const [id, note] of old) {
    if (byId.get(id) === note) continue;
    for (const word of wordsOf(note).keys()) {
      const holders = words.get(word)!;
      holders.delete(id);
      if (!holders.size) words.delete(word);
    }
  }
  for (const [id, note] of byId) {
    if (old.get(id) === note) continue;
    for (const word of wordsOf(note).keys()) {
      const holders = words.get(word);
      if (holders) holders.add(id);
      else words.set(word, new Set([id]));
    }
  }
  held = { notes, byId, words };
  return words;
}

export interface Alike {
  id: string;
  /** From 0 to 1. */
  score: number;
  shares: string[];
}

/** The notes about the same thing as this one, best first, without the words in `known`: those have said their part already. */
export function alikeNotes(notes: readonly Note[], note: Note, known: ReadonlySet<string> = new Set()): Alike[] {
  const vocabulary = vocabularyOf(notes);
  const most = Math.min(TOO_COMMON, Math.max(4, notes.length * 0.2));
  const telling = [...wordsOf(note)]
    .map(([word, times]) => ({ word, times, holders: vocabulary.get(word) }))
    .filter(({ word, holders }) => holders && holders.size >= 2 && holders.size <= most && !known.has(word))
    .map(({ word, times, holders }) => ({ word, holders: holders!, weight: (1 + Math.log(times)) * Math.log((notes.length + 1) / holders!.size) }))
    .sort((a, b) => b.weight - a.weight || (a.word < b.word ? -1 : 1))
    .slice(0, TELLING);
  if (!telling.length) return [];
  const found = new Map<string, { sum: number; shares: string[] }>();
  for (const { word, holders, weight } of telling) {
    for (const id of holders) {
      if (id === note.id) continue;
      const hit = found.get(id) ?? { sum: 0, shares: [] };
      hit.sum += weight;
      hit.shares.push(word);
      found.set(id, hit);
    }
  }
  // A note with few telling words matches by chance, so it is judged as if it had at least five.
  const all = telling.reduce((sum, t) => sum + t.weight, 0) * Math.max(1, 5 / telling.length);
  const byWords = telling.length < 3 ? [] : [...found]
    .map(([id, { sum, shares }]) => ({ id, score: sum / all, shares }))
    .filter(({ score, shares }) => shares.length >= MIN_SHARED && score >= MIN_ALIKE);
  // A short note, or a Taglish one, can say the same as another in too few rarer words for that. Those that share at
  // least half of them are compared as they are written.
  const alike = new Map(byWords.map((one) => [one.id, one]));
  const newest = (id: string) => held.byId.get(id)!.createdAt;
  const near = [...found]
    .filter(([id, { shares }]) => !alike.has(id) && shares.length >= MIN_SHARED && shares.length * 2 >= telling.length)
    .sort(([a], [b]) => newest(b).localeCompare(newest(a)))
    .slice(0, COMPARED);
  for (const [id, { shares }] of near) {
    const score = likeness(inOrder(note), inOrder(held.byId.get(id)!));
    if (score >= SAME) alike.set(id, { id, score, shares });
  }
  return [...alike.values()]
    .map((one) => ({ ...one, shares: one.shares.map((word) => asWritten(note, word)) }))
    .sort((a, b) => b.score - a.score || (a.id < b.id ? 1 : -1));
}
