// Where passages come from. Notes are the first source; files and folders join as their own SourceStore.
import { dayKey } from '../core/dates';
import type { Author, Note } from '../core/types';
import type { Passage } from './types';

/** A thing that can be read: a note, or a file. */
export interface SourceItem {
  /** Starts with the store's prefix: "note:<id>". */
  id: string;
  /** Its own marks, lower-cased tags and handles and links as typed. */
  tags: string[];
  links: string[];
  handles: string[];
}

export interface SourceStore {
  prefix: string;
  /** Every source this device may read and send now. A private or switched-off one is not listed. */
  list(): SourceItem[] | Promise<SourceItem[]>;
  /** Its passages, or none when it is not listed. */
  read(id: string): Passage[] | Promise<Passage[]>;
  /** Calls when something in it changed. Returns the unsubscribe function. */
  watch(listener: () => void): () => void;
  /** False when this device cannot speak for a source, as with a folder that is not connected: nothing is retired then. */
  knows(sourceId: string): boolean;
}

/** Longer text than this is cut at paragraphs. */
export const PASSAGE_CHARS = 600;

/** cyrb53: small, fast and enough to tell two paragraphs of one source apart. */
export function hash(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** A paragraph that is still too long is cut at a line, a sentence or a word, in that order. */
function shorten(text: string): string[] {
  if (text.length <= PASSAGE_CHARS) return [text];
  const window = text.slice(0, PASSAGE_CHARS);
  const at = [window.lastIndexOf('\n'), ...['. ', '? ', '! '].map((mark) => window.lastIndexOf(mark) + 1), window.lastIndexOf(' ')].find((i) => i > PASSAGE_CHARS / 3) ?? PASSAGE_CHARS;
  return [text.slice(0, at).trim(), ...shorten(text.slice(at).trim())];
}

/** Short text stays whole. Long text is cut at paragraphs, and a heading stays with what it heads. */
export function cut(text: string): string[] {
  const whole = text.replace(/\r\n?/g, '\n').trim();
  if (!whole) return [];
  if (whole.length <= PASSAGE_CHARS) return [whole];
  const paragraphs: string[] = [];
  let head = '';
  for (const paragraph of whole.split(/\n[ \t]*\n/).map((p) => p.trim()).filter(Boolean)) {
    if (paragraph.length < 80 && !paragraph.includes('\n') && /^#|:$/.test(paragraph)) head += `${paragraph}\n`;
    else {
      paragraphs.push(head + paragraph);
      head = '';
    }
  }
  if (head) paragraphs.push(head.trim());
  return paragraphs.flatMap(shorten);
}

/** The passages of one source's texts, with ids that stay while the text does. */
export function passagesOf(source: string, texts: { text: string; date: string; by: Author }[]): Passage[] {
  const seen = new Map<string, number>();
  return texts.flatMap(({ text, date, by }) =>
    cut(text).map((piece) => {
      // Spaces and line breaks do not make a piece new.
      const key = hash(piece.replace(/\s+/g, ' '));
      const times = seen.get(key) ?? 0;
      seen.set(key, times + 1);
      return { id: `${source}:${key}${times ? `~${times}` : ''}`, source, text: piece, date, by };
    }),
  );
}

/** What a passage says, apart from where: the same for an exact copy in another note. */
export const textKey = (passageId: string): string => passageId.slice(passageId.lastIndexOf(':') + 1).replace(/~\d+$/, '');

/**
 * Captured words and added thoughts. A machine's version is read only for a voice note, where it is the words of the
 * recording; a cleanup of typed words would say everything twice. What was said into a recording is the person's, in a
 * machine's wording, and their own writing of it takes its place.
 */
export const notePassages = (note: Note): Passage[] => {
  // A note saved as a recording starts with an empty block of the person's; each later one is the words written again.
  const recorded = note.source === 'voice' && !note.blocks[0]?.text;
  const written = recorded ? note.blocks.filter((b) => b.kind === 'original' && b.text).at(-1) : undefined;
  return passagesOf(
    `note:${note.id}`,
    note.blocks
      .filter((b) => (b.kind === 'derived' ? note.source === 'voice' && !written : !recorded || b.kind !== 'original' || b === written))
      .map((b) => ({ text: b.text, date: dayKey(new Date(b.at)), by: b.from?.name === 'your voice' ? ('me' as const) : b.by })),
  );
};

const noteItem = ({ id, tags, links, handles }: Note): SourceItem => ({ id: `note:${id}`, tags, links, handles });

/** Every note that may be read, at once: for a screen, which cannot wait. */
export const readNotes = (notes: Note[]): Readable[] => oldestFirst(notes.filter((n) => !n.private).map((note) => ({ item: noteItem(note), passages: notePassages(note) })));

/** Notes as a source. A private note is not there at all. */
export function noteStore(notes: () => Note[], watch: SourceStore['watch']): SourceStore {
  const open = () => notes().filter((note) => !note.private);
  return {
    prefix: 'note:',
    list: () => open().map(noteItem),
    read: (id) => {
      const note = open().find((n) => `note:${n.id}` === id);
      return note ? notePassages(note) : [];
    },
    watch,
    // Every device has all the notes, so a note that is not there is gone.
    knows: (sourceId) => sourceId.startsWith('note:'),
  };
}

/** The stores beside the notes. Connected folders and imported files are returned from here. */
export async function otherStores(): Promise<SourceStore[]> {
  return [];
}

export interface Readable {
  item: SourceItem;
  passages: Passage[];
}

/** By the day of each source's first passage; the list is turned over first, since the newest note is kept first. */
const oldestFirst = (sources: Readable[]): Readable[] => sources.reverse().sort((a, b) => (a.passages[0]?.date ?? '').localeCompare(b.passages[0]?.date ?? ''));

/** Everything the stores may read, oldest first. */
export async function readAll(stores: SourceStore[]): Promise<Readable[]> {
  const all: Readable[] = [];
  for (const store of stores) for (const item of await store.list()) all.push({ item, passages: await store.read(item.id) });
  return oldestFirst(all);
}
