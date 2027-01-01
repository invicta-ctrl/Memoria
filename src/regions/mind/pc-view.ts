// What the screens of the PC's map make of it: the drawing, and finding a topic. Pure, over what is given.
import type { PcMap, PcTopic } from '../../core/pc-map';
import { fold } from '../../core/recall';
import { href } from '../../core/router';
import { fromDayKey } from '../../core/dates';
import { PILLARS, type MindEdge, type MindState } from '../../core/types';

export const KIND: Record<PcTopic['kind'], string> = { area: 'Area', project: 'Project', subject: 'Topic' };
export const mapHref = href('mind', 'all');
export const topicHref = (id: string) => href('mind', 'all', 'topic', id);
export const notesHref = href('mind', 'all', 'notes');
export const noteHref = (id: string) => href('mind', 'all', 'note', id);

const DAY = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const TIME = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const dayOf = (key: string) => DAY.format(fromDayKey(key));
export const timeOf = (at: number) => TIME.format(at);
export const many = (n: number, one: string) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;

export const areas = (map: PcMap): PcTopic[] => map.topics.filter((t) => t.kind === 'area');
export const within = (map: PcMap, area: string): PcTopic[] => map.topics.filter((t) => t.in === area);

/** What goes with a topic, the strongest first. */
export function beside(map: PcMap, id: string): PcTopic[] {
  const byId = new Map(map.topics.map((t) => [t.id, t]));
  return map.links.filter(([a, b]) => a === id || b === id).sort((x, y) => y[2] - x[2]).flatMap(([a, b]) => byId.get(a === id ? b : a) ?? []);
}

export function findTopics(map: PcMap, query: string): PcTopic[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return words.length ? map.topics.filter((t) => { const name = fold(t.name); return words.every((w) => name.includes(w)); }) : [];
}

/** The map as Mind's graph draws one: a color for each area, and each topic tied to its area and to what goes with it. */
export function drawn(map: PcMap): MindState {
  // "none" is the color of what has no place, which is what Unsorted is.
  const colors = PILLARS.filter((p) => p !== 'none');
  const named = areas(map).filter((a) => a.name !== 'Unsorted');
  const color = new Map(named.map((a, i) => [a.id, colors[i % colors.length]!]));
  const edge = (source: string, target: string, kind: MindEdge['kind']): MindEdge => ({ id: `${source}>${target}`, source, target, kind });
  return {
    nodes: map.topics.map((t) => ({ id: t.id, kind: 'topic', label: t.name, region: 'mind', pillar: color.get(t.in ?? t.id) ?? 'none', createdAt: `${t.last}T12:00:00.000Z` })),
    edges: [...map.topics.flatMap((t) => (t.in ? [edge(t.id, t.in, 'belongs')] : [])), ...map.links.map(([a, b]) => edge(a, b, 'links'))],
  };
}
