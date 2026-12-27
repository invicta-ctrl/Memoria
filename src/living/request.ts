// What is sent to have a page rewritten for one new passage: the page's name, its lines, what they rest on and the new
// passage. Never the whole record, and never a private note.
import { related } from './match';
import { hash, PASSAGE_CHARS, textKey } from './sources';
import { authorOf, MAX_LINES, type Line, type LivingPage, type Passage } from './types';
import { MAX_OLD, MAX_OLD_CHARS, type ReviseRequest, type SentLine } from './wire';

/** A request, and what its short ids stand for. */
export interface Built {
  request: ReviseRequest;
  lines: Map<string, string>;
  /** The new passages in it, all of one note and one writer. */
  news: Passage[];
}

/** The lines a page may send: the live ones that never rested on a private note. */
export const sendable = (lines: Line[], isPrivate: (source: string) => boolean): Line[] =>
  lines.filter((line) => !line.removed && !line.held && !line.quotes.some((q) => isPrivate(q.source)));

/** Whether Earl said to use this passage, in exactly these words. A changed one is checked again. */
const isTrusted = (page: LivingPage, passage: Passage) => Boolean(page.trusted?.includes(hash(passage.text)));

/**
 * The oldest new passage, with the ones after it from the same note and writer while together they stay short. One
 * Earl approved is never joined with one he did not, which would carry it past the check.
 */
function next(fresh: Passage[], page: LivingPage): Passage[] {
  const [first, ...rest] = fresh;
  if (!first) return [];
  const together = [first];
  let size = first.text.length;
  for (const passage of rest) {
    if (passage.source !== first.source || passage.by !== first.by || isTrusted(page, passage) !== isTrusted(page, first) || size + passage.text.length > PASSAGE_CHARS) break;
    together.push(passage);
    size += passage.text.length;
  }
  return together;
}

/** null when there is nothing new to send. `fresh` is what the page has not read yet, oldest first. */
export function buildRequest(page: LivingPage, lines: Line[], fresh: Passage[], isPrivate: (source: string) => boolean): Built | null {
  const news = next(fresh.filter((p) => !isPrivate(p.source)), page);
  if (!news.length) return null;
  const text = news.map((p) => p.text).join('\n\n');
  // Only lines of the same kind of author as the note, so that no change can cross over and lose who said it. A copied
  // line goes only once a passage holding its words was checked, or with that passage now.
  const checked = new Set(page.read);
  const out = new Set(page.aside?.map((a) => textKey(a.id)));
  const seen = (q: Passage) => news.some((p) => p.id === q.id) || (checked.has(q.id) && !out.has(textKey(q.id)));
  const mine = sendable(lines.filter((line) => line.pageId === page.id), isPrivate)
    .filter((line) => authorOf(line) === news[0]!.by && (line.by !== 'rule' || line.quotes.some((q) => q.text.includes(line.text) && seen(q))))
    .slice(0, MAX_LINES);

  // What the lines rest on, the lines the new passage is about first, as far as there is room.
  const about = [...mine].sort((a, b) => Number(related(b.text, text)) - Number(related(a.text, text)));
  const ids = new Map<string, string>();
  const old: ReviseRequest['old'] = [];
  const under = new Map<string, string[]>();
  let size = 0;
  for (const line of about) {
    const quoted: string[] = [];
    for (const quote of line.quotes) {
      let id = ids.get(quote.id);
      if (!id) {
        if (news.some((p) => p.id === quote.id) || old.length === MAX_OLD || size + quote.text.length > MAX_OLD_CHARS) continue;
        id = `p${old.length + 1}`;
        ids.set(quote.id, id);
        old.push({ id, date: quote.date, by: quote.by, text: quote.text });
        size += quote.text.length;
      }
      quoted.push(id);
    }
    under.set(line.id, quoted);
  }

  const lineIds = new Map<string, string>();
  const sent = mine.map((line, i): SentLine => {
    const id = `L${i + 1}`;
    lineIds.set(id, line.id);
    return { id, section: line.section, text: line.text, passages: under.get(line.id) ?? [] };
  });
  const trusted = news.every((p) => isTrusted(page, p));
  return {
    request: { title: page.title, lines: sent, old, new: { date: news.at(-1)!.date, by: news[0]!.by, text }, ...(trusted ? { trusted: true as const } : {}) },
    lines: lineIds,
    news,
  };
}
