// What the graph and the list show, worked out from people data. No DOM, so it is unit tested.
import { bloodline, personLinks, RING_LABELS, type PersonLink } from '../../core/rules';
import { RINGS, type AppData, type Person, type Ring } from '../../core/types';

/** How far out each ring sits. Tension and enemy share the outermost, friction circle. */
export const RING_LEVEL: Record<Ring, number> = { self: 0, family: 1, best_friend: 2, friend: 3, bjj_partner: 4, colleague: 5, acquaintance: 6, tension: 7, enemy: 7 };
export const LEVELS = [1, 2, 3, 4, 5, 6, 7];
export const radiusOf = (level: number): number => (level ? 50 + (level - 1) * 22 : 0);
export const isFriction = (ring: Ring): boolean => ring === 'tension' || ring === 'enemy';

export interface GraphNode {
  id: string;
  name: string;
  /** The first word of the name, for the drawing. */
  short: string;
  ring: Ring;
  x: number;
  y: number;
  z: number;
}

export interface GraphLink {
  source: string;
  target: string;
  /** A spoke from you takes the other person's ring; a link between two others is 'other'. */
  ring: Ring | 'other';
}

export interface Graph {
  nodes: GraphNode[];
  links: GraphLink[];
}

/**
 * A fixed ego-centered layout: you in the middle, one circle per ring, members spread evenly.
 * shortcut: a ring with more than about a dozen people would crowd its circle; space by count then.
 */
export function buildGraph(data: AppData, only?: Set<string>): Graph {
  const people = data.people.filter((p) => !only || only.has(p.id));
  const nodes = people.map((person): GraphNode => {
    const ring = person.is_self ? 'self' : person.ring;
    const level = RING_LEVEL[ring];
    const peers = people.filter((p) => !p.is_self && RING_LEVEL[p.ring] === level);
    // The golden angle turns each circle against the next, so neighbouring rings do not stack.
    const angle = level * 2.4 + (peers.indexOf(person) * 2 * Math.PI) / Math.max(1, peers.length);
    const radius = radiusOf(level);
    return { id: person.id, name: person.name, short: person.name.split(' ')[0] ?? person.name, ring, x: Math.round(Math.cos(angle) * radius), y: Math.round(Math.sin(angle) * radius), z: -level * 12 };
  });

  const self = nodes.find((n) => n.ring === 'self');
  const links: GraphLink[] = self ? nodes.filter((n) => n !== self).map((n) => ({ source: self.id, target: n.id, ring: n.ring })) : [];
  const shown = new Set(nodes.map((n) => n.id));
  const seen = new Set<string>();
  for (const { source, target } of personLinks(data)) {
    const pair = [source, target].sort().join('|');
    if (seen.has(pair) || source === self?.id || target === self?.id || !shown.has(source) || !shown.has(target)) continue;
    seen.add(pair);
    links.push({ source, target, ring: 'other' });
  }
  return { nodes, links };
}

export type Filter = 'all' | 'blood';

export const visibleIds = (data: AppData, filter: Filter): Set<string> => (filter === 'blood' ? bloodline(data) : new Set(data.people.map((p) => p.id)));

/** Matches a name, @handle, group or ring name, ignoring case. An empty query matches everyone. */
export function matches(person: Person, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [person.name, person.handle ? `@${person.handle}` : '', RING_LABELS[person.ring], ...person.groups].some((text) => text.toLowerCase().includes(needle));
}

/** People under their ring, nearest ring first, closest people first. Empty rings are left out. */
export function byRing(people: Person[]): { ring: Ring; people: Person[] }[] {
  return RINGS.map((ring) => ({
    ring,
    people: people.filter((p) => (p.is_self ? 'self' : p.ring) === ring).sort((a, b) => (b.closeness ?? 0) - (a.closeness ?? 0) || a.name.localeCompare(b.name)),
  })).filter((group) => group.people.length);
}

export const KIND_LABELS: Record<PersonLink['kind'], string> = { partner: 'Partner', parent: 'Parent', child: 'Child', sibling: 'Sibling', relative: 'Relative', friend: 'Friend', classmate: 'Classmate', coworker: 'Coworker', mentor: 'Mentor', knows: 'Knows' };
