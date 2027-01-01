// The Mind as one: what is saved here, the light cards of what is too large to be here, and the light map of every
// topic, joined into the single Mind that the screens draw, list and search. A thing that two of them know is there
// once. Pure, over what is given, and nothing of it is saved.
import { cardLine } from './card-view';
import type { Card } from './cards';
import type { PcMap, PcNote, PcTopic } from './pc-map';
import { fold } from './recall';
import { href } from './router';
import { PILLAR_LABELS, pillarToken } from './rules';
import { PILLARS, type AppData, type MindEdge, type MindNode, type MindState, type Pillar } from './types';

export interface OneNode extends MindNode {
  /** The group it is listed and colored with: a pillar, or an area of its own. */
  group?: string;
  /** The color of an area that is no pillar, the same in every drawing and list. */
  color?: `--${string}`;
  /** Said under its name in place of the pillar. */
  detail?: string;
  /** Where it opens, where that is not the screen of a saved record. */
  to?: string;
  /** How many notes a topic of the map has. */
  notes?: number;
}
export interface Group { key: string; label: string; color: `--${string}`; nodes: OneNode[] }
export interface One extends MindState {
  nodes: OneNode[];
  /** A topic of the map that is a saved topic, project or tag too: which. */
  alias: Map<string, string>;
}

export const KIND: Record<PcTopic['kind'], string> = { area: 'Area', project: 'Project', subject: 'Topic', tag: 'Tag' };
export const many = (n: number, one: string) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;
export const topicHref = (id: string) => href('mind', 'topic', id);
export const allNotesHref = href('mind', 'notes');

const UNSORTED = 'Unsorted';
/** Areas that are one of the pillars by another name. */
const PILLAR_OF: [RegExp, Pillar][] = [[/\bastral\b/, 'astral'], [/\bkawing\b/, 'kawing'], [/\b(?:stud(?:y|ies)|school|academ\w*|engineering)\b/, 'academic'], [/\b(?:body|health|fitness)\b/, 'body'], [/\b(?:people|family|relationships?)\b/, 'people']];
const pillarOf = (area: string): Pillar => PILLAR_OF.find(([words]) => words.test(fold(area)))?.[1] ?? 'none';
function groupOf(area: string): string {
  const pillar = pillarOf(area);
  return pillar !== 'none' || area === UNSORTED ? pillar : `area:${area}`;
}
/** How many colors such areas share. */
const COLORS = 5;
const spaceOf = (card: Card) => card.space || UNSORTED;
const noon = (day: string) => `${day}T12:00:00.000Z`;

/** A word that the source put on most of what it sent, such as its own name, tells nothing apart. */
const says = (topic: PcTopic, cards: Card[]) => topic.kind !== 'tag' || topic.notes <= Math.max(20, cards.length / 2);

/** Whole words, so that "Art" is not found in "start". */
const plain = (text: string) => ` ${fold(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
const termOf = (topic: PcTopic) => plain(topic.kind === 'subject' ? topic.id.slice('subject:'.length) : topic.name);

/** Whether a card is in a topic of the map, by the PC's own rule: its area, its topic there, a tag or a word of its title. */
export function cardIn(card: Card, topic: PcTopic): boolean {
  if (topic.kind === 'area') return spaceOf(card) === topic.name;
  const tagged = () => card.tags.some((tag) => fold(tag) === fold(topic.name));
  if (topic.kind === 'project') return topic.in === `area:${spaceOf(card)}` && tagged();
  return topic.kind === 'tag' ? tagged() : plain(card.title).includes(termOf(topic));
}

export function joinMind(mind: MindState, map: PcMap | null, cards: Card[]): One {
  const nodes: OneNode[] = [...mind.nodes];
  const edges = new Map(mind.edges.map((edge) => [edge.id, edge]));
  const alias = new Map<string, string>();
  const colors = new Map<string, `--${string}`>();
  /** How an area stands on the map. */
  const placed = (area: string): Pick<OneNode, 'pillar' | 'group' | 'color'> => {
    const group = groupOf(area);
    if (!group.startsWith('area:')) return { pillar: pillarOf(area), group };
    if (!colors.has(group)) colors.set(group, `--area-${(colors.size % COLORS) + 1}`);
    return { pillar: 'none', group, color: colors.get(group)! };
  };
  const topics = (map?.topics ?? []).filter((topic) => says(topic, cards));
  if (!topics.length && !cards.length) return { ...mind, alias };
  const known = new Map<string, number>();
  for (const [i, node] of nodes.entries()) if (node.kind === 'topic' || node.kind === 'project' || node.kind === 'tag') known.set(fold(node.label), i);
  const link = (source: string, target: string, kind: MindEdge['kind']) => {
    if (source === target || edges.has(`${target}>${source}`) || edges.has(`${source}>${target}`)) return;
    edges.set(`${source}>${target}`, { id: `${source}>${target}`, source, target, kind });
  };
  const at = (id: string) => alias.get(id) ?? id;

  for (const topic of topics) {
    const label = topic.kind === 'tag' ? `#${topic.name}` : topic.name;
    const area = topic.kind === 'area' ? topic.name : topic.in?.slice('area:'.length) ?? UNSORTED;
    const detail = `${KIND[topic.kind]} · ${many(topic.notes, 'note')}`;
    const same = known.get(fold(label));
    if (same !== undefined) {
      const saved = nodes[same]!;
      alias.set(topic.id, saved.id);
      const here = saved.pillar === 'none';
      nodes[same] = { ...saved, detail: saved.detail ?? detail, notes: Math.max(saved.notes ?? 0, topic.notes), ...(here ? placed(area) : {}) };
    } else nodes.push({ id: topic.id, kind: topic.kind === 'area' || topic.kind === 'subject' ? 'topic' : topic.kind, label, region: 'mind', ...placed(area), createdAt: noon(topic.last), to: topicHref(topic.id), notes: topic.notes, detail });
  }
  for (const topic of topics) if (topic.in) link(at(topic.id), at(topic.in), 'belongs');
  const there = new Set(topics.map((topic) => topic.id));
  for (const [a, b] of map?.links ?? []) if (there.has(a) && there.has(b)) link(at(a), at(b), 'links');

  // A saved note goes with what its words name, as the PC files what it has.
  const named = topics.filter((topic) => topic.kind === 'project' || topic.kind === 'subject').map((topic) => ({ id: at(topic.id), term: termOf(topic) })).filter(({ term }) => term.length > 4);
  for (const node of mind.nodes) {
    if (node.kind !== 'note') continue;
    const words = plain(node.label);
    for (const { id, term } of named) if (words.includes(term)) link(node.id, id, 'links');
  }

  const tags = new Map(nodes.filter((node) => node.kind === 'tag').map((node) => [fold(node.label), node.id]));
  const projects = new Map(topics.filter((topic) => topic.kind === 'project').map((topic) => [`${topic.in}\n${fold(topic.name)}`, at(topic.id)]));
  const all = new Set([...nodes.map((node) => node.id), ...cards.map((card) => `card:${card.id}`)]);
  for (const card of cards) {
    const id = `card:${card.id}`;
    const space = spaceOf(card);
    nodes.push({ id, kind: 'card', label: card.title.slice(0, 60), region: 'notes', ...placed(space), createdAt: noon(card.date), refId: card.id, detail: cardLine(card), ...(card.private ? { private: true } : {}) });
    const own = card.tags.flatMap((tag) => projects.get(`area:${space}\n${fold(tag)}`) ?? []);
    for (const project of own) link(id, project, 'belongs');
    if (!own.length && there.has(`area:${space}`)) link(id, at(`area:${space}`), 'belongs');
    for (const tag of card.tags) if (tags.has(fold(`#${tag}`))) link(id, tags.get(fold(`#${tag}`))!, 'tagged');
    for (const target of card.links) if (all.has(target)) link(id, target, 'links');
  }
  return { nodes, edges: [...edges.values()], alias };
}

/** As many dots as a phone can lay out at once. */
export const DRAWN = 500;
/**
 * What the graph draws: everything saved, every area, project and topic, then the newest cards as far as there is room,
 * and the tags that join any of these. The lists hold the rest.
 */
export function drawnPart(one: One): MindState & { cards: number } {
  const light = (node: OneNode) => node.kind === 'card' || (node.kind === 'tag' && node.to !== undefined);
  const base = one.nodes.filter((node) => !light(node));
  const cards = one.nodes.filter((node) => node.kind === 'card').slice(0, Math.max(60, DRAWN - base.length));
  const shown = new Set([...base, ...cards].map((node) => node.id));
  const joined = new Map<string, number>();
  for (const { source, target } of one.edges) {
    if (shown.has(source)) joined.set(target, (joined.get(target) ?? 0) + 1);
  }
  const tags = one.nodes.filter((node) => node.kind === 'tag' && light(node) && (joined.get(node.id) ?? 0) > 1);
  for (const tag of tags) shown.add(tag.id);
  return { nodes: one.nodes.filter((node) => shown.has(node.id)), edges: one.edges.filter((edge) => shown.has(edge.source) && shown.has(edge.target)), cards: cards.length };
}

/** Everything but the region hubs, by pillar and then by the other areas, the fullest first. What has no place is last. */
export function groupsOf(nodes: OneNode[]): Group[] {
  const groups = new Map<string, OneNode[]>();
  for (const node of nodes) {
    if (node.kind === 'hub') continue;
    const key = node.group ?? node.pillar;
    const list = groups.get(key);
    if (list) list.push(node);
    else groups.set(key, [node]);
  }
  // Topics lead, the fullest first; then what is saved, and the cards, each as it came.
  const rank = (node: OneNode) => (node.notes !== undefined ? 0 : node.kind === 'card' ? 2 : 1);
  const sorted = (list: OneNode[]) => (list.some((node) => rank(node) !== 1) ? [...list].sort((a, b) => rank(a) - rank(b) || (b.notes ?? 0) - (a.notes ?? 0)) : list);
  const pillars = PILLARS.filter((pillar) => pillar !== 'none' && groups.has(pillar)).map((pillar): Group => ({ key: pillar, label: PILLAR_LABELS[pillar], color: pillarToken(pillar), nodes: sorted(groups.get(pillar)!) }));
  const areas = [...groups].filter(([key]) => key.startsWith('area:')).sort(([a, x], [b, y]) => y.length - x.length || a.localeCompare(b)).map(([key, list]): Group => ({ key, label: key.slice('area:'.length), color: list[0]!.color ?? pillarToken('none'), nodes: sorted(list) }));
  const rest = groups.get('none');
  return [...pillars, ...areas, ...(rest ? [{ key: 'none', label: PILLAR_LABELS.none, color: pillarToken('none'), nodes: sorted(rest) }] : [])];
}

/** Topics whose name holds every word asked for. What is saved is found by its own search. */
export function findTopics(one: One, query: string): OneNode[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return words.length ? one.nodes.filter((node) => node.to !== undefined && words.every((word) => fold(node.label).includes(word))) : [];
}

/** What goes with a topic, the strongest first, each as the Mind has it. */
export function beside(one: One, map: PcMap, id: string): OneNode[] {
  const byId = new Map(one.nodes.map((node) => [node.id, node]));
  const near = map.links.filter(([a, b]) => a === id || b === id).sort((x, y) => y[2] - x[2]).map(([a, b]) => (a === id ? b : a));
  return [...new Set(near.map((other) => one.alias.get(other) ?? other))].flatMap((other) => byId.get(other) ?? []);
}

/** The topic of the map that a saved topic, project or tag also is. */
export const topicOf = (one: One, map: PcMap | null, key: string): PcTopic | undefined => map?.topics.find((topic) => one.alias.get(topic.id) === key);

/** Where a note read from the PC is already here, as a saved note or a card: it is then shown once, as that. */
export function heldHere(note: Pick<PcNote, 'id' | 'memoria'>, data: AppData, cards: Card[]): string | null {
  const of = (id: string) => (data.notes.some((n) => n.id === id) ? `note:${id}` : null);
  if (note.memoria?.startsWith('note:')) return of(note.memoria.slice(5));
  return of(`cortex-${note.id}`) ?? (note.memoria && cards.some((card) => `card:${card.id}` === note.memoria) ? note.memoria : null);
}
