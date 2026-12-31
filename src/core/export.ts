// Notes as Markdown files that any notes app can open, so nothing here is locked in.
import { authorLabel, noteTitle } from './notes';
import { noteKeys, subject } from './topics';
import type { AppData, Note, TextBlock } from './types';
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

/** What a note was joined to outside its own words. */
export interface About {
  topics: string[];
  /** The suggested links that were accepted. */
  linked: string[];
}

export function noteFile(note: Note, { topics, linked }: About = { topics: [], linked: [] }): string {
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
    field('topics', topics),
    field('linked', linked),
    ...(note.private ? ['private: true'] : []),
    '---',
    '',
    body(note),
    '',
  ].join('\n');
}

/** `data` gives each file its topics and accepted links. A linked note is named by its file, so the link works. */
export function noteFiles(notes: Note[], data?: AppData): TextFile[] {
  const used = new Set<string>();
  const names = new Map(notes.map((note) => {
    const base = `${note.date} ${safeName(noteTitle(note)) || 'Note'}`;
    let name = base;
    // Some file systems do not tell capitals apart.
    for (let n = 2; used.has(name.toLowerCase()); n += 1) name = `${base} (${n})`;
    used.add(name.toLowerCase());
    return [note.id, name];
  }));
  const label = (key: string): string[] => {
    if (key.startsWith('note:')) return names.has(key.slice(5)) ? [`[[${names.get(key.slice(5))}]]`] : [];
    const thing = subject(data!, key);
    return thing ? [thing.kind === 'tag' ? thing.title : `[[${thing.title}]]`] : [];
  };
  const about = (id: string): About | undefined => data && {
    topics: [...(noteKeys(data).get(id) ?? [])].filter((key) => key.startsWith('topic:')).flatMap(label),
    linked: data.noteLinks.filter((l) => l.state === 'linked').flatMap((l) => (l.noteId === id ? label(l.to) : l.to === `note:${id}` ? label(`note:${l.noteId}`) : [])),
  };
  return notes.map((note) => ({ path: `Memoria notes/${names.get(note.id)}.md`, text: noteFile(note, about(note.id)) }));
}
