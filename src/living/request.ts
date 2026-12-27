// What is sent to have a page rewritten: its name, its lines with the passages under the ones that may change, and the
// new passages. Never the whole record, and never a private note. The Worker reads the same shape, so it is checked here.
import { isDayKey } from '../core/dates';
import type { Author, DayKey } from '../core/types';
import { contentWords } from './match';
import { PASSAGE_CHARS } from './sources';
import { MAX_LINE_CHARS, MAX_LINES, SECTIONS, type Line, type LivingPage, type PageKind, type Passage, type Section } from './types';

export interface SentLine {
  id: string;
  section: Section;
  text: string;
  /** `me`: the owner's own words, which no step may change. */
  by: 'ai' | 'me';
  passages: string[];
}

export interface SentPassage {
  id: string;
  date: DayKey;
  by: Author;
  text: string;
  new?: true;
}

export interface ReviseRequest {
  title: string;
  kind: PageKind;
  today: DayKey;
  lines: SentLine[];
  passages: SentPassage[];
}

/** A request, and what its short ids stand for. */
export interface Built {
  request: ReviseRequest;
  lines: Map<string, string>;
  passages: Map<string, Passage>;
  /** Ids of the new passages in it, which are read once it is answered. */
  read: string[];
}

export const MAX_NEW = 12;
export const MAX_OLD = 16;
const MAX_NEW_CHARS = 7000;
const MAX_OLD_CHARS = 7000;
/** The largest body the Worker reads. */
export const MAX_REQUEST_BYTES = 48 * 1024;
const KINDS: PageKind[] = ['topic', 'project', 'person', 'tag', 'question'];
const AUTHORS: Author[] = ['me', 'ai', 'other'];

/** The lines a page may send: the live ones that never rested on a private note. */
export const sendable = (lines: Line[], isPrivate: (source: string) => boolean): Line[] =>
  lines.filter((line) => !line.removed && !line.held && !line.quotes.some((q) => isPrivate(q.source)));

/** null when there is nothing new to send. `fresh` is what the page has not read yet, oldest first. */
export function buildRequest(page: LivingPage, lines: Line[], fresh: Passage[], today: DayKey, isPrivate: (source: string) => boolean): Built | null {
  const sent: Passage[] = [];
  let size = 0;
  for (const passage of fresh) {
    if (isPrivate(passage.source)) continue;
    if (sent.length === MAX_NEW || (sent.length && size + passage.text.length > MAX_NEW_CHARS)) break;
    sent.push(passage);
    size += passage.text.length;
  }
  if (!sent.length) return null;

  const passages = new Map<string, Passage>();
  const ids = new Map<string, string>();
  const list: SentPassage[] = [];
  const add = (passage: Passage, isNew?: true): string => {
    let id = ids.get(passage.id);
    if (!id) {
      id = `p${list.length + 1}`;
      ids.set(passage.id, id);
      passages.set(id, passage);
      list.push({ id, date: passage.date, by: passage.by, text: passage.text, ...(isNew ? { new: true as const } : {}) });
    }
    return id;
  };
  for (const passage of sent) add(passage, true);

  const about = new Set(sent.flatMap((p) => contentWords(p.text)));
  const mine = sendable(lines.filter((line) => line.pageId === page.id), isPrivate).slice(0, MAX_LINES);
  // The lines that the new passages are about come with what they rest on, so they can be revised.
  const touched = mine
    .map((line) => ({ line, shared: contentWords(line.text).filter((w) => about.has(w)).length }))
    .filter(({ shared }) => shared)
    .sort((a, b) => b.shared - a.shared);
  let old = 0;
  let oldSize = 0;
  const under = new Map<string, string[]>();
  for (const { line } of touched) {
    const quoted: string[] = [];
    for (const quote of line.quotes) {
      const known = ids.get(quote.id);
      if (!known) {
        if (old === MAX_OLD || oldSize + quote.text.length > MAX_OLD_CHARS) continue;
        old += 1;
        oldSize += quote.text.length;
      }
      quoted.push(add(quote));
    }
    under.set(line.id, quoted);
  }

  const lineIds = new Map<string, string>();
  const sentLines = mine.map((line, i): SentLine => {
    const id = `L${i + 1}`;
    lineIds.set(id, line.id);
    // A copied line is in Earl's words too.
    return { id, section: line.section, text: line.text, by: line.by === 'ai' ? 'ai' : 'me', passages: under.get(line.id) ?? [] };
  });

  return { request: { title: page.title, kind: page.kind, today, lines: sentLines, passages: list }, lines: lineIds, passages, read: sent.map((p) => p.id) };
}

const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

/** The request as the Worker reads it: only the known fields, within their limits. null for anything else. */
export function readReviseRequest(value: unknown): ReviseRequest | null {
  if (!record(value)) return null;
  const { title, kind, today, lines, passages } = value;
  if (!str(title, 200) || !KINDS.includes(kind as PageKind) || !str(today, 10) || !isDayKey(today)) return null;
  if (!Array.isArray(lines) || lines.length > MAX_LINES || !Array.isArray(passages) || !passages.length || passages.length > MAX_NEW + MAX_OLD) return null;
  const sent: SentPassage[] = [];
  for (const p of passages as unknown[]) {
    if (!record(p) || !str(p.id, 4) || !/^p\d+$/.test(p.id) || !str(p.date, 10) || !isDayKey(p.date) || !AUTHORS.includes(p.by as Author) || !str(p.text, PASSAGE_CHARS)) return null;
    sent.push({ id: p.id, date: p.date, by: p.by as Author, text: p.text, ...(p.new === true ? { new: true as const } : {}) });
  }
  const own: SentLine[] = [];
  for (const l of lines as unknown[]) {
    if (!record(l) || !str(l.id, 4) || !/^L\d+$/.test(l.id) || !SECTIONS.includes(l.section as Section) || !str(l.text, MAX_LINE_CHARS) || (l.by !== 'ai' && l.by !== 'me')) return null;
    if (!Array.isArray(l.passages) || l.passages.length > MAX_NEW + MAX_OLD || !l.passages.every((p) => sent.some((s) => s.id === p))) return null;
    own.push({ id: l.id, section: l.section as Section, text: l.text, by: l.by, passages: l.passages as string[] });
  }
  return { title, kind: kind as PageKind, today, lines: own, passages: sent };
}
