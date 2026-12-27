// The part of the Mind map that comes from notes, built from the saved records and nothing else. It is rebuilt
// after every change to a note, a topic or a link, so what the commands build and what an upgrade builds are the
// same thing. Run twice it gives the same nodes and edges. Workouts, tasks, people and hubs are left as they are.
import { lead, thoughts } from './notes';
import { foldName, linkNames, noteKeys } from './topics';
import type { AppData, MindEdge, MindNode, MindState, Person, Pillar, RegionId, Topic, Track } from './types';

export const hubId = (region: RegionId) => `hub:${region}`;

export const personNode = (person: Person, at: string): MindNode => ({ id: `person:${person.id}`, kind: 'person', label: person.name, region: 'network', pillar: 'people', createdAt: at, refId: person.id, private: person.private });
/** A project's colour in Mind. One the person named says nothing about its pillar. */
export const trackPillar = (track: Track): Pillar => (track === 'own' ? 'none' : track);

/** Makes the topic for every [[link]] that names nothing yet, from its first use. */
export function withTopics(data: AppData): AppData {
  const names = linkNames(data);
  const ids = new Set(data.topics.map((t) => t.id));
  const added: Topic[] = [];
  // Notes are newest first, so the oldest use names the topic.
  for (let i = data.notes.length - 1; i >= 0; i -= 1) {
    const note = data.notes[i]!;
    for (const link of note.links) {
      const folded = foldName(link);
      if (!folded || names.has(folded)) continue;
      // Made from the name, so that the same first link on two devices makes the same topic.
      const base = `topic-${folded.replace(/ /g, '-')}`;
      let id = base;
      for (let n = 2; ids.has(id); n += 1) id = `${base}-${n}`;
      ids.add(id);
      names.set(folded, `topic:${id}`);
      added.push({ id, name: link.replace(/\s+/g, ' ').trim(), also: [], createdAt: note.createdAt });
    }
  }
  return added.length ? { ...data, topics: [...data.topics, ...added] } : data;
}

/** The kinds that are not made from notes. */
const KEPT = new Set<MindNode['kind']>(['hub', 'workout', 'task', 'person']);
/** A tag or a topic says where a note belongs only through its other notes. */
const gathers = (key: string) => key.startsWith('tag:') || key.startsWith('topic:');
/** The one pillar in a list, or none when it is empty or they differ. */
const only = (pillars: Iterable<Pillar>): Pillar => {
  const all = new Set(pillars);
  return all.size === 1 ? [...all][0]! : 'none';
};

/** Keeps the objects and the order of what did not change, so a save writes only what did. */
function carry<T extends { id: string }>(old: T[], next: Map<string, T>, same: (a: T, b: T) => boolean): T[] {
  const out: T[] = [];
  for (const before of old) {
    const after = next.get(before.id);
    if (!after) continue;
    out.push(same(before, after) ? before : after);
    next.delete(before.id);
  }
  return [...out, ...next.values()];
}

const sameNode = (a: MindNode, b: MindNode) => a.kind === b.kind && a.label === b.label && a.region === b.region && a.pillar === b.pillar && a.createdAt === b.createdAt && a.refId === b.refId && a.private === b.private;

export function rebuildMind(data: AppData): MindState {
  const nodes = new Map<string, MindNode>();
  const edges = new Map<string, MindEdge>();
  for (const node of data.mind.nodes) if (KEPT.has(node.kind)) nodes.set(node.id, node);
  for (const edge of data.mind.edges) if (nodes.has(edge.source) && nodes.has(edge.target)) edges.set(edge.id, edge);
  const node = (n: MindNode) => void nodes.set(n.id, n);
  const edge = (source: string, target: string, kind: MindEdge['kind']) => void edges.set(`${source}>${target}`, { id: `${source}>${target}`, source, target, kind });

  // A note's pillar comes from the project or person it names; else from a tag or topic whose other notes agree.
  const keys = noteKeys(data);
  const projects = new Map(data.focus.projects.map((p) => [`project:${p.id}`, p]));
  const direct = new Map<string, Pillar>();
  const agreed = new Map<string, Set<Pillar>>();
  for (const note of data.notes) {
    const mine = [...keys.get(note.id)!];
    const tracks = mine.flatMap((key) => { const project = projects.get(key); return project ? trackPillar(project.track) : []; });
    const pillar = tracks.length ? only(tracks) : mine.some((key) => key.startsWith('person:')) ? 'people' : undefined;
    if (!pillar) continue;
    direct.set(note.id, pillar);
    if (pillar === 'none') continue;
    for (const key of mine) if (gathers(key)) agreed.set(key, (agreed.get(key) ?? new Set()).add(pillar));
  }

  /** What the notes link to, with when it was first named and the pillars of the notes that name it. */
  const named = new Map<string, { at: string; pillars: Set<Pillar> }>();
  for (let i = data.notes.length - 1; i >= 0; i -= 1) {
    const note = data.notes[i]!;
    const id = `note:${note.id}`;
    const mine = keys.get(note.id)!;
    const pillar = direct.get(note.id) ?? only([...mine].flatMap((key) => [...(agreed.get(key) ?? [])]));
    node({ id, kind: 'note', label: lead(note).text.slice(0, 60) || 'Voice note', region: 'notes', pillar, createdAt: note.createdAt, refId: note.id });
    edge(id, hubId('notes'), 'belongs');
    for (const thought of thoughts(note)) {
      node({ id: `thought:${thought.id}`, kind: 'thought', label: thought.text.slice(0, 60), region: 'notes', pillar, createdAt: thought.at, refId: thought.id });
      edge(`thought:${thought.id}`, id, 'adds');
    }
    for (const key of mine) {
      if (key.startsWith('note:')) continue;
      const seen = named.get(key);
      if (seen) seen.pillars.add(pillar);
      else named.set(key, { at: note.createdAt, pillars: new Set([pillar]) });
      edge(id, key, key.startsWith('tag:') ? 'tagged' : key.startsWith('person:') ? 'mentions' : 'links');
    }
  }
  for (const { noteId, to, state } of data.noteLinks) if (state === 'linked' && to.startsWith('note:')) edge(`note:${noteId}`, to, 'links');

  for (const [key, { at, pillars }] of named) {
    if (key.startsWith('tag:')) node({ id: key, kind: 'tag', label: `#${key.slice(4)}`, region: 'mind', pillar: only(pillars), createdAt: at });
    const project = projects.get(key);
    if (project) node({ id: key, kind: 'project', label: project.name, region: 'focus', pillar: trackPillar(project.track), createdAt: at, refId: project.id });
    const person = key.startsWith('person:') && !nodes.has(key) ? data.people.find((p) => `person:${p.id}` === key) : undefined;
    if (person) {
      node(personNode(person, at));
      edge(key, hubId('network'), 'belongs');
    }
  }
  // Every topic shows, also one whose notes all went elsewhere.
  for (const topic of data.topics) {
    const key = `topic:${topic.id}`;
    node({ id: key, kind: 'topic', label: topic.name, region: 'notes', pillar: only(named.get(key)?.pillars ?? []), createdAt: topic.createdAt, refId: topic.id });
  }
  for (const [id, { source, target }] of edges) if (!nodes.has(source) || !nodes.has(target)) edges.delete(id);

  return { nodes: carry(data.mind.nodes, nodes, sameNode), edges: carry(data.mind.edges, edges, (a, b) => a.kind === b.kind) };
}

/** The data with its topics made and its map in step with them. */
export function withMap(data: AppData): AppData {
  const next = withTopics(data);
  return { ...next, mind: rebuildMind(next) };
}
