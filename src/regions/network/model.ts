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
  /** The 3D view writes this name over its dot, not under it. */
  above: boolean;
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

// Sizes in graph units. Graph3D draws with them and the name placement measures with them.
export const LABEL_SIZE = 13;
export const dotSize = (ring: Ring): number => (ring === 'self' ? 12 : 8);
export const labelDrop = (ring: Ring): number => dotSize(ring) + 10;

/** Where the 3D camera starts: far enough to hold the outer ring in the narrower direction, tilted a little to show depth. */
export function cameraFor(aspect: number) {
  const distance = (radiusOf(7) + 35) / Math.tan((25 * Math.PI) / 180) / Math.min(1, aspect);
  return { position: { x: 0, y: -distance * 0.42, z: distance * 0.91 }, target: { x: 0, y: 0, z: -40 } };
}

// The opening view's projection. The canvas is never taller than wide, so one aspect stands for all of them.
const { position: eye, target } = cameraFor(1);
const reach = Math.hypot(target.y - eye.y, target.z - eye.z);
const forward = { y: (target.y - eye.y) / reach, z: (target.z - eye.z) / reach };

/** The screen box of something centred on a scene point, x to the right and y down. */
function boxAt(x: number, y: number, z: number, width: number, height: number) {
  const dy = y - eye.y;
  const dz = z - eye.z;
  const scale = reach / (dy * forward.y + dz * forward.z);
  const cx = x * scale;
  const cy = (dy * forward.z - dz * forward.y) * scale;
  const w = (width * scale) / 2;
  const h = (height * scale) / 2;
  return { left: cx - w, right: cx + w, top: cy - h, bottom: cy + h };
}

type Box = ReturnType<typeof boxAt>;
export const overlaps = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

// The scene's y points up and the layout's points down, hence -node.y.
export const dotBox = (node: GraphNode): Box => boxAt(node.x, -node.y, node.z, 2 * dotSize(node.ring), 2 * dotSize(node.ring));
// shortcut: a name's width is taken as 0.6 em a letter; measure the text if long or wide names still collide.
export const labelBox = (node: GraphNode): Box => boxAt(node.x, -node.y + (node.above ? 1 : -1) * labelDrop(node.ring), node.z, node.short.length * LABEL_SIZE * 0.6, LABEL_SIZE);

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
    return { id: person.id, name: person.name, short: person.name.split(' ')[0] ?? person.name, ring, x: Math.round(Math.cos(angle) * radius), y: Math.round(Math.sin(angle) * radius), z: -level * 12, above: false };
  });

  // In 3D a name sits under its dot, or over it where only that keeps it off other names and dots.
  const taken = nodes.map(dotBox);
  nodes.forEach((node, i) => {
    const clear = () => !taken.some((box, j) => j !== i && overlaps(labelBox(node), box));
    if (!clear()) {
      node.above = true;
      if (!clear()) node.above = false;
    }
    taken.push(labelBox(node));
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
