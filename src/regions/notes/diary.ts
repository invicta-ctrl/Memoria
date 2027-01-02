// The diary's rules, without a screen: which notes are in it, and how a day's words are set on its pages.
import { dayKey } from '../../core/dates';
import { lead, thoughts } from '../../core/notes';
import { parseInput } from '../../core/parse-input';
import type { DayKey, Note } from '../../core/types';

/** What the person wrote or said in Memoria. Conversations, and what came from the PC, are in All notes only. */
export const inDiary = (note: Note): boolean =>
  !note.id.startsWith('cortex-') && note.blocks[0]?.by === 'me' && note.blocks.every((b) => b.kind !== 'original' || b.by === 'me');

/** One thing on a page: a small line saying when, then its words. */
export interface Entry {
  noteId: string;
  label: string;
  text: string;
  /** Said by a machine or still to come, so it is not shown as the person's own words. */
  aside?: true;
}

const TIME = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const SHORT = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

/** A note's entries: its words, then each thought added later. */
export function entriesOf(note: Note): Entry[] {
  const first = lead(note);
  const voice = note.source === 'voice';
  const time = TIME.format(new Date(note.createdAt));
  return [
    { noteId: note.id, label: `${time}${voice ? ' · Voice' : ''}${note.private ? ' · Private' : ''}`, text: first?.text || 'Waiting for words', ...(!first?.text && { aside: true as const }) },
    ...thoughts(note).map((b): Entry => {
      const at = new Date(b.at);
      return { noteId: note.id, label: `Added${dayKey(at) === note.date ? '' : ` ${SHORT.format(at)}`}, ${TIME.format(at)}`, text: b.text };
    }),
  ];
}

export interface Part { text: string; mark?: true }
/** One line of a page. A gap is a line left empty. */
export type Row = { kind: 'label'; noteId: string; text: string } | { kind: 'text'; noteId: string; parts: Part[]; aside?: true } | { kind: 'gap' };

/** The width of some words in the page's font. */
export type Measure = (text: string) => number;

const GAP: Row = { kind: 'gap' };
const letters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Where each line of a paragraph starts and ends. Words are kept whole unless one is wider than the page. */
export function breakLines(text: string, width: number, measure: Measure): [number, number][] {
  const lines: [number, number][] = [];
  let start = 0;
  let end = 0;
  let used = 0;
  for (const match of text.matchAll(/(\s*)(\S+)/g)) {
    const space = match[1]!;
    const word = match[2]!;
    const from = match.index + space.length;
    const wide = measure(word);
    const gap = measure(space);
    if (used && used + gap + wide > width) {
      lines.push([start, end]);
      used = 0;
    }
    if (!used) start = lines.length ? from : match.index;
    const before = used || !lines.length ? used + gap : 0;
    if (before + wide <= width) {
      used = before + wide;
      end = from + word.length;
      continue;
    }
    // Wider than a whole line: cut between letters.
    used = before;
    end = from;
    for (const { segment, index } of letters.segment(word)) {
      const one = measure(segment);
      if (used + one > width && end > start) {
        lines.push([start, end]);
        start = from + index;
        used = 0;
      }
      used += one;
      end = from + index + segment.length;
    }
  }
  if (end > start) lines.push([start, end]);
  return lines;
}

/** The lines of one entry. */
function rowsOf(entry: Entry, width: number, measure: Measure): Row[] {
  const marks = entry.aside ? [] : parseInput(entry.text).tokens.filter((t) => t.type !== 'text').map((t) => [t.start, t.start + t.raw.length] as const);
  const rows: Row[] = [{ kind: 'label', noteId: entry.noteId, text: entry.label }];
  let at = 0;
  let next = 0;
  for (const paragraph of entry.text.split('\n')) {
    const lines = breakLines(paragraph, width, measure);
    if (!lines.length) rows.push(GAP);
    for (const [from, to] of lines) {
      const parts: Part[] = [];
      let p = at + from;
      const stop = at + to;
      while (marks[next] && marks[next]![1] <= p) next += 1;
      for (let m = next; marks[m] && marks[m]![0] < stop; m += 1) {
        const a = Math.max(p, marks[m]![0]);
        const b = Math.min(stop, marks[m]![1]);
        if (a > p) parts.push({ text: entry.text.slice(p, a) });
        parts.push({ text: entry.text.slice(a, b), mark: true });
        p = b;
      }
      if (p < stop) parts.push({ text: entry.text.slice(p, stop) });
      rows.push({ kind: 'text', noteId: entry.noteId, parts, ...(entry.aside && { aside: true as const }) });
    }
    at += paragraph.length + 1;
  }
  while (rows.at(-1) === GAP) rows.pop();
  return rows;
}

/**
 * A day's notes on pages of two halves, `lines` to a half. A half never starts with an empty line, and a small line
 * that says when is never left alone at the end of one.
 */
export function setDay(notes: Note[], width: number, lines: number, measure: Measure): Row[][] {
  const halves: Row[][] = [[]];
  const put = (row: Row, needs = 1) => {
    if (halves.at(-1)!.length + needs > lines) halves.push([]);
    const half = halves.at(-1)!;
    if (row !== GAP || half.length) half.push(row);
  };
  for (const note of notes) {
    for (const entry of entriesOf(note)) {
      if (halves.length > 1 || halves[0]!.length) put(GAP);
      for (const row of rowsOf(entry, width, measure)) put(row, row.kind === 'label' ? 2 : 1);
    }
  }
  return halves;
}

/** What lies open: one page with its fold, and where it is among the day's pages. */
export interface Spread {
  key: string;
  day: DayKey;
  page: number;
  pages: number;
  top: Row[];
  bottom: Row[];
  /** Today, with nothing on it yet. */
  blank?: true;
}

export interface Setting { width: number; lines: number; measure: Measure }

/** The diary as it is set now. A day is set when it is first turned to, so thousands of them open at once. */
export class Diary {
  readonly days: DayKey[];
  private readonly notes = new Map<DayKey, Note[]>();
  private readonly set = new Map<DayKey, Row[][]>();

  constructor(notes: Note[], private readonly today: DayKey, private readonly setting: Setting) {
    for (const note of notes) {
      if (!inDiary(note)) continue;
      const list = this.notes.get(note.date);
      if (list) list.push(note);
      else this.notes.set(note.date, [note]);
    }
    for (const list of this.notes.values()) list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    this.days = [...this.notes.keys()].sort();
  }

  has(day: DayKey): boolean {
    return this.notes.has(day);
  }

  /** The last day written on, or today where nothing is written yet. */
  get newest(): DayKey {
    return this.days.at(-1) ?? this.today;
  }

  private halves(day: DayKey): Row[][] {
    let halves = this.set.get(day);
    if (!halves) this.set.set(day, (halves = setDay(this.notes.get(day) ?? [], this.setting.width, this.setting.lines, this.setting.measure)));
    return halves;
  }

  /** A day's page. Past its last it is the last, so a page that went stays open at what is left. */
  at(day: DayKey, page = 0): Spread {
    if (!this.has(day)) return { key: `${this.today}/0`, day: this.today, page: 0, pages: 1, top: [], bottom: [], blank: true };
    const halves = this.halves(day);
    const pages = Math.ceil(halves.length / 2);
    const p = Math.min(Math.max(0, page), pages - 1);
    return { key: `${day}/${p}`, day, page: p, pages, top: halves[p * 2]!, bottom: halves[p * 2 + 1] ?? [] };
  }

  /** The first page a note is on. */
  pageOf(day: DayKey, noteId: string): number {
    return Math.max(0, Math.floor(this.halves(day).findIndex((half) => half.some((row) => row.kind !== 'gap' && row.noteId === noteId)) / 2));
  }

  earlier(from: Spread): Spread | null {
    if (from.page > 0) return this.at(from.day, from.page - 1);
    const day = this.days[this.days.findIndex((d) => d >= from.day) - 1] ?? (this.newest < from.day ? this.newest : undefined);
    return day ? this.at(day, Infinity) : null;
  }

  later(from: Spread): Spread | null {
    if (from.page < from.pages - 1) return this.at(from.day, from.page + 1);
    const day = this.days.find((d) => d > from.day);
    if (day) return this.at(day);
    // After the last day written on comes today, empty.
    return from.blank || this.has(this.today) || from.day > this.today ? null : this.at(this.today);
  }
}
