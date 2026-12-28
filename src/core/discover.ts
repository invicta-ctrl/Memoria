// Finds what notes are about by counting their words: TF-IDF weights, grouped by non-negative matrix factorization.
// No model and no network. Pure and repeatable: it starts from the notes most like many others, never at random, so the
// same notes always give the same groups. Astral Cortex uses the same method for the records on the PC.

export interface Group {
  /** Its most telling words, best first. */
  words: string[];
  /** Positions in the list that was given. */
  members: number[];
}

const MAX_WORDS = 400;
const MIN_MEMBERS = 3;
const ROUNDS = 25;
const TINY = 1e-9;

/** Words that say nothing about a text's subject, in English and Tagalog. */
const COMMON = new Set(
  (
    'about above after again against all also although always and another any anything are around ask away back because been before being below best better between both but came can cannot ' +
    'come could did does doing done down during each either else even ever every everything few first for found from further gave get gets getting give given goes going gone good got had has ' +
    'have having her here him his how however into isn its itself just keep know last least less let like made make makes making many may maybe might mine more most much must need needs never ' +
    'new next not nothing now off often one only onto other our out over own perhaps please put quite rather really same say says see seen several she should since some something still such ' +
    'take than thank that the their them then there these they thing things think this those though through too try two under until use used using very want was way well were what when where ' +
    'whether which while who whole whose why will with within without work would yes yet you your ' +
    'akin ako amin ang aking alin atin ating ayaw ayon bakit bago bawat dahil dapat dati dito diyan doon gusto habang hanggang hindi iba ikaw inyo isa ito iyan iyon kami kanila kanya kapag kasi ' +
    'kaya kayo kung lahat lamang lang man marami may mayroon meron mga mismo muna naman namin nang nasa natin nila ninyo nito niya noon para pero pwede rin sabi saan siya sila talaga tapos tayo una wala yung'
  ).split(' '),
);

/** Whether a word, without capitals or accents, can say what a text is about. */
export const isTelling = (word: string): boolean => word.length > 2 && word.length < 30 && !/^\d/.test(word) && !COMMON.has(word);

/** At most `limit` groups, the largest first. Texts that fit none are left out, and often there is no group at all. */
export function findGroups(texts: string[][], limit = 12): Group[] {
  const count = texts.length;
  if (count < MIN_MEMBERS) return [];

  // The vocabulary: words in three texts or more, but not in most of them.
  const uses = new Map<string, number>();
  for (const words of texts) for (const w of new Set(words)) uses.set(w, (uses.get(w) ?? 0) + 1);
  const idf = (w: string) => Math.log((count + 1) / uses.get(w)!);
  const vocabulary = [...uses.keys()]
    .filter((w) => uses.get(w)! >= MIN_MEMBERS && uses.get(w)! <= Math.max(MIN_MEMBERS, count * 0.4))
    .sort((a, b) => uses.get(b)! * idf(b) - uses.get(a)! * idf(a) || (a < b ? -1 : 1))
    .slice(0, MAX_WORDS);
  const column = new Map(vocabulary.map((w, i) => [w, i]));

  // Each text as its weighted words, of length 1.
  const rows = texts.map((words) => {
    const row = new Map<number, number>();
    for (const w of words) {
      const c = column.get(w);
      if (c !== undefined) row.set(c, (row.get(c) ?? 0) + 1);
    }
    for (const [c, n] of row) row.set(c, (1 + Math.log(n)) * idf(vocabulary[c]!));
    const length = Math.hypot(...row.values()) || 1;
    for (const [c, v] of row) row.set(c, v / length);
    return row;
  });

  const seeds = startingPoints(rows, vocabulary.length, Math.min(limit, Math.max(2, Math.round(Math.sqrt(count / 2)))));
  const k = seeds.length;
  if (!k) return [];
  const H = seeds.map((seed) => {
    const line = new Float64Array(vocabulary.length).fill(1e-4);
    for (const [c, v] of rows[seed]!) line[c]! += v;
    return line;
  });
  const W = rows.map((row) => Float64Array.from(H.map((line) => 1e-4 + dot(row, line))));

  // Lee and Seung's updates. Only the words a text has are visited.
  for (let round = 0; round < ROUNDS; round++) {
    const HH = H.map((a) => H.map((b) => full(a, b)));
    rows.forEach((row, d) => {
      const w = W[d]!;
      const below = HH.map((line) => full(line, w));
      for (let t = 0; t < k; t++) w[t]! *= dot(row, H[t]!) / (below[t]! + TINY);
    });
    const above = H.map(() => new Float64Array(vocabulary.length));
    const WW = H.map(() => new Float64Array(k));
    rows.forEach((row, d) => {
      const w = W[d]!;
      for (let t = 0; t < k; t++) {
        for (const [c, v] of row) above[t]![c]! += w[t]! * v;
        for (let u = 0; u < k; u++) WW[t]![u]! += w[t]! * w[u]!;
      }
    });
    const old = H.map((line) => line.slice());
    for (let t = 0; t < k; t++) {
      for (let c = 0; c < vocabulary.length; c++) {
        let below = TINY;
        for (let u = 0; u < k; u++) below += WW[t]![u]! * old[u]![c]!;
        H[t]![c] = (old[t]![c]! * above[t]![c]!) / below;
      }
    }
  }

  const topics = H.map((line, t): Group => {
    const best = [...line.keys()].sort((a, b) => line[b]! - line[a]! || a - b).slice(0, 4).filter((c) => line[c]! > 0);
    const size = Math.sqrt(full(line, line));
    // A text belongs where most of its weight is, and only if it really has two of the topic's words.
    const members = [...rows.keys()].filter((d) => {
      const mine = W[d]![t]! * size;
      const all = W[d]!.reduce((sum, v, u) => sum + v * Math.sqrt(full(H[u]!, H[u]!)), 0);
      return mine > all / 2 && best.filter((c) => rows[d]!.has(c)).length >= 2;
    });
    return { words: best.map((c) => vocabulary[c]!), members };
  });
  return topics.filter((topic) => topic.members.length >= MIN_MEMBERS).sort((a, b) => b.members.length - a.members.length || (a.words[0]! < b.words[0]! ? -1 : 1));
}

function dot(row: Map<number, number>, line: Float64Array): number {
  let sum = 0;
  for (const [c, v] of row) sum += v * line[c]!;
  return sum;
}

function full(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i]! * b[i]!;
  return sum;
}

/** The texts most like many others, each unlike the ones already taken. */
function startingPoints(rows: Map<number, number>[], width: number, wanted: number): number[] {
  const middle = new Float64Array(width);
  for (const row of rows) for (const [c, v] of row) middle[c]! += v;
  const open = rows.map((row) => dot(row, middle) - (row.size ? 1 : 0));
  const seeds: number[] = [];
  while (seeds.length < wanted) {
    let best = -1;
    for (let d = 0; d < rows.length; d++) if (open[d]! > 0.05 && (best < 0 || open[d]! > open[best]!)) best = d;
    if (best < 0) break;
    seeds.push(best);
    const line = new Float64Array(width);
    for (const [c, v] of rows[best]!) line[c] = v;
    rows.forEach((row, d) => { open[d]! *= Math.max(0, 1 - 2 * dot(row, line)); });
    open[best] = 0;
  }
  return seeds;
}
