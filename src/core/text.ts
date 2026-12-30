// What search, the grouping of notes and the finding of names share about words, in English, Tagalog and the two mixed.
// By rule alone: no model, no network and no dictionary.

/** The Tagalog words that hold a sentence together, the verb prefixes among them: they stand alone once split off. */
const TAGALOG = ('ako ang ano ay ba daw din dito diyan doon eh ito iyan iyon ka kami kapag kasi kay kayo ko kung lang lamang mag maka mo muna na nag '
  + 'naka naman namin nang nasa natin nga ng ni nila ninyo nito niya nyo pa pag para pero po raw rin sa si sila sina siya talaga yan yun yung').split(' ');

const ENGLISH = ('a about all an and any are as at be been but by did do does for from had has have he her him his how if in into is it its me my of on or our '
  + 'out so than that the their them then there these they this those to too up us was we were what when where which who why with would you your').split(' ');

/** Words that say nothing of what a sentence is about. Each user of this list adds what its own purpose calls for. */
export const GLUE: ReadonlySet<string> = new Set([...ENGLISH, ...TAGALOG]);
/** Tagalog words that are also English words or names ("Kay", "Pa", "Lang"): one alone does not make a line Taglish. */
const ALSO_A_NAME: ReadonlySet<string> = new Set('ang din kay ko lang mo ni pa po raw si sina'.split(' '));
const MARKS_TAGALOG: ReadonlySet<string> = new Set(TAGALOG.filter((word) => !ENGLISH.includes(word) && !ALSO_A_NAME.has(word)));
const inTagalog = (words: string[]) => words.some((word) => MARKS_TAGALOG.has(word)) || new Set(words.filter((word) => ALSO_A_NAME.has(word))).size > 1;

/** The verb prefixes Taglish puts on a word, the longer first: "nag-sync", "magdeploy". */
const PREFIXES = ['pinag', 'naka', 'maka', 'nag', 'mag', 'pag', 'pa'];
/**
 * Words the rule below would cut though they are no such thing. Kept short: the ones likely in a note, and those whose
 * rest is a word of its own ("palace", "pamilya"). Without hyphens; a plural is covered by its singular.
 */
const WHOLE: ReadonlySet<string> = new Set(('magdalena magkano magmatic nagging magnet magnetic magnify magnitude magsafe magstripe pacific palace palate pamasahe pamilya parade '
  + 'paradise paragraph parallel parameter parang pareho parent parental parole pastor patent patience patient patricia patrick patrol pavement paying').split(' '));
/** Hyphenated, and with the next sound said twice: "nagde-deploy". Four letters or more must remain. */
const HYPHENED = /^(?:pinag|naka|maka|nag|mag|pag|pa)([bcdfghjklmnpqrstvwxyz][aeiou])?-([a-z]{4,})$/;
/**
 * What may remain of a joined word: it begins as a word can, so that "partner" and "pattern" stay whole. Tagalog
 * hyphenates before a vowel ("mag-aral"), so a joined rest that starts with one is left too: "magazine", "maganda".
 */
const ROOT = /^(?=[a-z]{4,}$)(?:[bcdfghjklmnpqrstvwxz][aeiouy]|y[aeiou]|bl|br|ch|cl|cr|dr|dw|fl|fr|gl|gr|gw|kl|kr|kw|ng|ph|pl|pr|sc|sh|sk|sl|sm|sn|sp|st|sw|th|tr|tw|wh|wr)/;

/**
 * A Tagalog verb prefix cut from the word after it. Anything else is given back as it came. Lower case. A wrong cut
 * costs little: the word as typed is always matched first, and the stem only adds matches of that whole word.
 */
export function stem(word: string): string {
  const joined = word.replace('-', '');
  if (WHOLE.has(joined) || WHOLE.has(joined.replace(/s$/, ''))) return word;
  const hyphened = HYPHENED.exec(word);
  if (hyphened) return !hyphened[1] || hyphened[2]!.startsWith(hyphened[1]) ? hyphened[2]! : word;
  const prefix = PREFIXES.find((p) => word.startsWith(p));
  const root = prefix ? word.slice(prefix.length) : '';
  return ROOT.test(root) ? root : word;
}

/** A text with each hyphened Tagalog verb written as its word, before it is split into words and the prefix is lost. */
export const unprefixed = (text: string): string =>
  text.replace(/[\p{L}]+(?:-[\p{L}]+)+/gu, (word) => {
    const root = stem(word.toLowerCase());
    return root === word.toLowerCase() ? word : root;
  });

/** Whether `word` stands in `text` as a whole word, not inside one. */
export const hasWord = (text: string, word: string): boolean =>
  new RegExp(`(?<![\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(text);

/** How nearly two texts must say the same to count as the same. */
export const SAME = 0.72;

const shingles = (words: string[]) => new Set(words.slice(2).map((_, i) => `${words[i]} ${words[i + 1]} ${words[i + 2]}`));
/** How much of a line its runs of letters are taken from, so that a very long note does not hold the screen. */
const LINE_READ = 100_000;
/** Every run of three to five letters: it still matches where the words are short, few or written two ways. */
function grams(words: string[]): Set<string> {
  const line = words.join(' ').slice(0, LINE_READ);
  const out = new Set<string>();
  for (let size = 3; size <= 5; size += 1) for (let i = 0; i + size <= line.length; i += 1) out.add(line.slice(i, i + size));
  return out;
}
function jaccard(a: Set<string>, b: Set<string>): number {
  let shared = 0;
  for (const one of a) if (b.has(one)) shared += 1;
  return shared ? shared / (a.size + b.size - shared) : 0;
}

/** Words that say when, in English and Tagalog. Not those that are as often something else: week, month, year, night. */
const WHEN: ReadonlySet<string> = new Set(('monday tuesday wednesday thursday friday saturday sunday january february march april june july august september october november december '
  + 'morning noon afternoon evening midnight today tonight tomorrow yesterday weekend lunes martes miyerkules huwebes biyernes sabado linggo '
  + 'enero pebrero marso abril mayo hunyo hulyo agosto setyembre oktubre nobyembre disyembre umaga tanghali hapon gabi bukas kahapon ngayon mamaya').split(' '));
/** The numbers, days and times of a line. "am" and "pm" are times only after a number. */
const marks = (words: string[]) => words.filter((word, i) => WHEN.has(word) || /\d/.test(word) || ((word === 'am' || word === 'pm') && /\d$/.test(words[i - 1] ?? ''))).sort().join(' ');
/** "I am" and "I’m" say nothing either way. */
const SAID: ReadonlySet<string> = new Set(['i', 'm', 'am']);
/** Whether every telling word of three letters or more in `from` is in `other`, give or take a plural. */
function covered(from: string[], other: string[]): boolean {
  // Looked up, not searched for one by one: two long notes would take their words squared.
  const held = new Set(other);
  return from.every((word) => word.length < 3 || [word, `${word}s`, `${word}es`, word.replace(/s$/, ''), word.replace(/es$/, '')].some((one) => held.has(one)));
}

/**
 * From 0 to 1, how nearly two texts say the same, each given as its words in order, without capitals or accents
 * (textWords of unprefixed text). Lines whose numbers, days or times differ are not alike at all. Plain English of
 * five telling words or more is compared three words at a time. Anything shorter, or with Tagalog in it, must have
 * every telling word in common and is then compared by runs of letters.
 */
export function likeness(a: string[], b: string[]): number {
  if (marks(a) !== marks(b)) return 0;
  const telling = (words: string[]) => words.map(stem).filter((word) => !GLUE.has(word) && !SAID.has(word));
  const [one, two] = [telling(a), telling(b)];
  const mixed = inTagalog(a) || inTagalog(b);
  if (!mixed && Math.min(one.length, two.length) >= 5) return jaccard(shingles(one), shingles(two));
  return covered(one, two) && covered(two, one) ? jaccard(grams(one), grams(two)) : 0;
}
