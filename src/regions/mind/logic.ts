// Pure Mind logic: tier choice, node layouts, picking, the treemap and record links. No DOM, no three.js.
import { href } from '../../core/router';
import { PILLARS, type MindEdge, type MindNode, type MindState } from '../../core/types';

export type Tier = 'full' | 'light' | 'flat';
export type Quality = 'auto' | Tier;
export type Layout = 'cortex' | 'clusters';
export type Lens = 'field' | 'loops' | 'treemap' | 'days';
export type Vec = [number, number, number];

export const lensOf = (path: string[]): Lens => (['loops', 'treemap', 'days'] as const).find((l) => l === path[0]) ?? 'field';

/** #/mind/brain asks for the 3D brain in place of the graph. Its lens is still the field. */
export const isBrain = (path: string[]): boolean => path[0] === 'brain';

export interface Capability {
  webgl: boolean;
  /** The browser says WebGL would be slow here (software rendering). */
  caveat: boolean;
  cores?: number;
  memoryGb?: number;
  saveData?: boolean;
}

export function autoTier({ webgl, caveat, cores, memoryGb, saveData }: Capability): Tier {
  if (!webgl || caveat) return 'flat';
  return saveData || (cores ?? 8) <= 4 || (memoryGb ?? 8) <= 4 ? 'light' : 'full';
}

/** What is drawn: a manual choice wins, but nothing draws 3D without WebGL. */
export const tierFor = (quality: Quality, auto: Tier, webgl: boolean): Tier => (!webgl ? 'flat' : quality === 'auto' ? auto : quality);

/** A stable number from 0 to 1 for a node id, so a node keeps its place as others arrive. */
export function hash(text: string, salt = 0): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** A point on the cortex seen from the side: x front to back, y up, two hemispheres along z. */
export function cortexPoint(u: number, v: number): Vec {
  const y = 2 * u - 1;
  const ring = Math.sqrt(1 - y * y);
  const x = ring * Math.cos(v * Math.PI * 2);
  const z = ring * Math.sin(v * Math.PI * 2);
  const fold = 1 + 0.07 * Math.sin(9 * x) * Math.sin(8 * y + 2 * z);
  return [1.55 * x * fold, (y < 0 ? 0.72 : 1.05) * y * fold + 0.1, 0.8 * z * fold + (z < 0 ? -0.07 : 0.07)];
}

/** Cluster centres, three across and two down, in PILLARS order so a three column legend matches. The last one, not sorted, sits in front of the middle. */
export const clusterCentre = (index: number): Vec => (index === 6 ? [0, 0, 0.9] : [((index % 3) - 1) * 1.3, index < 3 ? 0.62 : -0.62, 0]);

/** How a record stands (brain.ts), or that its words are an AI's. */
export type Shown = 'settled' | 'organising' | 'orphan' | 'ai';
export interface Place {
  standing: Shown;
  /** Where it sits in the whole brain. */
  at: Vec;
}

/** How large dots are drawn for this many, against the size at 500: fewer are larger, so that their shapes read. */
export const dotShare = (count: number): number => Math.min(1.3, Math.max(0.4, (500 / Math.max(1, count)) ** 0.35));
/** The least a dot is drawn across, in the page's pixels: a ring still reads where there is room for one. */
export const leastDot = (count: number): number => (count <= 200 ? 9 : count <= 1000 ? 6 : 4);
/** Searching lights matches. So many at most show their lines: more would bring the wall of lines back. */
const LINED = 8;
/**
 * The lines that are drawn. None at rest, where they crossed empty space and hid the shape: only those of the record
 * that was picked or flown to, of a few search matches and of a live signal's path.
 */
export function ownLines(edges: MindEdge[], selected: string | null, lit: ReadonlySet<string> | null, signal: ReadonlySet<string> | null): MindEdge[] {
  const ids = new Set(signal);
  if (selected) ids.add(selected);
  if (lit && lit.size <= LINED) for (const id of lit) ids.add(id);
  return ids.size ? edges.filter((edge) => ids.has(edge.source) || ids.has(edge.target)) : [];
}

export function positions(nodes: MindNode[], layout: Layout, places: Map<string, Place>): Map<string, Vec> {
  if (layout === 'cortex') return new Map(nodes.map((n) => [n.id, places.get(n.id)!.at]));
  const out = new Map<string, Vec>();
  PILLARS.forEach((pillar, index) => {
    const members = nodes.filter((n) => n.pillar === pillar);
    const [cx, cy, cz] = clusterCentre(index);
    const radius = Math.min(0.55, 0.14 + 0.055 * Math.sqrt(members.length));
    members.forEach((node, i) => {
      // A golden angle spiral over a ball spreads any count evenly.
      const y = 1 - (2 * (i + 0.5)) / members.length;
      const ring = Math.sqrt(1 - y * y);
      const turn = i * 2.39996;
      out.set(node.id, [cx + radius * ring * Math.cos(turn), cy + radius * y, cz + radius * ring * Math.sin(turn)]);
    });
  });
  return out;
}

export interface Dot {
  id: string;
  x: number;
  y: number;
}

/** The node under a tap: the nearest within reach, or none. */
export function nearest(dots: Dot[], x: number, y: number, reach = 22): string | null {
  let best: string | null = null;
  let distance = reach;
  for (const dot of dots) {
    const d = Math.hypot(dot.x - x, dot.y - y);
    if (d <= distance) [best, distance] = [dot.id, d];
  }
  return best;
}

/** A dot's number as a colour for picking: its place plus one, because black is the background. Holds 16 million. */
export const encodeId = (index: number): Vec => {
  const n = index + 1;
  return [n & 255, (n >> 8) & 255, (n >> 16) & 255];
};

/** The dot's number back from its colour, or -1 for the background. */
export const decodeId = (r: number, g: number, b: number): number => r + g * 256 + b * 65536 - 1;

/** The dot nearest the middle of a square RGBA patch of picking colours, within reach, or -1. */
export function nearestId(pixels: Uint8Array, reach: number): number {
  const size = Math.sqrt(pixels.length / 4);
  const middle = (size - 1) / 2;
  let best = -1;
  let distance = reach;
  for (let i = 0; i < size * size; i += 1) {
    const id = decodeId(pixels[i * 4]!, pixels[i * 4 + 1]!, pixels[i * 4 + 2]!);
    if (id < 0) continue;
    const d = Math.hypot((i % size) - middle, Math.floor(i / size) - middle);
    if (d <= distance) [best, distance] = [id, d];
  }
  return best;
}

/** How a field turns around its upright axis to bring a node to the front, and where the node then is. */
export function flightTo([x, y, z]: Vec, turned: number): { turn: number; y: number; near: number } {
  const full = Math.PI * 2;
  // The shorter way round, from minus half a turn to half a turn.
  const turn = ((((-Math.atan2(x, z) - turned + Math.PI) % full) + full) % full) - Math.PI;
  return { turn, y, near: Math.hypot(x, z) };
}

export interface Frame {
  nodes: MindNode[];
  edges: MindEdge[];
  layout: Layout;
  /** How each node stands and where it sits. */
  places: Map<string, Place>;
  /** Search matches. The other nodes are dimmed. null dims nothing. */
  lit: Set<string> | null;
  selected: string | null;
  /** The records a live signal is passing, for a moment. */
  signal?: ReadonlySet<string> | null;
  /** Jump to a new layout instead of moving there. */
  still: boolean;
}

/** What the 3D scene and the 2D map both do. */
export interface View {
  set(frame: Frame): void;
  turn(radians: number): void;
  sway(on: boolean): void;
  /** Where the nodes are on screen, in CSS pixels from the host's corner. */
  dots(): Dot[];
  /** The node under a point, in CSS pixels from the host's corner: null where there is none, undefined when no answer
   * could be had, for one with a lost context. */
  pick(x: number, y: number): Promise<string | null | undefined>;
  /** Looks for the node under the mouse, at most once a frame. null says that the mouse has left. */
  hover(at: { x: number; y: number } | null, found?: (id: string | null) => void): void;
  /** Brings a node to the middle of the view and closer. false when it cannot. */
  fly(id: string): boolean;
  dispose(): void;
}

export interface Tile<K> {
  key: K;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Splits a box (in percent) by value, halving the list each time. Small values get a floor so they stay tappable. */
export function treemap<K>(items: { key: K; value: number }[]): Tile<K>[] {
  const present = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const floor = present.reduce((sum, i) => sum + i.value, 0) * 0.14;
  const out: Tile<K>[] = [];
  const split = (list: typeof present, x: number, y: number, w: number, h: number) => {
    const [first] = list;
    if (!first) return;
    if (list.length === 1) {
      out.push({ key: first.key, x, y, w, h });
      return;
    }
    const total = list.reduce((sum, i) => sum + i.value, 0);
    let cut = 0;
    let head = 0;
    do head += list[cut++]!.value;
    while (cut < list.length - 1 && head + list[cut]!.value / 2 <= total / 2);
    const share = head / total;
    if (w >= h) {
      split(list.slice(0, cut), x, y, w * share, h);
      split(list.slice(cut), x + w * share, y, w * (1 - share), h);
    } else {
      split(list.slice(0, cut), x, y, w, h * share);
      split(list.slice(cut), x, y + h * share, w, h * (1 - share));
    }
  };
  split(present.map((i) => ({ key: i.key, value: Math.max(i.value, floor) })), 0, 0, 100, 100);
  return out;
}

/** The screen holding the record behind a node. A tag has none: it is a search. */
export function recordHref(node: MindNode, mind: MindState): string | null {
  switch (node.kind) {
    case 'tag':
      return null;
    case 'note':
      return node.refId ? href('notes', node.refId) : href('notes');
    case 'thought': {
      const edge = mind.edges.find((e) => e.source === node.id && e.kind === 'adds');
      const note = mind.nodes.find((n) => n.id === edge?.target);
      return note?.refId ? href('notes', note.refId) : href('notes');
    }
    case 'card':
      return node.refId ? href('notes', 'card', node.refId) : href('notes', 'pc');
    case 'topic':
      return node.refId ? href('notes', 'topic', node.refId) : href('notes');
    case 'person':
      return node.refId ? href('network', 'person', node.refId) : href('network');
    case 'task':
      return node.refId ? href('focus', 'task', node.refId) : href('focus');
    case 'project':
      return href('focus');
    default:
      return href(node.region);
  }
}
