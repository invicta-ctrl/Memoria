// What the screens of the PC's map make of it: the drawing, and finding a topic. Pure, over what is given.
import type { ActiveProject, PcMap, PcNote, PcTopic, Touch } from '../../core/pc-map';
import { fold } from '../../core/recall';
import { href } from '../../core/router';
import { fromDayKey } from '../../core/dates';
import { PILLARS, type MindEdge, type MindState } from '../../core/types';

export const KIND: Record<PcTopic['kind'], string> = { area: 'Area', project: 'Project', subject: 'Topic', tag: 'Tag' };
export const mapHref = href('mind', 'all');
export const topicHref = (id: string) => href('mind', 'all', 'topic', id);
export const notesHref = href('mind', 'all', 'notes');
export const activeHref = ({ space, project }: { space: string; project: string }) => href('mind', 'all', 'active', space, project);
export const noteHref = (id: string) => href('mind', 'all', 'note', id);

const DAY = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const TIME = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const dayOf = (key: string) => DAY.format(fromDayKey(key));
export const timeOf = (at: number) => TIME.format(at);
export const many = (n: number, one: string) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;

export const areas = (map: PcMap): PcTopic[] => map.topics.filter((t) => t.kind === 'area');
export const tags = (map: PcMap): PcTopic[] => map.topics.filter((t) => t.kind === 'tag');

/** The topics of the map that a note is in: its area, its project, the subjects its title names, and its tags. */
export function topicsOf(map: PcMap, note: PcNote): PcTopic[] {
  const title = ` ${note.title.toLowerCase().replace(/['\u2019]s\b/g, '').replace(/[^\p{L}\p{N}'\u2019-]+/gu, ' ')} `;
  const space = note.space || 'Unsorted';
  return map.topics.filter((t) => (t.kind === 'area' ? t.id === `area:${space}` : t.kind === 'project' ? t.id === `project:${space}/${note.project}` : t.kind === 'tag' ? note.tags.includes(t.name) : title.includes(` ${t.id.slice('subject:'.length)} `)));
}

const MINUTE = 60_000;
/** "now", "5 min ago", "3 h ago" or "2 days ago". */
export function ago(at: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - at) / MINUTE));
  if (minutes < 2) return 'now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  return `${many(Math.floor(minutes / 1440), 'day')} ago`;
}
const DOES: Record<string, string> = { read: 'reading', edit: 'editing', run: 'using' };
/** What an agent is at, where it touched the project in the last two minutes: "Claude Code is editing hinge.ts". */
export function doing(one: ActiveProject, recent: Touch[], now: number): string {
  const last = recent.filter((t) => t.space === one.space && t.project === one.project && now - t.at < 2 * MINUTE).sort((a, b) => b.at - a.at)[0];
  return last ? `${last.agent} is ${last.action === 'search' ? 'looking through files' : last.name ? `${DOES[last.action] ?? 'using'} ${last.name}` : 'working'}` : '';
}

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
  // A tag goes across areas, so it has no place in the drawing.
  const topics = map.topics.filter((t) => t.kind !== 'tag');
  const colors = PILLARS.filter((p) => p !== 'none');
  const named = areas(map).filter((a) => a.name !== 'Unsorted');
  const color = new Map(named.map((a, i) => [a.id, colors[i % colors.length]!]));
  const edge = (source: string, target: string, kind: MindEdge['kind']): MindEdge => ({ id: `${source}>${target}`, source, target, kind });
  return {
    nodes: topics.map((t) => ({ id: t.id, kind: 'topic', label: t.name, region: 'mind', pillar: color.get(t.in ?? t.id) ?? 'none', createdAt: `${t.last}T12:00:00.000Z` })),
    edges: [...topics.flatMap((t) => (t.in ? [edge(t.id, t.in, 'belongs')] : [])), ...map.links.map(([a, b]) => edge(a, b, 'links'))],
  };
}
