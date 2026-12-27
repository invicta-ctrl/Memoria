// Notes as Markdown files that any notes app can open, so nothing here is locked in.
import { authorLabel, noteTitle } from './notes';
import type { Note, TextBlock } from './types';
import type { TextFile } from './zip';

/** JSON strings and lists are valid YAML, and quote whatever YAML would trip over. */
const field = (name: string, value: unknown) => `${name}: ${JSON.stringify(value)}`;

/** Characters that Windows, a phone or a link would refuse in a file name. */
const safeName = (title: string) =>
  title.normalize('NFC').replace(/[\\/:*?"<>|#^[\]\p{Cc}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).replace(/[. ]+$/, '');

const KINDS: Record<TextBlock['kind'], string> = { original: '', thought: 'added later', derived: '' };

/** Every text under whose words it is and when, so the copy keeps that apart too. */
function body(note: Note): string {
  const said = note.blocks.filter((b) => b.text);
  const [first, ...rest] = said;
  if (first && !rest.length && first.by === 'me') return first.text;
  return said
    .map((b) => `## ${[authorLabel(b), KINDS[b.kind], b.at].filter(Boolean).join(', ')}\n\n${b.from?.link ? `Source: ${b.from.link}\n\n` : ''}${b.text}`)
    .join('\n\n');
}

export function noteFile(note: Note): string {
  return [
    '---',
    field('id', note.id),
    field('type', 'note'),
    field('title', noteTitle(note)),
    field('created', note.createdAt),
    field('date', note.date),
    field('source', note.source),
    field('authors', [...new Set(note.blocks.filter((b) => b.text).map((b) => b.by))]),
    field('tags', note.tags),
    field('links', note.links.map((l) => `[[${l}]]`)),
    field('handles', note.handles),
    '---',
    '',
    body(note),
    '',
  ].join('\n');
}

export function noteFiles(notes: Note[]): TextFile[] {
  const used = new Set<string>();
  return notes.map((note) => {
    const base = `${note.date} ${safeName(noteTitle(note)) || 'Note'}`;
    let name = base;
    // Some file systems do not tell capitals apart.
    for (let n = 2; used.has(name.toLowerCase()); n += 1) name = `${base} (${n})`;
    used.add(name.toLowerCase());
    return { path: `Memoria notes/${name}.md`, text: noteFile(note) };
  });
}
