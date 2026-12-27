// What a device and the Worker say to each other about one new passage, and its limits. Both sides use this file, so
// it stays small: no screens, no rules of the page.
import { isDayKey } from '../core/dates';
import type { Author, DayKey } from '../core/types';
import { PASSAGE_CHARS } from './sources';
import { MAX_LINE_CHARS, MAX_LINES, SECTIONS, type Section } from './types';

export interface SentLine {
  id: string;
  section: Section;
  text: string;
  /** Ids in `old` of what it rests on, for checking a change to it. */
  passages: string[];
}

export interface SentText {
  date: DayKey;
  by: Author;
  text: string;
}

export interface ReviseRequest {
  title: string;
  lines: SentLine[];
  /** Earlier passages under the lines. */
  old: (SentText & { id: string })[];
  /** The one passage that is new, or a few short ones of the same note. */
  new: SentText;
  /** Earl read a note that was left out and said to use it, so it is not asked about again. */
  trusted?: true;
}

export interface SentStep {
  do: 'add' | 'revise' | 'retire';
  line?: string;
  section?: Section;
  text?: string;
}

export type ReviseAnswer =
  /** Checked by the server's models. `careful`: the note reads partly like an instruction, so a change to a line waits for Earl. */
  | { state: 'done'; steps: SentStep[]; careful: boolean }
  /** The note tells an AI what to do, so it was not given to the writing model. */
  | { state: 'aside' }
  /** Nothing was done: the day's limit, no room just now, no AI here, or no usable answer. */
  | { state: 'full' | 'busy' | 'off' | 'failed' };

export const MAX_OLD = 12;
export const MAX_OLD_CHARS = 6000;
/** A passage, or short ones of one note put together. */
export const MAX_NEW_CHARS = PASSAGE_CHARS + 40;
/** The largest body the Worker reads. */
export const MAX_REQUEST_BYTES = 48 * 1024;
const AUTHORS: Author[] = ['me', 'ai', 'other'];

const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

const readText = (v: unknown, max: number): SentText | null =>
  record(v) && str(v.date, 10) && isDayKey(v.date) && AUTHORS.includes(v.by as Author) && str(v.text, max) ? { date: v.date, by: v.by as Author, text: v.text } : null;

/** The request as the Worker reads it: only the known fields, within their limits. null for anything else. */
export function readReviseRequest(value: unknown): ReviseRequest | null {
  if (!record(value)) return null;
  const { title, lines, old } = value;
  const fresh = readText(value.new, MAX_NEW_CHARS);
  if (!str(title, 200) || !fresh || !Array.isArray(lines) || lines.length > MAX_LINES || !Array.isArray(old) || old.length > MAX_OLD) return null;
  const earlier: ReviseRequest['old'] = [];
  for (const passage of old as unknown[]) {
    const text = readText(passage, PASSAGE_CHARS);
    if (!text || !record(passage) || !str(passage.id, 4) || !/^p\d+$/.test(passage.id)) return null;
    earlier.push({ id: passage.id, ...text });
  }
  const own: SentLine[] = [];
  for (const line of lines as unknown[]) {
    if (!record(line) || !str(line.id, 4) || !/^L\d+$/.test(line.id) || !SECTIONS.includes(line.section as Section) || !str(line.text, MAX_LINE_CHARS)) return null;
    const passages = line.passages;
    if (!Array.isArray(passages) || passages.length > MAX_OLD || !passages.every((p) => earlier.some((o) => o.id === p))) return null;
    own.push({ id: line.id, section: line.section as Section, text: line.text, passages: passages as string[] });
  }
  return { title, lines: own, old: earlier, new: fresh, ...(value.trusted === true ? { trusted: true as const } : {}) };
}
