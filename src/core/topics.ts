// Topics and the names things go by: what a [[link]] points to, and the notes gathered under one thing. Pure: no
// model, no network, no storage. Other features (living notes) read a topic's names and notes from here.
//
// A thing is named by one key, the same as its Mind node: 'topic:<id>', 'tag:<tag>', 'person:<id>', 'project:<id>'.
import { fold } from './recall';
import type { AppData, Note, Topic } from './types';

/** Without accents, capitals or extra spaces, so that one thing typed two ways is one thing. */
export const foldName = (name: string): string => fold(name).replace(/\s+/g, ' ').trim();

/** A topic's name, then its other names. */
export const topicNames = (topic: Topic): string[] => [topic.name, ...topic.also];

/** A topic's id, made from its name so that the same topic made on two devices is one. */
export function topicIdFor(name: string, taken: ReadonlySet<string>): string {
  const base = `topic-${foldName(name).replace(/ /g, '-')}`;
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
  return id;
}

/** What a [[link]] can name, by folded name. A person comes before a project, and both before a topic. */
export function linkNames(data: Pick<AppData, 'people' | 'focus' | 'topics'>): Map<string, string> {
  const out = new Map<string, string>();
  const add = (name: string, key: string) => {
    const folded = foldName(name);
    if (folded && !out.has(folded)) out.set(folded, key);
  };
  for (const p of data.people) for (const name of [p.name, ...(p.also ?? [])]) add(name, `person:${p.id}`);
  for (const p of data.focus.projects) add(p.name, `project:${p.id}`);
  for (const t of data.topics) for (const name of topicNames(t)) add(name, `topic:${t.id}`);
  return out;
}

/** The id of the decision about one pair. Two notes make one pair, whichever of them was open. */
export const linkId = (noteId: string, to: string): string => (to.startsWith('note:') ? `link:${[noteId, to.slice(5)].sort().join('~')}` : `link:${noteId}>${to}`);

const joined = new WeakMap<AppData, Map<string, Set<string>>>();

/**
 * The keys each note is joined to, by note id: its tags, the people and things it names, and the links accepted for
 * it. A linked note is 'note:<id>', on both sides.
 */
export function noteKeys(data: AppData): Map<string, Set<string>> {
  let kept = joined.get(data);
  if (kept) return kept;
  const names = linkNames(data);
  const handles = new Map(data.people.flatMap((p) => (p.handle ? [[p.handle.toLowerCase(), `person:${p.id}`] as const] : [])));
  kept = new Map(data.notes.map((note) => {
    const keys = new Set(note.tags.map((tag) => `tag:${tag}`));
    for (const handle of note.handles) {
      const key = handles.get(handle);
      if (key) keys.add(key);
    }
    for (const link of note.links) {
      const key = names.get(foldName(link));
      if (key) keys.add(key);
    }
    return [note.id, keys];
  }));
  for (const { noteId, to, state } of data.noteLinks) {
    const mine = state === 'linked' ? kept.get(noteId) : undefined;
    if (!mine) continue;
    if (!to.startsWith('note:')) mine.add(to);
    else {
      const theirs = kept.get(to.slice(5));
      if (!theirs) continue;
      mine.add(to);
      theirs.add(`note:${noteId}`);
    }
  }
  joined.set(data, kept);
  return kept;
}

/** The notes that nothing joins to anything. */
export function unlinkedNotes(data: AppData): Set<string> {
  return new Set([...noteKeys(data)].flatMap(([id, keys]) => (keys.size ? [] : [id])));
}

/** Newest first, by the day the note is about, then by when it was saved. */
export const byDate = (a: Note, b: Note): number => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);

/** The notes joined to a thing, newest first. */
export function notesIn(data: AppData, key: string): Note[] {
  const keys = noteKeys(data);
  return data.notes.filter((note) => keys.get(note.id)!.has(key)).sort(byDate);
}

export type SubjectKind = 'topic' | 'tag' | 'person' | 'project';

/** A thing that gathers notes. */
export interface Subject {
  key: string;
  kind: SubjectKind;
  id: string;
  /** As it is shown. */
  title: string;
  /** What it is called, the shown name first. */
  names: string[];
}

const make = (kind: SubjectKind, id: string, names: string[], title = names[0]!): Subject => ({ key: `${kind}:${id}`, kind, id, title, names });

/** The thing a key names, or undefined when there is none any more. */
export function subject(data: AppData, key: string): Subject | undefined {
  const at = key.indexOf(':');
  const [kind, id] = [key.slice(0, at), key.slice(at + 1)];
  if (kind === 'topic') {
    const topic = data.topics.find((t) => t.id === id);
    return topic && make('topic', id, topicNames(topic));
  }
  if (kind === 'tag') return data.notes.some((n) => n.tags.includes(id)) || data.noteLinks.some((l) => l.to === key && l.state === 'linked') ? make('tag', id, [id], `#${id}`) : undefined;
  if (kind === 'person') {
    const person = data.people.find((p) => p.id === id);
    return person && make('person', id, [person.name, ...(person.also ?? [])]);
  }
  if (kind === 'project') {
    const project = data.focus.projects.find((p) => p.id === id);
    return project && make('project', id, [project.name]);
  }
  return undefined;
}

/** Every topic, person other than yourself, and project: what a note can name without linking it. */
export function subjects(data: AppData): Subject[] {
  return [
    ...data.topics.map((t) => make('topic', t.id, topicNames(t))),
    ...data.people.filter((p) => !p.is_self).map((p) => make('person', p.id, [p.name, ...(p.also ?? [])])),
    ...data.focus.projects.map((p) => make('project', p.id, [p.name])),
  ];
}

/** The notes the person has said are not related to this one, on whichever of the two they said it. Saved with the
 * other decisions about links, so no later learning or grouping brings a pair back. */
export function toldApart(data: AppData, noteId: string): Set<string> {
  const out = new Set<string>();
  for (const { noteId: from, to, state } of data.noteLinks) {
    if (state !== 'dismissed' || !to.startsWith('note:')) continue;
    if (from === noteId) out.add(to.slice(5));
    else if (to === `note:${noteId}`) out.add(from);
  }
  return out;
}
