// Finding notes again: a search that puts the person's own words first, and the few notes that belong beside
// something else. No model and no network, so every match can say why it is there.
import { searchMind } from './rules';
import type { AppData, MindNode, Note, TextBlock } from './types';
import { hasWord, stem } from './text';

/** Where the words were found, best first: the person's note, their added thought, then only in others' or an AI's words. */
export type Origin = 'own' | 'thought' | 'other' | 'ai' | 'derived';
export const ORIGINS: Origin[] = ['own', 'thought', 'other', 'ai', 'derived'];
export const originOf = ({ by, kind }: TextBlock): Origin => (by === 'me' ? (kind === 'thought' ? 'thought' : 'own') : kind === 'derived' ? 'derived' : by);

export interface NoteHit {
  note: Note;
  origin: Origin;
}

export interface NoteMatch {
  note: Note;
  /** The shared marks as typed: '#cele', '@eli' or a link's name. Never empty. */
  shares: string[];
}

/** A mark on more notes than this says too little about any one of them. */
export const COMMON_MARK = 10;

/** Without accents or capitals. Plain letters, most of what there is, skip the slow part. */
export const fold = (text: string) => (/^[\x20-\x7e\n]*$/.test(text) ? text : text.normalize('NFD').replace(/\p{M}/gu, '')).toLowerCase();

/** Notes holding every word, in any order and ignoring accents, own words first. Without words the order is kept. */
export function searchNotes(notes: Note[], query: string): NoteHit[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const hits: Record<Origin, NoteHit[]> = { own: [], thought: [], other: [], ai: [], derived: [] };
  /** Found only by the word a Tagalog verb was made from, standing whole: these follow every exact match. */
  const byRoot: NoteHit[] = [];
  for (const note of notes) {
    let text = '';
    for (const origin of ORIGINS) {
      for (const block of note.blocks) if (originOf(block) === origin) text += `
${fold(block.text)}`;
      if (words.every((word) => text.includes(word))) hits[origin].push({ note, origin });
      else if (words.every((word) => text.includes(word) || (stem(word) !== word && hasWord(text, stem(word))))) byRoot.push({ note, origin });
      else continue;
      break;
    }
  }
  return [...ORIGINS.flatMap((origin) => hits[origin]), ...byRoot];
}

/** What a note is filed under by its own words, folded, with the label to show. */
function marks(note: Note): Map<string, string> {
  const all = [...note.tags.map((t) => `#${t}`), ...note.handles.map((h) => `@${h}`), ...note.links];
  return new Map(all.map((label) => [fold(label), label]));
}

/** The best few, by the rarity of what they share, then the newest. */
function best(notes: Note[], limit: number, shared: (note: Note) => string[]): NoteMatch[] {
  const uses = new Map<string, number>();
  for (const note of notes) for (const mark of marks(note).keys()) uses.set(mark, (uses.get(mark) ?? 0) + 1);
  const weight = (shares: string[]) => shares.reduce((sum, label) => sum + 1 / (uses.get(fold(label)) ?? 1), 0);
  return notes
    .map((note) => ({ note, shares: shared(note) }))
    .filter(({ shares }) => shares.some((label) => (uses.get(fold(label)) ?? 0) <= COMMON_MARK))
    .sort((a, b) => weight(b.shares) - weight(a.shares) || b.note.createdAt.localeCompare(a.note.createdAt))
    .slice(0, limit);
}

/** Notes that share a tag, person or link with this one. Often none, and then nothing should be shown. */
export function relatedNotes(notes: Note[], to: Note, limit = 3): NoteMatch[] {
  const mine = marks(to);
  return best(notes, limit, (note) => (note.id === to.id ? [] : [...marks(note)].filter(([mark]) => mine.has(mark)).map(([, label]) => label)));
}

/** Notes whose tag or link is named in a text, such as a task and its project. Whole words only. */
export function notesAbout(notes: Note[], text: string, limit = 2): NoteMatch[] {
  const plain = (value: string) => ` ${fold(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  const place = plain(text);
  return best(notes, limit, (note) => [...note.tags.map((t) => `#${t}`), ...note.links].filter((label) => place.includes(plain(label))));
}

/** What a search of Mind finds: whole notes by any word in them, then the other nodes by title or tag. */
export function searchMemories(data: AppData, query: string): MindNode[] {
  if (!query.trim()) return [];
  const byNote = new Map(data.mind.nodes.filter((n) => n.kind === 'note').map((n) => [n.refId, n]));
  const notes = searchNotes(data.notes, query).flatMap(({ note }) => byNote.get(note.id) ?? []);
  // An added thought is part of its note, so it is not listed a second time.
  const listed = new Set(notes.map((n) => n.id));
  const inside = new Set(data.mind.edges.filter((e) => e.kind === 'adds' && listed.has(e.target)).map((e) => e.source));
  const rest = searchMind(data.mind, query).filter((n) => !listed.has(n.id) && !inside.has(n.id));
  // A topic is also found by its other names, so an old one still works.
  const word = fold(query.trim());
  const known = new Set(data.topics.filter((t) => t.also.some((name) => fold(name).includes(word))).map((t) => `topic:${t.id}`));
  return [...notes, ...rest, ...data.mind.nodes.filter((n) => known.has(n.id) && !rest.includes(n))];
}
