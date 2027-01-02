// What the notes are about, worked out from their titles by plain rules: words, and pairs of words, that several
// notes share. What is linked together counts for more than what is only repeated.
import { degree, type Graph } from './graph';

export interface Subject { text: string; /** how many notes share it */ notes: number; /** the note it is written at */ at: number; group: number }

const FEWEST = 3;
/** A word in more than this share of the notes says nothing about any of them. */
const COMMON = 0.25;
/** At least this share of its notes lie in one group: else it is a turn of phrase, not a subject. */
const AT_HOME = 0.5;
const PER_GROUP = 6;
// shortcut: only the most frequent candidates are looked at closely, which bounds the work in a very large vault
const CANDIDATES = 3000;

const FILLER = new Set(
  `a about above across after again against all almost along already also although always am among an and another any anything are around as at away back be became because been before behind being below between both but by came can cannot could did do does doing done down during each either else enough etc even ever every everyone everything few first for from gave get gets getting give go goes going gone good got had has have having he her here hers herself him himself his how however i if in inside instead into is it its itself just keep kept know last later least less let like little long look made make makes many may maybe me mean might mine more most much must my myself near need never new next no nobody none not nothing now of off often old on once one only onto or other others our ours out outside over own part per perhaps please put quite rather really same saw say see seem several shall she should show since so some something soon still such take than that the their theirs them themselves then there these they thing things this those though through till to today together tomorrow too took toward try two under until up upon us use used using very via want was way we well went were what when where whether which while who whom whose why will with within without worked would yes yesterday yet you your yours yourself
  note notes list lists draft copy version page untitled entry update updates summary question questions idea ideas plan plans checklist pass open forget learned problems`.split(/\s+/),
);
/** Words too general to name anything alone; in a pair ("sleep data") they may still be part of a subject. */
const GENERAL = new Set(
  `app apps src main test tests testing file files code data page pages project projects dist web sync nav folder folders script scripts build lib output config index module tool tools work task tasks thing stuff info item items change changes fix fixes error issue issues run log logs new old`.split(/\s+/),
);
const WORD = /[\p{L}\p{N}][\p{L}\p{N}'\u2019-]*/gu;
const LETTER = /\p{L}/u;
const telling = (word: string) => word.length > 2 && LETTER.test(word) && !FILLER.has(word) && !/^\d/.test(word);

/** What a machine put into a title and is never a subject: ids, numbering, app names, "session" and "turn". */
const MACHINE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f-]{4,}\b|\b(?=[a-f]*\d)[0-9a-f]{8,}\b|#\d+|\b(claude[- ]code|antigravity|gemini[- ]cli|astral[- ]router|claude[- ]duet|session|turn)\b/gi;

/** The words and pairs of a title that could be a subject, each once. */
function termsOf(written: string): Set<string> {
  // replaced by a mark, not a space: words on either side of it are not a pair
  const title = written.replace(MACHINE, ' . ');
  const terms = new Set<string>();
  let before = '';
  let end = -1;
  for (const match of title.toLowerCase().matchAll(WORD)) {
    const word = match[0];
    const good = telling(word);
    // a pair is two such words with nothing but a space between them
    if (good && before && match.index === end + 1 && title[end] === ' ') terms.add(`${before} ${word}`);
    if (good && !GENERAL.has(word)) terms.add(word);
    before = good ? word : '';
    end = match.index + word.length;
  }
  return terms;
}

/** As it is mostly written. How it looks at the start of a title says little, so that counts only if there is nothing else. */
function spelling(term: string, titles: string[]): string {
  const inside = new Map<string, number>(), atStart = new Map<string, number>();
  for (const title of titles) {
    const i = title.toLowerCase().indexOf(term);
    if (i < 0) continue;
    const form = title.slice(i, i + term.length);
    const count = i ? inside : atStart;
    count.set(form, (count.get(form) ?? 0) + 1);
  }
  const forms = inside.size ? inside : atStart;
  return [...forms].sort((a, b) => b[1] - a[1])[0]?.[0] ?? term;
}

/** The subjects of a map: the strongest of each group first, then the second of each, and so on. */
export function subjects(graph: Graph, most = 40): Subject[] {
  // what is private stays off the map's names, and what a tool did is not a subject of anyone's
  const counted = graph.notes.map((n) => !n.private && !n.person && !n.coded && n.author !== 'other');
  const times = new Map<string, number>();
  graph.notes.forEach((n, i) => {
    if (counted[i]) for (const term of termsOf(n.title)) times.set(term, (times.get(term) ?? 0) + 1);
  });
  const ceiling = Math.max(FEWEST, graph.notes.length * COMMON);
  const found = new Map<string, { term: string; notes: number[]; inside: number }>();
  for (const [term] of [...times].filter(([, n]) => n >= FEWEST && n <= ceiling).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, CANDIDATES)) found.set(term, { term, notes: [], inside: 0 });
  if (!found.size) return [];
  const held: string[][] = graph.notes.map((n, i) => {
    const mine = counted[i] ? [...termsOf(n.title)].filter((t) => found.has(t)) : [];
    for (const term of mine) found.get(term)!.notes.push(i);
    return mine;
  });
  for (let l = 0; l < graph.linkA.length; l++) {
    const b = held[graph.linkB[l]!]!;
    for (const term of held[graph.linkA[l]!]!) if (b.includes(term)) found.get(term)!.inside++;
  }

  const ranked = [...found.values()]
    // a pair says more than one of its words
    .map((s) => ({ ...s, score: (s.inside + s.notes.length / 4) * (s.term.includes(' ') ? 1.5 : 1) }))
    .sort((a, b) => b.score - a.score || (a.term < b.term ? -1 : 1));
  const taken: Subject[] = [];
  const claimed: Set<number>[] = [];
  const inGroup = new Map<number, number>();
  for (const { term, notes } of ranked) {
    if (taken.length === most) break;
    const homes = new Map<number, number>();
    for (const i of notes) homes.set(graph.groupOf[i]!, (homes.get(graph.groupOf[i]!) ?? 0) + 1);
    const [group, there] = [...homes].reduce((a, b) => (b[1] > a[1] ? b : a));
    if (there < notes.length * AT_HOME || (inGroup.get(group) ?? 0) >= PER_GROUP) continue;
    // another name for much the same notes
    if (claimed.some((set) => notes.reduce((n, i) => n + (set.has(i) ? 1 : 0), 0) > Math.min(set.size, notes.length) / 2)) continue;
    claimed.push(new Set(notes));
    inGroup.set(group, (inGroup.get(group) ?? 0) + 1);
    const at = notes.filter((i) => graph.groupOf[i] === group).reduce((a, b) => (degree(graph, b) > degree(graph, a) ? b : a));
    taken.push({ text: spelling(term, notes.map((i) => graph.notes[i]!.title)), notes: notes.length, at, group });
  }
  const turn = new Map<Subject, number>();
  const had = new Map<number, number>();
  for (const s of taken) {
    turn.set(s, had.get(s.group) ?? 0);
    had.set(s.group, turn.get(s)! + 1);
  }
  return taken.sort((a, b) => turn.get(a)! - turn.get(b)!);
}
