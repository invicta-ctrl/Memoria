// Finding an exercise by what someone types with one thumb: any order of words, short names, plurals and slips.
import { MUSCLE_LABELS } from './logic';
import type { LibraryExercise } from './library';

/** What lifters write for short. */
const SHORT: Record<string, string> = {
  db: 'dumbbell', dbs: 'dumbbell', bb: 'barbell', kb: 'kettlebell', bw: 'bodyweight', ohp: 'overhead press', bp: 'bench press', rdl: 'romanian deadlift', sldl: 'stiff legged deadlift', dl: 'deadlift', cgbp: 'close grip bench press',
  ext: 'extension', extn: 'extension', tri: 'triceps', tris: 'triceps', tricep: 'triceps', bi: 'biceps', bis: 'biceps', bicep: 'biceps', ham: 'hamstring', hams: 'hamstring', quad: 'quads', delt: 'delt', delts: 'delt', ab: 'ab', abs: 'core',
  single: 'one', pushup: 'push up', pullup: 'pull up', chinup: 'chin up', situp: 'sit up', stepup: 'step up', pulldown: 'pull down', pushdown: 'push down', pressdown: 'push down', skullcrusher: 'skull crusher', flye: 'fly', lats: 'lat', military: 'military', legged: 'leg',
};

/** "DB push-ups" as its words: dumbbell, push, up. */
export const words = (text: string): string[] =>
  text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').split(/[^a-z0-9/]+/).filter(Boolean)
    .flatMap((word) => (SHORT[word] ?? SHORT[word.replace(/s$/, '')] ?? word).split(' '))
    .map((word) => (word.length > 2 && /[^s]s$/.test(word) && word !== 'biceps' && word !== 'triceps' ? word.slice(0, -1) : word));

/** How many letters to add, drop, change or swap, counted up to `most`. */
export function slips(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let [before, last]: [number[], number[]] = [[], Array.from({ length: b.length + 1 }, (_, i) => i)];
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const same = a[i - 1] === b[j - 1];
      row[j] = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j]!, before[j - 2]! + 1);
    }
    [before, last] = [last, row];
  }
  return last[b.length]!;
}

/** How well one typed word fits one word of an exercise: 0 is the word itself. undefined when it does not. */
function fit(typed: string, word: string): number | undefined {
  if (typed === word) return 0;
  if (word.startsWith(typed)) return 1;
  if (typed.length < 4) return undefined;
  const most = typed.length > 6 ? 2 : 1;
  // A slip in a word still being typed is looked for in as much of the word as there is.
  const found = Math.min(slips(typed, word, most), slips(typed, word.slice(0, typed.length), most));
  return found <= most ? 2 + found : undefined;
}

const held = new WeakMap<LibraryExercise, { name: string[]; more: string[] }>();
function wordsOf(e: LibraryExercise) {
  let own = held.get(e);
  if (!own) {
    const name = words(e.name);
    // "Pull down" is also one word, for a slip in it.
    const joined = name.slice(1).flatMap((word, i) => (word === 'up' || word === 'down' ? [name[i]! + word] : []));
    own = { name: [...name, ...joined], more: words([e.on, e.also ?? '', ...e.primary.map((m) => MUSCLE_LABELS[m])].join(' ')) };
    held.set(e, own);
  }
  return own;
}

/** The exercises that fit every word typed, the best first. `often` are ids done before, which win a near tie. */
export function find(query: string, all: LibraryExercise[], often: ReadonlySet<string> = new Set()): LibraryExercise[] {
  const typed = words(query);
  if (!typed.length) return all;
  const scored = all.flatMap((e) => {
    const { name, more } = wordsOf(e);
    let score = name.length * 0.3;
    for (const word of typed) {
      const best = Math.min(...name.map((w) => fit(word, w) ?? Infinity), ...more.map((w) => (fit(word, w) ?? Infinity) + 1));
      if (best === Infinity) return [];
      score += best;
    }
    if (often.has(e.id)) score -= 1.5;
    if (!e.id.startsWith('lib-')) score -= 1;
    return [{ e, score }];
  });
  return scored.sort((a, b) => a.score - b.score || a.e.name.localeCompare(b.e.name)).map(({ e }) => e);
}
