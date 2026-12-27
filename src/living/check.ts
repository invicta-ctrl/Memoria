// The plain-code checker between the models and the saved page. It holds whatever the models say. A step it cannot
// verify is dropped and the rest is taken; an answer that is not the expected shape changes nothing.
import { fold } from '../core/recall';
import type { Author } from '../core/types';
import { LEAD } from './extract';
import { unsupported } from './facts';
import { related, words } from './match';
import { readAnswer } from './prompt';
import type { Built } from './request';
import { MAX_LINE_CHARS, MAX_LINES, MAX_QUOTES, SECTIONS, type Line, type LivingPage, type Passage, type Section, type Step } from './types';

export interface Checked {
  steps: Step[];
  /** What was dropped and why, for tests. Nothing of it is saved or logged. */
  refused: string[];
}

interface Raw {
  do: 'add' | 'revise' | 'retire';
  line?: unknown;
  section?: unknown;
  text?: unknown;
}

const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Said by code, so words that are not Earl's never read as fact. */
const SAID: Record<Exclude<Author, 'me'>, string> = { ai: 'An AI said', other: 'Someone else wrote' };
const ATTRIBUTED = /^(?:an ai said|someone else wrote)(?: that)?\s*[:,]?\s*/i;
const bare = (text: string) => text.replace(ATTRIBUTED, '');

/** One line of plain text, cut at a word so that no number is cut in two. */
export function tidy(text: unknown, max = MAX_LINE_CHARS): string {
  if (typeof text !== 'string') return '';
  const line = text.replace(/\s+/g, ' ').replace(/^ ?(?:[-*•] |#+ )/, '').trim();
  if (!/\p{L}/u.test(line)) return '';
  if (line.length <= max) return line;
  const cut = line.slice(0, max + 1);
  return cut.slice(0, Math.max(0, cut.lastIndexOf(' '))).trim();
}

const bag = (text: string) => new Set(words(bare(text).replace(LEAD, '')).split(' ').filter(Boolean));
/** How much two lines share of their words, from 0 to 1. */
export function alike(a: string, b: string): number {
  const [x, y] = [bag(a), bag(b)];
  const both = [...x].filter((w) => y.has(w)).length;
  return both / (x.size + y.size - both || 1);
}
/** Lines this alike say the same thing. */
const SAME = 0.85;

/** Said "Not this" to before: the same passages, and for a reworded line, much the same words. */
const removedBefore = (removed: Line[], text: string, quotes: Passage[], adding: boolean) =>
  removed.some((line) => quotes.every((q) => line.quotes.some((o) => o.id === q.id)) && (adding || alike(line.text, text) >= 0.6));

/**
 * `lines` are the page's lines now, removed ones too. `owner` are Earl's names, which a line may use without a passage
 * holding them. `careful` when the passage reads partly like an instruction: a change to a line then waits for Earl.
 * null when the answer is not usable.
 */
export function checkAnswer(answer: unknown, built: Built, page: LivingPage, lines: Line[], owner: string[] = [], careful = false): Checked | null {
  const raw = readAnswer(answer);
  if (!raw) return null;
  const refused: string[] = [];
  const steps: Step[] = [];
  const own = lines.filter((line) => line.pageId === page.id);
  const live = own.filter((line) => !line.removed);
  const removed = own.filter((line) => line.removed);
  const names = [page.title, ...page.names.map((n) => n.replace(/^@/, '')), ...owner];
  const { news } = built;
  const by = news[0]!.by;
  /** The line as it will read, with who said it when that was not Earl. */
  const worded = (text: unknown) => {
    const said = by === 'me' ? '' : `${SAID[by]}: `;
    const rest = tidy(bare(typeof text === 'string' ? text.trim() : ''), MAX_LINE_CHARS - said.length);
    return { rest, text: rest && said + rest };
  };
  const restsOnEarl = (line: Line) => line.by !== 'ai' || line.quotes.some((q) => q.by === 'me');
  const section = (value: unknown, otherwise: Section): Section => (SECTIONS.includes(value as Section) ? (value as Section) : otherwise);

  const adds: Raw[] = [];
  const byLine = new Map<Line, Raw[]>();
  for (const step of raw) {
    if (!record(step) || !['add', 'revise', 'retire'].includes(step.do as string)) {
      refused.push('not a step');
      continue;
    }
    const one = step as unknown as Raw;
    if (one.do === 'add') adds.push(one);
    else {
      const line = live.find((l) => typeof one.line === 'string' && l.id === built.lines.get(one.line));
      if (!line) refused.push(`${one.do}: no such line`);
      else byLine.set(line, [...(byLine.get(line) ?? []), one]);
    }
  }

  let retired = 0;
  for (const [line, all] of byLine) {
    // One step for a line: a revision wins.
    const step = all.find((s) => s.do === 'revise') ?? all[0]!;
    const why = (reason: string) => refused.push(`${step.do}: ${reason}`);
    /** Earl's own lines, and any line when the note is doubtful, change only on his yes. */
    const ask = line.by !== 'ai' || careful;
    if (by !== 'me' && restsOnEarl(line)) why('only Earl\u2019s own words change a line that rests on his');
    else if (step.do === 'retire') {
      if (ask) steps.push({ do: 'disagree', lineId: line.id, text: '', quotes: news });
      else {
        retired += 1;
        steps.push({ do: 'retire', lineId: line.id, quotes: news });
      }
    } else {
      const { rest, text } = worded(step.text);
      // The revised line rests on the new passage and on what it rested on.
      const quotes = [...line.quotes.filter((q) => !news.some((p) => p.id === q.id)), ...news].slice(-MAX_QUOTES);
      const problem = rest ? unsupported(rest, quotes, names) : 'no text';
      if (problem) why(problem);
      else if (fold(bare(text)) === fold(bare(line.text))) why('the same as before');
      else if (removedBefore(removed, text, news, false)) why('removed before');
      else if (ask) steps.push({ do: 'disagree', lineId: line.id, text, quotes });
      else steps.push({ do: 'revise', lineId: line.id, section: section(step.section, line.section), text, quotes });
    }
  }

  let room = MAX_LINES - (live.length - retired);
  const said = [...live.map((l) => l.text), ...steps.flatMap((s) => (s.do === 'revise' ? [s.text] : []))];
  for (const step of adds) {
    const why = (reason: string) => refused.push(`add: ${reason}`);
    const { rest, text } = worded(step.text);
    const problem = rest ? unsupported(rest, news, names) : 'no text';
    if (problem) why(problem);
    else if (!news.some((p) => related(rest, p.text))) why('not in its passage');
    else if (said.some((other) => alike(other, text) >= SAME)) why('a line says it already');
    else if (removedBefore(removed, text, news, true)) why('removed before');
    else if (room <= 0) why('the page is full');
    else {
      room -= 1;
      said.push(text);
      steps.push({ do: 'add', section: section(step.section, 'now'), text, quotes: news });
    }
  }
  return { steps, refused };
}
