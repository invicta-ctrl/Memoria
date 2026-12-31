// One search over everything: notes, tasks, people and workouts. No model and no network, so it works offline and
// every result can show the line it was found in.
import { addDays, dayKey, daysBetween, fromDayKey, isDayKey, weekday, weekStart } from './dates';
import { lead } from './notes';
import { fold, ORIGINS, originOf, type Origin } from './recall';
import { href } from './router';
import { GLUE, stem } from './text';
import type { AppData, IsoDateTime, Note } from './types';

export type FoundKind = 'note' | 'task' | 'person' | 'workout';

export interface Found {
  kind: FoundKind;
  id: string;
  /** The line with the words in it, as it was written. */
  title: string;
  /** What else tells this result apart: a project, a ring of people. */
  detail?: string;
  at?: IsoDateTime;
  /** A note marked private. */
  private?: true;
  /** For a note: whose words matched. */
  origin?: Origin;
  href: string;
}

export interface Asked {
  words: string[];
  /** Words that hold a sentence together: they count a little and are never required. */
  small?: string[];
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
  ('anything blurted capture captured find i idea ideas last mention mentioned note noted notes said say show some something tell thing things think thought thoughts whom write wrote kong mga sino').split(' '),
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
      // A date without a year is the last one there was: the 29th of February may be years back. A date that no year
      // has, the 31st of February, is no date.
      for (let year = now.getFullYear(); year >= now.getFullYear() - 8; year -= 1) {
        const date = new Date(year, month, Number(m[2] ?? m[3]), 12);
        if (date.getMonth() === month && dayKey(date) <= today) return days(dayKey(date), 1);
      }
      return null;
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
  const words = rest.filter((w) => !FILLER.has(w) && !GLUE.has(w));
  // A search for only such words, "what if" for one, still means them.
  const only = !words.length && !time;
  const small = only || !words.length ? [] : rest.filter((w) => GLUE.has(w));
  return { words: only ? rest : words, ...(small.length ? { small } : {}), ...(time ?? {}) };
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

function* entries(data: AppData): Generator<Entry> {
  const names = new Map(data.people.flatMap((p) => (p.handle ? [[p.handle.toLowerCase(), p.name] as const] : [])));
  for (const note of data.notes) {
    const marks = () => [...note.tags.map((t) => `#${t}`), ...note.handles.map((h) => `@${h} ${names.get(h) ?? ''}`), ...note.links].join(' ');
    yield {
      record: note,
      texts: [...noteTexts(note), { text: marks, weight: 1 }],
      found: { kind: 'note', id: note.id, at: note.createdAt, href: href('notes', note.id), ...(note.private ? { private: true } : {}) },
    };
  }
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

/** Known words that differ from a typed one by a letter, for when the typed one is nowhere. */
function spelledLike(word: string, texts: Iterable<string>): string[] {
  if (word.length < 4) return [];
  const like = new Set<string>();
  for (const text of texts) for (const [known] of text.matchAll(/[\p{L}\p{N}]{3,}/gu)) if (known[0] === word[0] && nearly(word, known)) like.add(known);
  return [...like];
}

const LINE = 140;

/** The line that holds the first of these words, cut around it when it is long. */
export function lineWith(text: string, words: string[]): string {
  // Line by line: folding can change a text's length, so a place in the folded text is not one in the text.
  const lines = text.split('\n');
  let line = lines[0]!;
  let at = 0;
  let length = 0;
  for (const one of lines) {
    const plain = fold(one.trim());
    const found = words.map((w) => plain.indexOf(w)).filter((i) => i >= 0);
    if (!found.length) continue;
    line = one.trim();
    at = Math.min(...found);
    length = Math.max(...words.filter((w) => plain.indexOf(w) === at).map((w) => w.length));
    break;
  }
  line = line.trim();
  if (line.length <= LINE) return line;
  // Where that is in the line as written.
  let written = 0;
  for (let plain = 0; written < line.length && plain < at; written += 1) plain += fold(line[written]!).length;
  const from = Math.max(0, Math.min(written - 50, line.length - LINE));
  // On a word where one starts before the match. A long link, or Chinese or Thai, has none: cut where the match asks.
  const space = from ? line.indexOf(' ', from) : -1;
  const cut = space >= 0 && space < written ? space + 1 : from;
  let shown = line.slice(cut, cut + LINE);
  // The part of a word left at the end goes, unless the match is in it.
  const end = shown.search(/\s\S*$/);
  if (end >= written - cut + length) shown = shown.slice(0, end);
  return `${cut ? '…' : ''}${shown}…`;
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
  const { words, small = [], from, to, when } = asked;
  const none = { found: [], total: 0, words, close: false };
  if (!words.length && !from) return none;

  const all = [...entries(data)].filter(({ found: { at } }) => !from || (at !== undefined && new Date(at) >= from && new Date(at) < to!));
  const textsOf = (entry: Entry) => folded(entry.record, () => entry.texts.map((t) => t.text()));
  // The word a Tagalog verb was made from also finds it, where it stands as a whole word and after every exact match.
  const roots = new Map(words.flatMap((word) => (stem(word) === word ? [] : [[word, stem(word)] as const])));
  const found_as = (text: string, word: string) => quality(text, word) > 0 || (roots.has(word) && quality(text, roots.get(word)!) === 3);
  const missing = words.filter((word) => !all.some((entry) => textsOf(entry).some((text) => found_as(text, word))));
  const spelled = new Map(missing.map((word) => [word, spelledLike(word, (function* () { for (const entry of all) yield* textsOf(entry); })())]));

  const scored = all.flatMap((entry) => {
    const texts = textsOf(entry);
    let score = 0;
    let hits = 0;
    let exact = 0;
    const lines = texts.map(() => 0);
    for (const word of words) {
      let best = 0;
      let asWritten = false;
      texts.forEach((text, index) => {
        const { weight } = entry.texts[index]!;
        const like = spelled.get(word)?.length ? Math.max(...spelled.get(word)!.map((w) => quality(text, w))) * 0.6 : 0;
        const own = quality(text, word);
        if (own > 0) asWritten = true;
        const root = !own && roots.has(word) && quality(text, roots.get(word)!) === 3 ? 1.5 : 0;
        const gain = Math.max(own, like, root) * weight;
        best = Math.max(best, gain);
        lines[index]! += gain;
      });
      if (best > 0) hits += 1;
      if (asWritten) exact += 1;
      score += best;
    }
    for (const word of small) {
      const gains = texts.map((text, index) => (quality(text, word) === 3 ? 0.6 * entry.texts[index]!.weight : 0));
      gains.forEach((gain, index) => (lines[index]! += gain / 10));
      score += Math.max(0, ...gains);
    }
    // The text to show is the one that holds most of what was asked.
    const index = lines.reduce((top, gain, i) => (entry.texts[i]!.line && gain > (lines[top] ?? 0) ? i : top), -1);
    const { at } = entry.found;
    // Between equal matches the newer comes first. It never outweighs a better match.
    const age = at ? Math.max(0, daysBetween(dayKey(new Date(at)), dayKey(now))) : 365;
    return [{ entry, hits, exact, index, score: score + 0.5 / (1 + age / 30) }];
  });

  const whole = scored.filter((s) => s.hits === words.length);
  // Nothing has every word: show what has most of them, and say so.
  const most = Math.max(0, ...scored.map((s) => s.hits));
  const matches = whole.length ? whole : most * 2 >= words.length && most > 0 ? scored.filter((s) => s.hits === most) : [];
  matches.sort((a, b) => (words.length ? b.exact - a.exact || b.score - a.score : 0) || (b.entry.found.at ?? '').localeCompare(a.entry.found.at ?? ''));

  const marked = [...words, ...roots.values(), ...[...spelled.values()].flat()];
  const found = matches.slice(0, limit).map(({ entry, index }): Found => {
    const at = index >= 0 ? entry.texts[index]! : entry.texts[0]!;
    const isNote = entry.found.kind === 'note';
    const text = index >= 0 ? lineWith(at.text(), marked) : isNote ? lineWith(lead(entry.record as Note).text || 'Voice note', marked) : at.text();
    // A person or task is known by its name, wherever the words were.
    const name = entry.texts[0]!.text();
    return isNote || text === name
      ? { ...entry.found, title: text, ...(at.origin ? { origin: at.origin } : {}) }
      : { ...entry.found, title: name, detail: index > 0 ? text : entry.found.detail };
  });
  return { found, total: matches.length, words: marked, close: words.length > 0 && !whole.length, ...(when ? { when } : {}) };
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
  const people = new Map(data.people.flatMap((p) => (p.handle ? [[p.handle.toLowerCase(), p.name] as const] : [])));
  for (const note of data.notes) for (const mark of [...note.tags.map((t) => `#${t}`), ...note.handles.flatMap((h) => people.get(h) ?? [])]) count.set(mark, (count.get(mark) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([mark]) => mark);
}
