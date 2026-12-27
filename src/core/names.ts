// Finds known names written in plain words, by rule: whole words, ignoring capitals and accents, the longest name
// first, and never inside a [[link]] or a web address. Pure, so that suggestions and living notes can share it.
import { fold } from './recall';

/** Words that are used too often to mean the one thing that has the name. */
const EVERYDAY = new Set(
  ('a all an and any are art as at be bill but buy by call can day did do for from get go good grace had has have he her him his home hope how i idea if in is it its joy just like list make '
    + 'may me more most my new no not note notes now of off on one or our out plan read rest run see she so some task team than that the their them then there they this time to today '
    + 'tomorrow too two up us use was way we week what when who why will with work year yes you your '
    + 'ako ang ay dito doon hindi ikaw ito iyan iyon kami kasi kayo ko kung lang meron mga mo na naman namin natin ng niya oo opo para pero po rin din sa si sila sina wala').split(' '),
);

/** Links and web addresses, whose words are not writing. */
const SKIP = /\[\[[^\]\n]*\]\]|(?:https?:\/\/|www\.)\S+|\S+@\S+\.\S+|[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.(?:com|net|org|ph|io|app|dev|edu|gov|co)\b(?:\/\S*)?/giu;

const wordsOf = (text: string): string[] => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** A text as runs of words. A link or an address ends a run, so no name is read across it. */
export const textWords = (text: string): string[][] => text.split(SKIP).map(wordsOf).filter((run) => run.length);

interface Known {
  words: string[];
  name: string;
  key: string;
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
    // One or two letters, or one everyday word, would be found everywhere.
    if (joined.length < 3 || (words.length === 1 && EVERYDAY.has(joined)) || taken.has(joined)) continue;
    taken.add(joined);
    const list = index.get(words[0]!);
    if (list) list.push({ words, name, key });
    else index.set(words[0]!, [{ words, name, key }]);
  }
  for (const list of index.values()) list.sort((a, b) => b.words.length - a.words.length);
  return index;
}

/** The keys named in a text, each with the name it was found by. At each word the longest name wins. */
export function findNames(runs: string[][], index: NameIndex): Map<string, string> {
  const found = new Map<string, string>();
  for (const words of runs) {
    for (let i = 0; i < words.length;) {
      const hit = index.get(words[i]!)?.find((known) => known.words.every((word, j) => words[i + j] === word));
      if (hit && !found.has(hit.key)) found.set(hit.key, hit.name);
      i += hit ? hit.words.length : 1;
    }
  }
  return found;
}
