// Reading a note's texts, each with whose words they are.
import type { Note, TextBlock } from './types';

export const originals = (note: Note): TextBlock[] => note.blocks.filter((b) => b.kind === 'original');
export const thoughts = (note: Note): TextBlock[] => note.blocks.filter((b) => b.kind === 'thought');
export const derivedVersion = (note: Note): TextBlock | undefined => note.blocks.find((b) => b.kind === 'derived');

/**
 * The text that stands for the note in a list: the person's own words, or the first there are. A recording starts
 * with no words, so then the newest the person wrote counts, and until then the machine's.
 */
export const lead = (note: Note): TextBlock => {
  const said = note.blocks.filter((b) => b.text);
  const mine = said.filter((b) => b.by === 'me' && b.kind === 'original');
  return ((note.blocks[0]?.text ? mine[0] : mine.at(-1)) ?? said[0] ?? note.blocks[0])!;
};

export const noteTitle = (note: Note): string => lead(note).text.split('\n')[0] || 'Voice note';

/** Whose words, in words, so that color is never the only sign. */
export function authorLabel({ by, kind, from }: Pick<TextBlock, 'by' | 'kind' | 'from'>): string {
  if (by === 'me') return 'You';
  const who = by === 'ai' ? 'AI' : 'Someone else';
  return kind === 'derived' ? `Made by AI from ${from?.name ?? 'your words'}` : from?.name ? `${who}, ${from.name}` : who;
}
