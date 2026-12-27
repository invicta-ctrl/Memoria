// The Notes rules that need no screen: filtering, browsing, the timeline, and why a microphone failed.
import { noteTitle } from '../../core/notes';
import type { Origin } from '../../core/recall';
import { href } from '../../core/router';
import { noteKeys, subject, subjects, type Subject } from '../../core/topics';
import type { AppData, IsoDateTime, MindState, Note } from '../../core/types';

/** Rows drawn at once. Thousands of them would make the screen slow to open. */
export const PAGE = 60;
export type BrowseView = 'all' | 'topics' | 'people' | 'dates' | 'living';

/** A note's node, what it is joined to directly, and only those lines. The note is first. */
export function neighbourhood(mind: MindState, id: string) {
  const edges = mind.edges.filter((e) => (e.source === id || e.target === id) && e.kind !== 'adds' && !e.target.startsWith('hub:'));
  const near = new Set(edges.flatMap((e) => [e.source, e.target]));
  near.delete(id);
  const self = mind.nodes.find((n) => n.id === id);
  return { nodes: self ? [self, ...mind.nodes.filter((n) => near.has(n.id))] : [], edges };
}

/** Every tag in use, the most used first. */
export function allTags(notes: Note[]): string[] {
  const count = new Map<string, number>();
  for (const note of notes) for (const tag of note.tags) count.set(tag, (count.get(tag) ?? 0) + 1);
  return [...count.keys()].sort((a, b) => (count.get(b) ?? 0) - (count.get(a) ?? 0) || a.localeCompare(b));
}

/** Said on a search result whose words are not in the note itself. */
export const FOUND_IN: Record<Origin, string | undefined> = { own: undefined, thought: 'Found in an added thought', other: 'Only in someone else’s words', ai: 'Only in an AI’s words', derived: 'Only in the derived version' };

/** A thing's page. A topic has the short address. */
export const subjectHref = (key: string): string => href('notes', 'topic', key.startsWith('topic:') ? key.slice(6) : key);
/** The key that a page address names. */
export const subjectKey = (part: string): string => (part.includes(':') ? part : `topic:${part}`);

export interface Mark {
  label: string;
  href?: string;
}

/**
 * Everything a note is joined to, each with where it opens: its tags, the people and things it names and the links
 * accepted for it. These are its neighbours on the map. A @handle nobody has stays as plain text.
 */
export function noteMarks(note: Note, data: AppData): Mark[] {
  const marks = [...(noteKeys(data).get(note.id) ?? [])].flatMap((key): Mark[] => {
    if (key.startsWith('note:')) {
      const other = data.notes.find((n) => `note:${n.id}` === key);
      return other ? [{ label: noteTitle(other), href: href('notes', other.id) }] : [];
    }
    const thing = subject(data, key);
    if (!thing) return [];
    if (thing.kind !== 'person') return [{ label: thing.title, href: thing.kind === 'project' ? href('focus') : subjectHref(key) }];
    const handle = data.people.find((p) => p.id === thing.id)?.handle?.toLowerCase();
    return [{ label: handle && note.handles.includes(handle) ? `@${handle} (${thing.title})` : thing.title, href: href('network', 'person', thing.id) }];
  });
  const known = new Set(data.people.map((p) => p.handle?.toLowerCase()));
  return [...marks, ...note.handles.filter((h) => !known.has(h)).map((h) => ({ label: `@${h}` }))];
}

export interface Browsed extends Subject {
  count: number;
}

/** What to browse by: every topic, and each project, tag and person that a note is joined to, the fullest first. */
export function browse(data: AppData): { topics: Browsed[]; projects: Browsed[]; tags: Browsed[]; people: Browsed[] } {
  const count = new Map<string, number>();
  for (const keys of noteKeys(data).values()) for (const key of keys) count.set(key, (count.get(key) ?? 0) + 1);
  const things = subjects(data).map((thing): Browsed => ({ ...thing, count: count.get(thing.key) ?? 0 }));
  const sorted = (list: Browsed[]) => list.sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
  return {
    topics: sorted(things.filter((t) => t.kind === 'topic')),
    projects: sorted(things.filter((t) => t.kind === 'project' && t.count > 0)),
    tags: allTags(data.notes).map((id): Browsed => ({ key: `tag:${id}`, kind: 'tag', id, title: `#${id}`, names: [id], count: count.get(`tag:${id}`)! })),
    people: sorted(things.filter((t) => t.kind === 'person' && t.count > 0)),
  };
}

const WHEN = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const formatWhen = (at: IsoDateTime): string => WHEN.format(new Date(at));

/** What to tell the person when the microphone could not be opened. */
export function micFailure(error: unknown): { phase: 'denied' | 'failed'; message: string } {
  const name = (error as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return { phase: 'denied', message: 'Microphone access was denied. Nothing was recorded. Allow it in your browser settings, then try again.' };
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return { phase: 'failed', message: 'No microphone was found. Nothing was recorded.' };
  return { phase: 'failed', message: 'The recording could not start or finish. Nothing was saved.' };
}
