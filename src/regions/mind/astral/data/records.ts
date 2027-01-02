// Cortex's records made into ours (contract 1.3.0). Everything it returns is untrusted: ids are checked and titles
// are cleaned to one line of plain text. Nothing here is ever treated as markup or a link.
import { appName, isCode, stampTitle, titleCase } from './names';
import type { NoteRecord } from './types';

const TITLE = 200;
const ID = /^eng_[0-9A-Z]{26}$/;
// control characters, and those that reorder or hide text (the joiners emoji need are kept)
const UNSEEN = /[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028\u2029\u202a-\u202e\u2060-\u2069\ufeff]/g;

/**
 * The one clean-up for every word that comes from outside: one line, nothing unseen or reordering, no longer than
 * `most`. Anything that is not text is no words at all.
 */
export function clean(raw: unknown, most: number): string {
  if (typeof raw !== 'string') return '';
  // nearly every word is plain and short already, and is then left as it is
  if (raw.length <= most && PLAIN.test(raw)) return raw;
  const line = raw.slice(0, most * 8).replace(UNSEEN, ' ').replace(/\s+/g, ' ').trim();
  // counted in characters, not code units: a cut must not fall inside one
  return line.length > most ? `${Array.from(line.slice(0, most * 2)).slice(0, most).join('')}…` : line;
}

/** Printable ASCII with single spaces inside and none at either end: nothing for the clean-up to do. */
const PLAIN = /^(?:[!-~]+(?: [!-~]+)*)?$/;

export const plainTitle = (raw: unknown): string => clean(raw, TITLE) || 'Untitled';

/** A record as the PC sends it. */
export interface CortexNode { engram_id: string; title?: string; group_id?: string; author_role?: string; created_at?: string; private?: boolean; display_title?: string; space_name?: string; subproject?: string | null; source_app?: string | null }

/** The longest the name of a space, a project or an app may be. */
const PLACE = 64;

// a vault has a handful of spaces, folders and apps and very many records: each name is worked out once
const known = new Map<unknown, { word: string; cased: string }>();
function place(raw: unknown): { word: string; cased: string } {
  let found = known.get(raw);
  if (!found) {
    const word = clean(raw, PLACE);
    found = { word, cased: titleCase(word) };
    // only text is remembered, and not without end
    if (typeof raw === 'string' && raw.length <= PLACE && known.size < 2000) known.set(raw, found);
  }
  return found;
}

export function toNote(node: CortexNode): NoteRecord[] {
  if (!node || typeof node.engram_id !== 'string' || !ID.test(node.engram_id)) return [];
  // every word of the record is cleaned here, and nothing below reads the record's own again
  const stored = clean(node.title, TITLE);
  const given = clean(node.display_title, TITLE);
  const space = place(node.space_name);
  const project = place(node.subproject);
  const folder = place(node.group_id);
  const from = place(node.source_app);
  const parsed = typeof node.created_at === 'string' ? Date.parse(node.created_at) : NaN;
  const date = Number.isFinite(parsed) ? parsed : 0;
  const app = appName(from.word, stored);
  const talk = isCode(stored);
  // the readable title; else the stored one, unless it is a code, and then only the app and the day
  const shown = given && !isCode(given) ? given : '';
  const coded = !shown && talk;
  const title = shown || (talk ? stampTitle(app, date) : stored || 'Untitled');
  // a space groups; a folder is only a project inside it. A name that is only a code is no name
  const group = space.cased ? space.word : '';
  const sub = (project.cased ? project.word : '') || folder.cased;
  return [{
    id: node.engram_id,
    title,
    ...(group ? { group_id: group } : {}),
    ...(sub && sub !== 'Unsorted' && sub !== group ? { sub } : {}),
    author: node.author_role === 'self' ? 'me' : node.author_role === 'ai' ? 'ai' : 'other',
    date,
    ...(node.private === true ? { private: true } : {}),
    ...(app ? { app } : {}),
    ...(talk ? { talk: true } : {}),
    // nothing but the app and the day: not a title to draw subjects from
    ...(coded ? { coded: true } : {}),
  }];
}
