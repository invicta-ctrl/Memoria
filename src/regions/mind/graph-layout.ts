// Where the graph's dots sit: a small hand-written force layout. Pure and deterministic, no DOM.
import type { MindEdge, MindNode } from '../../core/types';
import { hash } from './logic';

export interface Point { x: number; y: number }

export interface Sim {
  /** Graph units, centred on 0,0; mutated in place. */
  points: Map<string, Point>;
  /** One step; false once settled. */
  tick(): boolean;
  /** Runs to rest at once, for reduced motion and tests. */
  settle(): void;
  /** Holds a dragged node at a place; null lets go. Wakes the sim. */
  pin(id: string, at: Point | null): void;
}

/** A dot's radius in graph units. The layout keeps dots this far apart, so draw them with it. */
export const nodeRadius = (links: number): number => Math.min(14, 4 + 1.8 * Math.sqrt(links));

export function linkCounts(edges: MindEdge[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { source, target } of edges) {
    counts.set(source, (counts.get(source) ?? 0) + 1);
    counts.set(target, (counts.get(target) ?? 0) + 1);
  }
  return counts;
}

/** The node, its neighbours and, at depth 2, theirs. */
export function neighbours(edges: MindEdge[], id: string, depth: 1 | 2 = 1): Set<string> {
  const out = new Set([id]);
  for (let step = 0; step < depth; step += 1) {
    const from = new Set(out);
    for (const { source, target } of edges) {
      if (from.has(source)) out.add(target);
      if (from.has(target)) out.add(source);
    }
  }
  return out;
}

const LINK = 36; // resting length of a link
const CHARGE = 80; // how hard every pair pushes apart
const ROOM = 22; // space kept around a group that no link joins to the others
const GRAVITY = 0.06; // pull of linked nodes to the centre
const GAP = 2; // least space between two dots
const COOL = 0.96; // heat kept after each tick
const REST = 0.005; // heat at which the sim stops: about 130 ticks from the start
const SHOWN = 0.05; // hotter ticks run unseen, so what is left to watch is under a second
const WAKE = 0.2; // heat after a drag

/** `shape` is the map's width over its height: the graph settles wider or taller to suit it. */
export function createSim(nodes: MindNode[], edges: MindEdge[], previous?: Map<string, Point>, shape = 1): Sim {
  const count = nodes.length;
  const index = new Map(nodes.map((n, i) => [n.id, i]));
  const links = edges.flatMap((e) => {
    const a = index.get(e.source);
    const b = index.get(e.target);
    return a === undefined || b === undefined || a === b ? [] : [[a, b] as const];
  });
  const degree = new Array<number>(count).fill(0);
  for (const [a, b] of links) {
    degree[a]! += 1;
    degree[b]! += 1;
  }
  const loose = degree.filter((d) => d === 0).length;
  // Nodes that links join, directly or not, share a group.
  const group = nodes.map((_, i) => i);
  const groupOf = (i: number): number => {
    while (group[i] !== i) i = group[i] = group[group[i]!]!;
    return i;
  };
  for (const [a, b] of links) group[groupOf(a)] = groupOf(b);
  nodes.forEach((_, i) => (group[i] = groupOf(i)));
  const members = [...new Set(group)].map((g) => group.flatMap((of, i) => (of === g ? [i] : []))).filter((of) => of.length > 1);
  // The pull to the centre is weaker along the longer side.
  const stretch = Math.min(2.5, Math.max(0.4, shape));
  const wide = Math.sqrt(stretch);
  const radius = Float64Array.from(degree, nodeRadius);
  const x = new Float64Array(count);
  const y = new Float64Array(count);
  const vx = new Float64Array(count);
  const vy = new Float64Array(count);
  const known = new Uint8Array(count);
  const pinned = new Uint8Array(count);
  const placed = new Uint8Array(count);

  /** How far out a dot is, on an oval of the map's shape. */
  const out = (i: number) => Math.hypot(x[i]! / wide, y[i]! * wide);
  /** The ring the unlinked nodes rest on: outside every linked node, and long enough to hold them. */
  const ringRadius = () => {
    let far = 0;
    for (let i = 0; i < count; i += 1) if (degree[i] && placed[i]) far = Math.max(far, out(i));
    return Math.max(far + 45, (loose * 20) / (2 * Math.PI));
  };
  const put = (i: number, cx: number, cy: number, distance: number) => {
    const angle = hash(nodes[i]!.id, 1) * 2 * Math.PI;
    x[i] = cx + distance * Math.cos(angle);
    y[i] = cy + distance * Math.sin(angle);
    placed[i] = 1;
  };

  nodes.forEach((node, i) => {
    const at = previous?.get(node.id);
    if (!at) return;
    x[i] = at.x;
    y[i] = at.y;
    known[i] = placed[i] = 1;
  });
  const kept = known.reduce((sum, k) => sum + k, 0);
  // New nodes start beside a neighbour that already has a place, then theirs beside them.
  if (kept) {
    for (let grew = true; grew; ) {
      grew = false;
      for (const [a, b] of links) {
        if (placed[a] === placed[b]) continue;
        const [from, to] = placed[a] ? [a, b] : [b, a];
        put(to, x[from]!, y[from]!, LINK);
        grew = true;
      }
    }
  }
  const spread = 18 * Math.sqrt(count) + 20;
  for (let i = 0; i < count; i += 1) if (!placed[i] && degree[i]) put(i, 0, 0, spread * Math.sqrt(hash(nodes[i]!.id, 2)));
  const start = ringRadius();
  for (let i = 0; i < count; i += 1) {
    if (placed[i]) continue;
    put(i, 0, 0, start);
    x[i]! *= wide;
    y[i]! /= wide;
  }

  // Known nodes hold still while new ones find room, until something is dragged.
  let frozen = kept > 0;
  let heat = kept < count ? (kept ? 0.3 : 1) : 0;
  const fixed = (i: number) => pinned[i] === 1 || (frozen && known[i] === 1);

  // shortcut: every pair is compared, fine to about 500 nodes; past about 1000 use a grid or quadtree.
  const collide = () => {
    let overlapped = false;
    for (let i = 0; i < count; i += 1) {
      for (let j = i + 1; j < count; j += 1) {
        const min = radius[i]! + radius[j]! + GAP;
        let dx = x[j]! - x[i]!;
        if (dx >= min || dx <= -min) continue;
        let dy = y[j]! - y[i]!;
        let d2 = dx * dx + dy * dy;
        if (d2 >= min * min) continue;
        const a = fixed(i) ? 0 : 1;
        const b = fixed(j) ? 0 : 1;
        if (!a && !b) continue;
        if (d2 === 0) {
          dx = 0.1 * Math.cos(j);
          dy = 0.1 * Math.sin(j);
          d2 = 0.01;
        }
        const d = Math.sqrt(d2);
        const push = (min - d) / d / (a + b);
        x[i]! -= dx * push * a;
        y[i]! -= dy * push * a;
        x[j]! += dx * push * b;
        y[j]! += dy * push * b;
        if (min - d > GAP / 2) overlapped = true;
      }
    }
    return overlapped;
  };

  /** Moves groups whose boxes meet apart, along the side with more room for it. True while any still meet. */
  const separate = () => {
    const boxes = members.map((of) => {
      const xs = of.map((i) => x[i]!);
      const ys = of.map((i) => y[i]!);
      return { of, held: of.some(fixed), left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
    });
    let met = false;
    const shift = (box: (typeof boxes)[number], dx: number, dy: number) => {
      for (const i of box.of) {
        x[i]! += dx;
        y[i]! += dy;
      }
      box.left += dx;
      box.right += dx;
      box.top += dy;
      box.bottom += dy;
    };
    boxes.forEach((a, n) => {
      for (const b of boxes.slice(n + 1)) {
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left) + ROOM;
        const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) + ROOM;
        if (ox <= 0.5 || oy <= 0.5 || (a.held && b.held)) continue;
        met = true;
        const share = a.held ? 0 : b.held ? 1 : b.of.length / (a.of.length + b.of.length);
        // Side by side or stacked, whichever leaves the two together larger once fitted to the map.
        const across = [a.right - a.left, b.right - b.left] as const;
        const down = [a.bottom - a.top, b.bottom - b.top] as const;
        const beside = Math.max((across[0] + across[1] + ROOM) / stretch, ...down);
        const stacked = Math.max(Math.max(...across) / stretch, down[0] + down[1] + ROOM);
        if (beside < stacked) {
          const by = ox / 2 * (a.left + a.right <= b.left + b.right ? 1 : -1);
          shift(a, -by * share, 0);
          shift(b, by * (1 - share), 0);
        } else {
          const by = oy / 2 * (a.top + a.bottom <= b.top + b.bottom ? 1 : -1);
          shift(a, 0, -by * share);
          shift(b, 0, by * (1 - share));
        }
      }
    });
    return met;
  };

  const step = () => {
    heat *= COOL;
    for (let i = 0; i < count; i += 1) {
      for (let j = i + 1; j < count; j += 1) {
        // Groups keep apart as whole boxes, below: pushing dot by dot leaves them far from each other.
        if (group[i] !== group[j]) continue;
        const dx = x[j]! - x[i]!;
        const dy = y[j]! - y[i]!;
        const d2 = dx * dx + dy * dy;
        const force = (CHARGE * heat) / (d2 < 100 ? 100 : d2);
        vx[i]! -= dx * force;
        vy[i]! -= dy * force;
        vx[j]! += dx * force;
        vy[j]! += dy * force;
      }
    }
    for (const [a, b] of links) {
      const dx = x[b]! + vx[b]! - x[a]! - vx[a]!;
      const dy = y[b]! + vy[b]! - y[a]! - vy[a]!;
      const length = Math.hypot(dx, dy) || 1;
      // A spring is soft where a node has many links, and the node with fewer moves more.
      const pull = (((length - LINK) / length) * heat) / Math.min(degree[a]!, degree[b]!);
      const share = degree[a]! / (degree[a]! + degree[b]!);
      vx[b]! -= dx * pull * share;
      vy[b]! -= dy * pull * share;
      vx[a]! += dx * pull * (1 - share);
      vy[a]! += dy * pull * (1 - share);
    }
    const ring = loose ? ringRadius() : 0;
    for (let i = 0; i < count; i += 1) {
      if (degree[i]) {
        vx[i]! -= ((x[i]! * GRAVITY) / wide) * heat;
        vy[i]! -= y[i]! * GRAVITY * wide * heat;
      } else {
        const d = out(i) || 1;
        const pull = (((ring - d) / d) * 0.5) * heat;
        vx[i]! += x[i]! * pull;
        vy[i]! += y[i]! * pull;
      }
      if (fixed(i)) {
        vx[i] = vy[i] = 0;
      } else {
        x[i]! += vx[i]! *= 0.6;
        y[i]! += vy[i]! *= 0.6;
      }
    }
    separate();
    collide();
    if (heat < REST) {
      heat = 0;
      vx.fill(0);
      vy.fill(0);
      for (let pass = 0; pass < 100 && collide(); pass += 1);
    }
  };

  while (heat > SHOWN) step();

  const list = nodes.map((_, i): Point => ({ x: x[i]!, y: y[i]! }));
  const write = () => list.forEach((point, i) => {
    point.x = x[i]!;
    point.y = y[i]!;
  });
  const tick = () => {
    if (!heat) return false;
    step();
    write();
    return heat > 0;
  };

  return {
    points: new Map(nodes.map((n, i) => [n.id, list[i]!])),
    tick,
    settle() {
      while (tick());
    },
    pin(id, at) {
      const i = index.get(id);
      if (i === undefined) return;
      pinned[i] = at ? 1 : 0;
      if (at) {
        x[i] = at.x;
        y[i] = at.y;
        vx[i] = vy[i] = 0;
      }
      frozen = false;
      heat = Math.max(heat, WAKE);
      write();
    },
  };
}
