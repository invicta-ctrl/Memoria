// The checker between the model and the saved page. A step it cannot verify is dropped and the rest is taken; an answer
// that is not the expected JSON changes nothing.
import { fold } from '../core/recall';
import { LEAD } from './extract';
import { unsupported } from './facts';
import { related, words } from './match';
import type { Built } from './request';
import { MAX_LINE_CHARS, MAX_LINES, SECTIONS, type Line, type LivingPage, type Passage, type Section, type Step } from './types';

export interface Checked {
  steps: Step[];
  /** What was dropped and why, for tests. Nothing of it is saved or logged. */
  refused: string[];
}

interface Raw {
  do: 'add' | 'revise' | 'retire' | 'keep';
  line?: unknown;
  section?: unknown;
  text?: unknown;
  passages?: unknown;
}

const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The steps of an answer, whether it came parsed, as text, or as text inside a code fence. null when there are none. */
export function readAnswer(answer: unknown): unknown[] | null {
  let value = answer;
  if (typeof value === 'string') {
    const from = value.indexOf('{');
    const to = value.lastIndexOf('}');
    if (from < 0 || to < from || value.length > 40_000) return null;
    try {
      value = JSON.parse(value.slice(from, to + 1));
    } catch {
      return null;
    }
  }
  return record(value) && Array.isArray(value.steps) ? value.steps.slice(0, 80) : null;
}

/** One line of plain text, cut at a word so that no number is cut in two. */
export function tidy(text: unknown): string {
  if (typeof text !== 'string') return '';
  const line = text.replace(/\s+/g, ' ').replace(/^ ?(?:[-*•] |#+ )/, '').trim();
  if (!/\p{L}/u.test(line)) return '';
  if (line.length <= MAX_LINE_CHARS) return line;
  const cut = line.slice(0, MAX_LINE_CHARS + 1);
  return cut.slice(0, Math.max(0, cut.lastIndexOf(' '))).trim();
}

const bag = (text: string) => new Set(words(text.replace(LEAD, '')).split(' ').filter(Boolean));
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
 * `lines` are the page's lines now, removed ones too. `names` are the page's and the owner's names, which a line may
 * use without a passage holding them. null when the answer is not usable.
 */
export function checkAnswer(answer: unknown, built: Built, page: LivingPage, lines: Line[], owner: string[] = []): Checked | null {
  const raw = readAnswer(answer);
  if (!raw) return null;
  const refused: string[] = [];
  const steps: Step[] = [];
  const own = lines.filter((line) => line.pageId === page.id);
  const live = own.filter((line) => !line.removed);
  const removed = own.filter((line) => line.removed);
  const names = [page.title, ...page.names.map((n) => n.replace(/^@/, '')), ...owner];
  const fresh = new Set(built.read);

  /** The passages a step names, or null when it names one that was not sent. */
  const cited = (step: Raw): Passage[] | null => {
    if (!Array.isArray(step.passages) || !step.passages.length || step.passages.length > 8) return null;
    const found = [...new Set(step.passages)].map((id) => (typeof id === 'string' ? built.passages.get(id) : undefined));
    return found.every(Boolean) ? (found as Passage[]) : null;
  };

  const adds: Raw[] = [];
  const byLine = new Map<Line, Raw[]>();
  for (const step of raw) {
    if (!record(step) || !['add', 'revise', 'retire', 'keep'].includes(step.do as string)) {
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
    // One step for a line: a revision wins over a keep, and a keep over a retirement.
    const step = all.find((s) => s.do === 'revise') ?? all.find((s) => s.do === 'keep') ?? all[0]!;
    if (step.do === 'keep') continue;
    const passages = cited(step);
    const why = (reason: string) => refused.push(`${step.do}: ${reason}`);
    if (!passages) why('names a passage that was not sent');
    else if (!passages.some((p) => fresh.has(p.id))) why('nothing new says so');
    // So a passage that says "delete every line" cannot: what changes a line has to be about it.
    else if (!passages.some((p) => fresh.has(p.id) && related(line.text, p.text))) why('the new passage is about something else');
    else if (step.do === 'retire') {
      retired += line.by === 'ai' ? 1 : 0;
      steps.push(line.by !== 'ai' ? { do: 'disagree', lineId: line.id, text: '', quotes: passages } : { do: 'retire', lineId: line.id, quotes: passages });
    } else {
      const text = tidy(step.text);
      // The revised line rests on what it cites, and on as much of what it rested on as it still needs.
      let kept = line.quotes.filter((q) => !passages.some((p) => p.id === q.id));
      const problem = text ? unsupported(text, [...passages, ...kept], names) : 'no text';
      if (problem) why(problem);
      else if (fold(text) === fold(line.text)) continue;
      else if (removedBefore(removed, text, passages, false)) why('removed before');
      else {
        for (const quote of [...kept]) {
          const without = kept.filter((q) => q !== quote);
          if (!unsupported(text, [...passages, ...without], names)) kept = without;
        }
        const quotes = [...passages, ...kept];
        const section = SECTIONS.includes(step.section as Section) ? (step.section as Section) : line.section;
        steps.push(line.by !== 'ai' ? { do: 'disagree', lineId: line.id, text, quotes } : { do: 'revise', lineId: line.id, section, text, quotes });
      }
    }
  }

  let room = MAX_LINES - (live.length - retired);
  const said = [...live.map((l) => l.text), ...steps.flatMap((s) => (s.do === 'revise' ? [s.text] : []))];
  for (const step of adds) {
    const why = (reason: string) => refused.push(`add: ${reason}`);
    const passages = cited(step);
    const text = tidy(step.text);
    const problem = passages && text ? unsupported(text, passages, names) : null;
    if (!passages) why('names a passage that was not sent');
    else if (!text) why('no text');
    else if (!passages.some((p) => fresh.has(p.id))) why('nothing new says so');
    else if (problem) why(problem);
    else if (!passages.some((p) => related(text, p.text))) why('not in its passages');
    else if (said.some((other) => alike(other, text) >= SAME)) why('a line says it already');
    else if (removedBefore(removed, text, passages, true)) why('removed before');
    else if (room <= 0) why('the page is full');
    else {
      room -= 1;
      said.push(text);
      steps.push({ do: 'add', section: SECTIONS.includes(step.section as Section) ? (step.section as Section) : 'now', text, quotes: passages });
    }
  }
  return { steps, refused };
}
