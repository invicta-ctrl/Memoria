// Reading a note's texts, each with whose words they are.
import type { Note, TextBlock } from './types';

export const originals = (note: Note): TextBlock[] => note.blocks.filter((b) => b.kind === 'original');
export const thoughts = (note: Note): TextBlock[] => note.blocks.filter((b) => b.kind === 'thought');
export const derivedVersion = (note: Note): TextBlock | undefined => note.blocks.find((b) => b.kind === 'derived');

/** The text that stands for the note in a list: the person's own words, or the first there are. */
export const lead = (note: Note): TextBlock => {
  const all = originals(note);
  return (all.find((b) => b.by === 'me') ?? all[0] ?? note.blocks[0])!;
};

export const noteTitle = (note: Note): string => lead(note).text.split('\n')[0] ?? '';

/** Whose words, in words, so that color is never the only sign. */
export function authorLabel({ by, kind, from }: Pick<TextBlock, 'by' | 'kind' | 'from'>): string {
  if (by === 'me') return 'You';
  const who = by === 'ai' ? 'AI' : 'Someone else';
  return kind === 'derived' ? 'Made by AI from your words' : from?.name ? `${who}, ${from.name}` : who;
}
