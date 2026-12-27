// One search over everything: notes, tasks, people and workouts. No model and no network, so it works offline and
// every result can show the line it was found in. The Notes list and Mind find notes with the same matching.
import { addDays, dayKey, daysBetween, fromDayKey, isDayKey, weekday, weekStart } from './dates';
import { lead } from './notes';
import { fold, ORIGINS, originOf, type NoteHit, type Origin } from './recall';
import { href } from './router';
import { searchMind } from './rules';
import type { AppData, IsoDateTime, MindNode, Note } from './types';

export type FoundKind = 'note' | 'task' | 'person' | 'workout';

export interface Found {
  kind: FoundKind;
  id: string;
  /** The line with the words in it, as it was written. */
  title: string;
  /** What else tells this result apart: a project, a ring of people. */
  detail?: string;
  at?: IsoDateTime;
  /** For a note: whose words matched. */
  origin?: Origin;
  href: string;
}

export interface Asked {
  words: string[];
  /** From and up to, but not including. */
  from?: Date;
  to?: Date;
  /** The part of the query that was read as a time. */
  when?: string;
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTH = MONTHS.map((m) => `${m.slice(0, 3)}(?:${m.slice(3)})?`).join('|');

/** Words that say how a question is put and not what it is about, in English and Tagalog. */
const FILLER = new Set(
  ('a about all an and any anything are at been blurted capture captured did do find for from had have i idea ideas in into is it last me mention mentioned my note noted notes of on or out '
    + 'said say show some something tell that the there thing things think thought thoughts to was we were what when where which who whom why with write wrote you '
    + 'ang ano ba ko kong mga na ng ni nga po sa si sino yung').split(' '),
);

const start = (day: string, hour = 0) => {
  const date = fromDayKey(day);
  date.setHours(hour, 0, 0, 0);
  return date;
};

/** The first time named in a folded query, taken out of it. "Last night" is six in the evening to six in the morning. */
function readTime(query: string, now: Date): { from: Date; to: Date; when: string } | null {
  const today = dayKey(now);
  const days = (first: string, count: number) => ({ from: start(first), to: start(addDays(first, count)) });
  // Before six in the morning the night is still going on.
  const night = now.getHours() < 6 ? addDays(today, -1) : today;
  const rules: [RegExp, (m: RegExpExecArray) => { from: Date; to: Date } | null][] = [
    [/\b(?:last night|kagabi)\b/, () => ({ from: start(addDays(night, -1), 18), to: start(night, 6) })],
    [/\b(?:tonight|mamayang gabi)\b/, () => ({ from: start(night, 18), to: start(addDays(night, 1), 6) })],
    [/\b(?:yesterday|kahapon)\b/, () => days(addDays(today, -1), 1)],
    [/\b(?:today|ngayon)\b/, () => days(today, 1)],
    [/\bthis week\b/, () => days(weekStart(today), 7)],
    [/\blast week\b/, () => days(addDays(weekStart(today), -7), 7)],
    [/\b(this|last) month\b/, (m) => {
      const first = new Date(now.getFullYear(), now.getMonth() - (m[1] === 'last' ? 1 : 0), 1);
      return { from: first, to: new Date(first.getFullYear(), first.getMonth() + 1, 1) };
    }],
    [/\b(\d{4}-\d{2}-\d{2})\b/, (m) => (isDayKey(m[1]!) ? days(m[1]!, 1) : null)],
    [new RegExp(`\\b(${MONTH})\\.? (\\d{1,2})(?:st|nd|rd|th)?\\b|\\b(\\d{1,2})(?:st|nd|rd|th)? (${MONTH})\\b`), (m) => {
      const month = MONTHS.findIndex((name) => name.startsWith((m[1] ?? m[4])!.slice(0, 3)));
      const on = (year: number) => dayKey(new Date(year, month, Number(m[2] ?? m[3]), 12));
      // A date without a year is the last one there was.
      const day = on(now.getFullYear()) <= today ? on(now.getFullYear()) : on(now.getFullYear() - 1);
      return days(day, 1);
    }],
    [new RegExp(`\\b(?:last |on )?(${DAYS.join('|')})\\b`), (m) => {
      const back = (weekday(today) - DAYS.indexOf(m[1]!) + 7) % 7 || 7;
      return days(addDays(today, -back), 1);
    }],
  ];
  for (const [pattern, read] of rules) {
    const match = pattern.exec(query);
    const range = match && read(match);
    if (range) return { ...range, when: match[0].trim() };
  }
  return null;
}

export function readQuery(query: string, now: Date): Asked {
  const folded = fold(query).replace(/[’']s\b/g, '').replace(/[?!"“”(),;:]+/g, ' ').replace(/\s+/g, ' ').trim();
  const time = readTime(folded, now);
  const rest = (time ? folded.replace(time.when, ' ') : folded).split(' ').map((w) => w.replace(/^[.'’[\]]+|[.'’[\]]+$/g, '')).filter(Boolean);
  const words = rest.filter((w) => !FILLER.has(w));
  // A search for only such words, "what if" for one, still means them.
  return { words: words.length || time ? words : rest, ...(time ?? {}) };
}

/** Folded texts of a record, kept while the record itself is. */
const cache = new WeakMap<object, string[]>();
const folded = (record: object, texts: () => string[]): string[] => {
  let kept = cache.get(record);
  if (!kept) cache.set(record, (kept = texts().map(fold)));
  return kept;
};

interface Entry {
  record: object;
  /** What is searched, most telling first, with how much a match there counts. */
  texts: { text: () => string; weight: number; origin?: Origin; line?: boolean }[];
  found: Omit<Found, 'title' | 'origin'>;
}

const DAY = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

const handleNames = (data: AppData) => new Map(data.people.flatMap((p) => (p.handle ? [[p.handle.toLowerCase(), p.name] as const] : [])));

function* noteEntries(data: AppData): Generator<Entry> {
  const names = handleNames(data);
  for (const note of data.notes) {
    const marks = () => [...note.tags.map((t) => `#${t}`), ...note.handles.map((h) => `@${h} ${names.get(h) ?? ''}`), ...note.links].join(' ');
    yield {
      record: note,
      texts: [...noteTexts(note), { text: marks, weight: 1 }],
      found: { kind: 'note', id: note.id, at: note.createdAt, href: href('notes', note.id) },
    };
  }
}

function* otherEntries(data: AppData): Generator<Entry> {
  const projects = new Map(data.focus.projects.map((p) => [p.id, p.name]));
  for (const task of data.focus.tasks) {
    const project = projects.get(task.projectId) ?? '';
    yield {
      record: task,
      texts: [{ text: () => task.title, weight: 1.2, line: true }, { text: () => `${project} ${task.delegateTo ?? ''}`, weight: 0.7 }],
      found: { kind: 'task', id: task.id, at: task.completedAt ?? task.createdAt, detail: [project, task.status === 'done' ? 'done' : task.due && `due ${DAY.format(fromDayKey(task.due))}`].filter(Boolean).join(', '), href: href('focus', 'task', task.id) },
    };
  }
  for (const person of data.people) {
    yield {
      record: person,
      texts: [
        { text: () => person.name, weight: 1.6, line: true },
        { text: () => [person.handle && `@${person.handle}`, ...person.groups].filter(Boolean).join(' '), weight: 1.2 },
        ...person.facts.map((f) => ({ text: () => f.text, weight: 0.8, line: true })),
      ],
      found: { kind: 'person', id: person.id, detail: person.groups.join(', '), href: href('network', 'person', person.id) },
    };
  }
  const exercises = new Map(data.body.exercises.map((e) => [e.id, e.name]));
  for (const session of data.body.sessions) {
    yield {
      record: session,
      texts: [{ text: () => session.title, weight: 0.8, line: true }, { text: () => [session.type, ...new Set(session.sets.map((s) => exercises.get(s.exerciseId) ?? ''))].join(' '), weight: 0.5 }],
      found: { kind: 'workout', id: session.id, at: session.completedAt, href: href('body', 'session', session.id) },
    };
  }
}

const TRUST: Record<Origin, number> = { own: 1, thought: 0.9, other: 0.6, ai: 0.5, derived: 0.5 };

function noteTexts(note: Note): Entry['texts'] {
  return ORIGINS.flatMap((origin) => note.blocks.filter((b) => originOf(b) === origin).map((b) => ({ text: () => b.text, weight: TRUST[origin], origin, line: true })));
}

const isLetter = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char);

/** How well a word is matched: as a whole word, at the start of one, or inside one. 0 when it is not there. */
function quality(text: string, word: string): number {
  let best = 0;
  for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + 1)) {
    const opens = !isLetter(text[i - 1]) || !isLetter(word[0]);
    if (opens && !isLetter(text[i + word.length])) return 3;
    best = Math.max(best, opens ? 2 : 1);
  }
  // Two letters in the middle of a word say nothing.
  return best === 1 && word.length < 3 ? 0 : best;
}

/** At most one letter wrong, missing, added or swapped with its neighbor. */
export function nearly(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  if (a.slice(i) === b.slice(i)) return true;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1)
    || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

/** A word is looked for in other forms only when this few records have it as typed. */
const FEW = 5;

/** Words whose ending is part of them, so nothing is cut off. */
const WHOLE = new Set('evening morning during nothing something anything everything thing news its this was has does goes yes series species wicked naked sacred kindred hundred united magkano'.split(' '));

/** A word, and what its English ending can have come from: batches from batch, libraries from library, migrated from migrate. */
export function bases(word: string): string[] {
  const out = [word];
  if (WHOLE.has(word) || !/^[a-z]+$/.test(word)) return out;
  const cut = (letters: number, add = '') => {
    const base = word.slice(0, -letters) + add;
    if (base.length >= 3) out.push(base);
  };
  const ending = /(?:ed|ing)$/.exec(word)?.[0];
  if (/..ie[sd]$/.test(word)) cut(3, 'y');
  else if (/(?:s|x|z|ch|sh|o)es$/.test(word)) {
    cut(2);
    cut(1);
  } else if (/[^s]s$/.test(word)) cut(1);
  else if (ending) {
    const stem = word.slice(0, -ending.length);
    // "shed" is not from "she", nor "seed" from "see".
    if (!/[aeiouy]/.test(stem) || (stem.length <= 3 && /[aeiou]$/.test(stem))) return out;
    // planned from plan; hoping from hope, never from hop; the rest may or may not have lost an e.
    if (stem.length > 3 && /([bdgkmnprt])\1$/.test(stem)) cut(ending.length + 1);
    else if (stem.length <= 3 && /^[^aeiou]*[aeiou][^aeiouwxy]$/.test(stem)) cut(ending.length, 'e');
    else {
      cut(ending.length);
      cut(ending.length, 'e');
    }
  }
  return out;
}

/**
 * A Tagalog word without a common beginning (nag-, mag-, naka-, pag-, ipa-) or -han or -hin, when at least four
 * letters are left. Before a vowel those beginnings are written with a hyphen, which already splits them off, so a
 * consonant has to follow. ma-, bare -in and -an, -um- and -in- are left out: they read Manila as "nila", kapitan as
 * "kapit", lumang as "lang" and minute as "mute".
 */
export function roots(word: string): string[] {
  if (WHOLE.has(word)) return [];
  const root = /^(?:naka|nag|mag|pag|ipa)([b-df-hj-np-tv-z][a-z]{3,})$/.exec(word)?.[1] ?? /^([a-z]{3,}[aeiou])h[ai]n$/.exec(word)?.[1];
  return root ? [root] : [];
}

/** Whether a written word is the typed one with another ending, or its Tagalog root. */
export function sameRoot(typed: string, written: string): boolean {
  const mine = [...bases(typed), ...roots(typed)];
  return bases(written).some((base) => mine.includes(base)) || roots(typed).some((root) => roots(written).includes(root));
}

/** The words of each record, and of all the records of one kind, kept while they are. */
const tokens = new WeakMap<object, string[]>();
const vocabularies = new WeakMap<AppData, Partial<Record<'note' | 'other', Set<string>>>>();
/** From every record of the kind, whatever time the first search to need them asked about. */
function vocabulary(data: AppData, kind: 'note' | 'other'): Set<string> {
  let kept = vocabularies.get(data);
  if (!kept) vocabularies.set(data, (kept = {}));
  let all = kept[kind];
  if (all) return all;
  all = kept[kind] = new Set();
  for (const entry of kind === 'note' ? noteEntries(data) : otherEntries(data)) {
    let words = tokens.get(entry.record);
    if (!words) tokens.set(entry.record, (words = [...new Set(textsOf(entry).flatMap((text) => text.match(/[\p{L}\p{N}]{3,}/gu) ?? []))]));
    for (const word of words) all.add(word);
  }
  return all;
}

const textsOf = (entry: Entry) => folded(entry.record, () => entry.texts.map((t) => t.text()));

interface Matched {
  entry: Entry;
  texts: string[];
  /** How many of the words were found, and how many of those only in another form. */
  hits: number;
  loose: number;
  score: number;
  /** For each text, how much of what was asked it holds. */
  lines: number[];
  /** For each word, the texts that hold it. */
  in: number[][];
}

/**
 * How each record of one kind holds each word: as typed, or, when few have it so, with another ending or one letter
 * off. Each kind counts its own, so that the notes found are the same whether or not other things are searched.
 */
function match(data: AppData, kind: 'note' | 'other', list: Entry[], words: string[], marked: Set<string>): Matched[] {
  const all = list.map((entry) => ({ entry, texts: textsOf(entry) }));
  const exact = words.map((word) => all.map(({ texts }) => texts.map((text) => quality(text, word))));
  const other = words.map((word, w) => {
    if (word.length < 3 || exact[w]!.filter((texts) => texts.some(Boolean)).length >= FEW) return [];
    const like: string[] = [];
    for (const known of vocabulary(data, kind)) {
      if (known !== word && (sameRoot(word, known) || (word.length >= 4 && known[0] === word[0] && nearly(word, known)))) like.push(known);
    }
    for (const known of like) marked.add(known);
    return like;
  });
  return all.map(({ entry, texts }, r) => {
    const out: Matched = { entry, texts, hits: 0, loose: 0, score: 0, lines: texts.map(() => 0), in: words.map(() => []) };
    words.forEach((_, w) => {
      const typed = exact[w]![r]!;
      const asTyped = typed.some(Boolean);
      let best = 0;
      texts.forEach((text, index) => {
        // Another form counts only as a whole word, and for less.
        const found = asTyped ? typed[index]! : other[w]!.some((known) => quality(text, known) === 3) ? 1.8 : 0;
        const gain = found * entry.texts[index]!.weight;
        if (!gain) return;
        out.in[w]!.push(index);
        best = Math.max(best, gain);
        out.lines[index]! += gain;
      });
      if (best > 0) {
        out.hits += 1;
        if (!asTyped) out.loose += 1;
      }
      out.score += best;
    });
    return out;
  });
}

/** A record saved in the time asked about, if one was. */
const inTime = ({ from, to }: Asked, at?: string) => !from || (at !== undefined && new Date(at) >= from && new Date(at) < to!);

/** The notes that have every word, as the one search finds them: those with the words as typed first, then by whose words. */
export function searchNotes(data: AppData, query: string, now: Date): NoteHit[] {
  const asked = readQuery(query, now);
  const { words } = asked;
  const list = [...noteEntries(data)].filter(({ found }) => inTime(asked, found.at));
  if (!words.length) return list.map(({ record }) => ({ note: record as Note, origin: 'own' }));
  return match(data, 'note', list, words, new Set())
    .filter((m) => m.hits === words.length)
    .map(({ entry, loose, in: held }) => {
      // The first level of words, the person's own first, by which every word has been seen.
      // The texts say whose a word is. The marks stand for one only when no text has it, as a name behind a handle.
      const level = Math.max(...held.map((texts) => {
        const whose = texts.flatMap((i) => entry.texts[i]!.origin ?? []);
        return whose.length ? Math.min(...whose.map((origin) => ORIGINS.indexOf(origin))) : 0;
      }));
      return { note: entry.record as Note, origin: ORIGINS[level]!, loose, level };
    })
    .sort((a, b) => a.loose - b.loose || a.level - b.level)
    .map(({ note, origin }) => ({ note, origin }));
}

/** What a search of Mind finds: the notes that the other searches find, then the other nodes by title or tag. */
export function searchMemories(data: AppData, query: string, now: Date): MindNode[] {
  if (!query.trim()) return [];
  const byNote = new Map(data.mind.nodes.filter((n) => n.kind === 'note').map((n) => [n.refId, n]));
  const notes = searchNotes(data, query, now).flatMap(({ note }) => byNote.get(note.id) ?? []);
  // A thought is part of its note, so neither is listed a second time.
  const rest = searchMind(data.mind, query).filter((n) => n.kind !== 'note' && n.kind !== 'thought');
  // A topic is also found by its other names, so an old one still works.
  const word = fold(query.trim());
  const known = new Set(data.topics.filter((t) => t.also.some((name) => fold(name).includes(word))).map((t) => `topic:${t.id}`));
  return [...notes, ...rest, ...data.mind.nodes.filter((n) => known.has(n.id) && !rest.includes(n))];
}

const LINE = 140;

/** The line that holds the first of these words, cut around it when it is long. */
export function lineWith(text: string, words: string[]): string {
  const plain = fold(text);
  const at = Math.min(...words.map((w) => plain.indexOf(w)).filter((i) => i >= 0), text.length);
  // Folding keeps the length for all but a few rare letters, and then the line is only cut elsewhere.
  const first = at === text.length ? 0 : text.lastIndexOf('\n', at - 1) + 1;
  const last = text.indexOf('\n', at === text.length ? 0 : at);
  const line = text.slice(first, last < 0 ? undefined : last).trim();
  if (line.length <= LINE) return line;
  const from = Math.max(0, Math.min((at === text.length ? 0 : at - first) - 50, line.length - LINE));
  const cut = from ? line.indexOf(' ', from) + 1 : 0;
  return `${cut ? '…' : ''}${line.slice(cut, cut + LINE).replace(/\s\S*$/, '')}…`;
}

export interface Results {
  found: Found[];
  total: number;
  /** Folded, for showing what matched. */
  words: string[];
  when?: string;
  /** Not every word was found together, so these only come close. */
  close: boolean;
}

export function searchAll(data: AppData, query: string, now: Date, limit = 40): Results {
  const asked = readQuery(query, now);
  const { words, from, when } = asked;
  const none = { found: [], total: 0, words, close: false };
  if (!words.length && !from) return none;

  const marked = new Set(words);
  const scored = ([['note', noteEntries(data)], ['other', otherEntries(data)]] as const)
    .flatMap(([kind, list]) => match(data, kind, [...list].filter(({ found }) => inTime(asked, found.at)), words, marked))
    .map((m) => {
      // The text to show is the one that holds most of what was asked.
      const index = m.lines.reduce((top, gain, i) => (m.entry.texts[i]!.line && gain > (m.lines[top] ?? 0) ? i : top), -1);
      const { at } = m.entry.found;
      // Between equal matches the newer comes first. It never outweighs a better match.
      const age = at ? Math.max(0, daysBetween(dayKey(new Date(at)), dayKey(now))) : 365;
      return { entry: m.entry, hits: m.hits, loose: m.loose, index, score: m.score + 0.5 / (1 + age / 30) };
    });

  const whole = scored.filter((s) => s.hits === words.length);
  // Nothing has every word: show what has most of them, and say so.
  const most = Math.max(0, ...scored.map((s) => s.hits));
  const matches = whole.length ? whole : most * 2 >= words.length && most > 0 ? scored.filter((s) => s.hits === most) : [];
  // Words as typed always come before other forms of them.
  matches.sort((a, b) => (words.length ? a.loose - b.loose || b.score - a.score : 0) || (b.entry.found.at ?? '').localeCompare(a.entry.found.at ?? ''));

  const shown = [...marked];
  const found = matches.slice(0, limit).map(({ entry, index }): Found => {
    const at = index >= 0 ? entry.texts[index]! : entry.texts[0]!;
    const isNote = entry.found.kind === 'note';
    const text = index >= 0 ? lineWith(at.text(), shown) : isNote ? lineWith(lead(entry.record as Note).text || 'Voice note', shown) : at.text();
    // A person or task is known by its name, wherever the words were.
    const name = entry.texts[0]!.text();
    return isNote || text === name
      ? { ...entry.found, title: text, ...(at.origin ? { origin: at.origin } : {}) }
      : { ...entry.found, title: name, detail: index > 0 ? text : entry.found.detail };
  });
  return { found, total: matches.length, words: shown, close: words.length > 0 && !whole.length, ...(when ? { when } : {}) };
}

/** A line in pieces, with the searched words apart. */
export function pieces(line: string, words: string[]): { text: string; hit: boolean }[] {
  const plain = fold(line);
  const useful = words.map((w) => w.replace(/^[#@]/, '')).filter(Boolean).sort((a, b) => b.length - a.length);
  if (plain.length !== line.length || !useful.length) return [{ text: line, hit: false }];
  const pattern = new RegExp(useful.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
  const out: { text: string; hit: boolean }[] = [];
  let last = 0;
  for (const match of plain.matchAll(pattern)) {
    if (match.index > last) out.push({ text: line.slice(last, match.index), hit: false });
    out.push({ text: line.slice(match.index, match.index + match[0].length), hit: true });
    last = match.index + match[0].length;
  }
  if (last < line.length) out.push({ text: line.slice(last), hit: false });
  return out;
}

/** The people and topics written about most, as something to press. */
export function topMarks(data: AppData, limit = 6): string[] {
  const count = new Map<string, number>();
  const people = handleNames(data);
  for (const note of data.notes) for (const mark of [...note.tags.map((t) => `#${t}`), ...note.handles.flatMap((h) => people.get(h) ?? [])]) count.set(mark, (count.get(mark) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([mark]) => mark);
}
