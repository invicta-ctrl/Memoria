// The changes to topics and to suggested links. None of them touches a note: its text, tags and links stay as written.
import { foldName, linkId, linkNames, notesIn, subject, topicIdFor, topicNames } from './topics';
import type { AppData, NoteLink, Person, Topic } from './types';

export type TopicCommand =
  /** The old name stays as another name, so it still finds the topic. */
  | { type: 'topic.rename'; topicId: string; name: string }
  | { type: 'topic.addName'; topicId: string; name: string }
  /** A name that notes still link by becomes a topic of its own again. */
  | { type: 'topic.removeName'; topicId: string; name: string }
  /** `topicId` goes into `intoId`, which keeps its names. */
  | { type: 'topic.merge'; topicId: string; intoId: string }
  /** `to` is a key as in topics.ts, or 'note:<id>'. */
  | { type: 'link.accept'; noteId: string; to: string; why: string }
  | { type: 'link.dismiss'; noteId: string; to: string; why: string }
  /** `was`: what the person saw there. Where it has since become the opposite, there is nothing of theirs to take back. */
  | { type: 'link.undo'; linkId: string; was?: NoteLink['state'] }
  /** Makes a topic of notes that belong together, by linking each to it. A topic with that name takes them in. */
  | { type: 'topic.gather'; name: string; noteIds: string[]; why: string }
  /** Takes a gathering back: its links, and the topic when nothing else is in it. */
  | { type: 'topic.scatter'; topicId: string; noteIds: string[] };

export const NAME_LIMIT = 80;

type Refused = { code: 'invalid' | 'not_found' | 'done'; message: string };
const refuse = (message: string, code: Refused['code'] = 'invalid'): Refused => ({ code, message });

const badName = (name: string): string | null => (!name || name.length > NAME_LIMIT || /[[\]|\n]/.test(name) ? `A name is 1 to ${NAME_LIMIT} characters, without [ ] or |.` : null);

/** Why `name` cannot be a name of this topic, or null when it can. */
function nameProblem(data: AppData, topic: Topic, name: string): string | null {
  const bad = badName(name);
  if (bad) return bad;
  const holder = linkNames(data).get(foldName(name));
  if (holder === undefined || holder === `topic:${topic.id}`) return null;
  return holder.startsWith('topic:') ? 'Another topic has that name. Merge the two instead.' : `That name belongs to a ${holder.slice(0, holder.indexOf(':'))}.`;
}

/** Without repeats, however they are written, and without the shown name. */
function others(name: string, also: string[]): string[] {
  const seen = new Set([foldName(name)]);
  return also.filter((other) => !seen.has(foldName(other)) && seen.add(foldName(other)));
}

/** Points the decisions about `from` at `to`. Where both pairs were decided, a link wins over "Not related". */
export function retarget(links: NoteLink[], from: string, to: string): NoteLink[] {
  const kept = new Map(links.filter((l) => l.to !== from).map((l) => [l.id, l]));
  for (const link of links) {
    if (link.to !== from) continue;
    const id = linkId(link.noteId, to);
    if (kept.get(id)?.state !== 'linked') kept.set(id, { ...link, id, to });
  }
  return [...kept.values()];
}

/** The topic was this person all along: its names become the person's, and what pointed at it points to them. */
export function foldTopic(data: AppData, person: Person, topic: Topic): AppData {
  const also = [...new Set([...(person.also ?? []), ...topicNames(topic)])].filter((n) => foldName(n) !== foldName(person.name));
  // A person who has every name already is left as they are, so a save does not write them again.
  const next = also.length === (person.also?.length ?? 0) ? person : { ...person, also };
  return { ...data, people: data.people.map((p) => (p.id === person.id ? next : p)), topics: data.topics.filter((t) => t !== topic), noteLinks: retarget(data.noteLinks, `topic:${topic.id}`, `person:${person.id}`) };
}

export function changeTopics(data: AppData, command: TopicCommand, at: string): { data: AppData; id: string } | Refused {
  if (command.type === 'link.undo') {
    if (!data.noteLinks.some((l) => l.id === command.linkId && (!command.was || l.state === command.was))) return refuse('There is nothing to undo.', 'not_found');
    return { data: { ...data, noteLinks: data.noteLinks.filter((l) => l.id !== command.linkId) }, id: command.linkId };
  }
  if (command.type === 'link.accept' || command.type === 'link.dismiss') {
    const { noteId, to } = command;
    const has = (id: string) => data.notes.some((n) => n.id === id);
    if (!has(noteId)) return refuse('That note no longer exists.', 'not_found');
    if (to.startsWith('note:') ? to.slice(5) === noteId || !has(to.slice(5)) : !subject(data, to)) return refuse('There is nothing there to link to.', 'not_found');
    const id = linkId(noteId, to);
    // Two notes are one pair with one id, whichever of them it was said on. What stands is changed only by undoing it
    // first, so a screen or a device that has not seen it cannot write over it, and Undo removes no more than was added.
    const standing = data.noteLinks.find((l) => l.id === id);
    if (standing) {
      if ((standing.state === 'linked') === (command.type === 'link.accept')) return refuse('That is already done.', 'done');
      return refuse(standing.state === 'linked' ? 'These two are already linked. Unlink them first, under Linked.' : 'You said these two are not related. Undo that first, under Not related.');
    }
    const link: NoteLink = { id, noteId, to, state: command.type === 'link.accept' ? 'linked' : 'dismissed', by: 'rule', why: command.why.trim().slice(0, 120), at };
    return { data: { ...data, noteLinks: [...data.noteLinks, link] }, id };
  }

  if (command.type === 'topic.gather') {
    const name = command.name.replace(/\s+/g, ' ').trim();
    const bad = badName(name);
    if (bad) return refuse(bad);
    const holder = linkNames(data).get(foldName(name));
    if (holder && !holder.startsWith('topic:')) return refuse(`That name belongs to a ${holder.slice(0, holder.indexOf(':'))}.`);
    const id = holder?.slice(6) ?? topicIdFor(name, new Set(data.topics.map((t) => t.id)));
    const to = `topic:${id}`;
    const have = new Set(data.notes.map((n) => n.id));
    // A pair already decided stays as the person left it.
    const decided = new Set(data.noteLinks.map((l) => l.id));
    const links = [...new Set(command.noteIds)].filter((n) => have.has(n) && !decided.has(linkId(n, to)))
      .map((noteId): NoteLink => ({ id: linkId(noteId, to), noteId, to, state: 'linked', by: 'rule', why: command.why.trim().slice(0, 120), at }));
    if (!links.length) return refuse('There is nothing left to gather.', 'not_found');
    const topics = holder ? data.topics : [...data.topics, { id, name, also: [], createdAt: at }];
    return { data: { ...data, topics, noteLinks: [...data.noteLinks, ...links] }, id };
  }
  if (command.type === 'topic.scatter') {
    const to = `topic:${command.topicId}`;
    const gone = new Set(command.noteIds.map((n) => linkId(n, to)));
    const next = { ...data, noteLinks: data.noteLinks.filter((l) => !gone.has(l.id)) };
    if (next.noteLinks.length === data.noteLinks.length) return refuse('There is nothing to undo.', 'not_found');
    const empty = !notesIn(next, to).length && !next.noteLinks.some((l) => l.to === to);
    return { data: empty ? { ...next, topics: next.topics.filter((t) => t.id !== command.topicId) } : next, id: command.topicId };
  }

  const topic = data.topics.find((t) => t.id === command.topicId);
  if (!topic) return refuse('That topic no longer exists.', 'not_found');
  const save = (next: Topic) => ({ data: { ...data, topics: data.topics.map((t) => (t.id === next.id ? next : t)) }, id: next.id });

  if (command.type === 'topic.merge') {
    const into = data.topics.find((t) => t.id === command.intoId);
    if (!into) return refuse('That topic no longer exists.', 'not_found');
    if (into.id === topic.id) return refuse('Pick a different topic.');
    const merged = { ...into, also: others(into.name, [...into.also, topic.name, ...topic.also]) };
    const topics = data.topics.filter((t) => t.id !== topic.id).map((t) => (t.id === into.id ? merged : t));
    return { data: { ...data, topics, noteLinks: retarget(data.noteLinks, `topic:${topic.id}`, `topic:${into.id}`) }, id: into.id };
  }

  const name = command.name.replace(/\s+/g, ' ').trim();
  if (command.type === 'topic.removeName') {
    if (!topic.also.includes(command.name)) return refuse('That is not one of its other names.', 'not_found');
    return save({ ...topic, also: topic.also.filter((other) => other !== command.name) });
  }
  const problem = nameProblem(data, topic, name);
  if (problem) return refuse(problem);
  return command.type === 'topic.rename'
    ? save({ ...topic, name, also: others(name, [...topic.also, topic.name]) })
    : save({ ...topic, also: others(topic.name, [...topic.also, name]) });
}
