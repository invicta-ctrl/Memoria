// What living notes save and pass around. A living note is a page of its own, never one of the notes.
import type { Author, DayKey, IsoDateTime } from '../core/types';

export type PageKind = 'topic' | 'project' | 'person' | 'tag' | 'question';
export const SECTIONS = ['now', 'decided', 'open'] as const;
export type Section = (typeof SECTIONS)[number];

export interface LivingPage {
  id: string;
  kind: PageKind;
  /** The subject, or for a question the question itself. */
  title: string;
  /** The project or person the page is about. */
  ref?: string;
  /** Other names it is found by. A person's handle is written "@name". */
  names: string[];
  createdAt: IsoDateTime;
  /** When its lines last changed. */
  updatedAt?: IsoDateTime;
  /** Lines changed after this are marked as new. */
  seenAt?: IsoDateTime;
  paused?: boolean;
  /** Ids of the passages it has already read. */
  read: string[];
  /** Passages left out because they tell an AI what to do. Earl sees each with its note and can say "Use it". */
  aside?: Passage[];
  /** Hashes of the exact words of passages Earl said to use. */
  trusted?: string[];
}

/** One piece of a note or a file, as it was written. */
export interface Passage {
  /** The source and a hash of the text, so a changed piece is a new piece. */
  id: string;
  /** "note:<id>" or "file:<folder>/<path>". */
  source: string;
  text: string;
  /** The day it was written. */
  date: DayKey;
  by: Author;
}

export interface Line {
  id: string;
  pageId: string;
  section: Section;
  text: string;
  /**
   * Who worded it: the model, a rule that copied Earl's words out of a note, or Earl correcting it. The model rewrites
   * only its own; `me` is never rewritten by anything.
   */
  by: 'ai' | 'rule' | 'me';
  /** For a line a rule copied: its words as a key, kept after a correction so it is not copied again. */
  key?: string;
  /** A ticked box. */
  done?: boolean;
  changedAt: IsoDateTime;
  /** The passages it rests on. */
  quotes: Passage[];
  /** Earl said "Not this". It is kept so it does not come back from the same passages, and is never shown or sent. */
  removed?: boolean;
  /**
   * A change that waits for Earl's yes: a newer passage disagrees with a line in his words, or the note behind it reads
   * partly like an instruction. An empty text means the line may no longer hold.
   */
  disagrees?: { text: string; quotes: Passage[] };
  /** It once rested on a private note, so it is never sent again. */
  held?: boolean;
}

/**
 * Whose kind of line it is, for its whole life: Earl's, an AI's or someone else's. A line rests only on passages of one
 * of them, unless Earl corrected it, which makes it his.
 */
export const authorOf = (line: Line): Author => (line.by === 'ai' ? (line.quotes[0]?.by ?? 'me') : 'me');

export interface Change {
  id: string;
  pageId: string;
  at: IsoDateTime;
  by: 'ai' | 'me' | 'source';
  /** The new passages that caused it. */
  why: Passage[];
  /** Each line it touched, as it was before and after. null where there was none. */
  lines: { id: string; before: Line | null; after: Line | null }[];
}

export interface LivingState {
  pages: LivingPage[];
  lines: Line[];
  changes: Change[];
}

export const emptyLiving = (): LivingState => ({ pages: [], lines: [], changes: [] });

/** A step the checker let through, in the page's own ids and passages. */
export type Step =
  | { do: 'add'; section: Section; text: string; quotes: Passage[] }
  | { do: 'revise'; lineId: string; section: Section; text: string; quotes: Passage[] }
  | { do: 'retire'; lineId: string; quotes: Passage[] }
  | { do: 'disagree'; lineId: string; text: string; quotes: Passage[] };

export const MAX_LINES = 40;
export const MAX_LINE_CHARS = 240;
export const MAX_CHANGES = 60;
/** Copied lines take at most half a page. */
export const MAX_COPIED = 20;
export const MAX_QUOTES = 8;
