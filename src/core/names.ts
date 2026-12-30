// Finds known names written in plain words, by rule: whole words, ignoring capitals and accents, the longest name
// first, and never inside a [[link]] or a web address. Pure, so that suggestions and living notes can share it.
import { fold } from './recall';
import { GLUE } from './text';

/** Words that are used too often to mean the one thing that has the name. */
const EVERYDAY = new Set(
  ('art bill buy call can day get go good grace home hope i idea joy just like list make may more most new no not note notes now off one plan read rest run see she some task team time today tomorrow two use way week will work year yes hindi ikaw meron mga oo opo wala').split(' '),
);

/**
 * Links and web addresses, whose words are not writing. No pattern may start again at every character of a long run: a
 * link holds no bracket (as parse-input.ts reads it), an e-mail address's parts are no longer than real ones, and a
 * domain starts at its first label only.
 */
const SKIP = /\[\[[^[\]\n]*\]\]|(?:https?:\/\/|www\.)\S+|[^\s@]{1,64}@[^\s@]{1,255}\.\S+|(?<![\p{L}\p{N}-])(?<![\p{L}\p{N}-]\.)[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.(?:com|net|org|ph|io|app|dev|edu|gov|co)\b(?:\/\S*)?/giu;

const wordsOf = (text: string): string[] => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** A text as runs of words. A link or an address ends a run, so no name is read across it. */
export const textWords = (text: string): string[][] => text.split(SKIP).map(wordsOf).filter((run) => run.length);

interface Known {
  words: string[];
  name: string;
  key: string;
  /** A name that is also a small word, or two letters: "Kay", "Pa". Found only where it is written as a name. */
  capital: boolean;
}

/** The names by their first word, the longest first. */
export type NameIndex = Map<string, Known[]>;

/** When two things have one name, the first given keeps it. */
export function nameIndex(names: Iterable<readonly [name: string, key: string]>): NameIndex {
  const index: NameIndex = new Map();
  const taken = new Set<string>();
  for (const [name, key] of names) {
    const words = wordsOf(name);
    const joined = words.join(' ');
    const single = words.length === 1;
    const capital = single && joined.length > 1 && (GLUE.has(joined) || joined.length < 3);
    // One letter, or one everyday word, would be found everywhere.
    if (joined.length < 2 || (!capital && (joined.length < 3 || (single && EVERYDAY.has(joined)))) || taken.has(joined)) continue;
    taken.add(joined);
    const known = { words, name, key, capital };
    const list = index.get(words[0]!);
    if (list) list.push(known);
    else index.set(words[0]!, [known]);
  }
  for (const list of index.values()) list.sort((a, b) => b.words.length - a.words.length);
  return index;
}

/** Whether a small-word name stands in a text with its capital, and not as the first word of a sentence, where every
 * word has one. */
function writtenAsName(text: string, name: string): boolean {
  const written = name.charAt(0).toUpperCase() + name.slice(1);
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${written.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'gu');
  return [...text.matchAll(pattern)].some((match) => !/(^|[.!?\n])\s*$/.test(text.slice(0, match.index)));
}

/** The keys named in a text, each with the name it was found by. At each word the longest name wins. `texts` are the
 * same words as they were written, for the names that need their capital. */
export function findNames(runs: string[][], index: NameIndex, texts: readonly string[] = []): Map<string, string> {
  const found = new Map<string, string>();
  for (const words of runs) {
    for (let i = 0; i < words.length;) {
      const hit = index.get(words[i]!)?.find((known) => !known.capital && known.words.every((word, j) => words[i + j] === word));
      if (hit && !found.has(hit.key)) found.set(hit.key, hit.name);
      i += hit ? hit.words.length : 1;
    }
  }
  for (const known of [...index.values()].flat()) {
    if (known.capital && !found.has(known.key) && texts.some((text) => writtenAsName(text, known.name))) found.set(known.key, known.name);
  }
  return found;
}
