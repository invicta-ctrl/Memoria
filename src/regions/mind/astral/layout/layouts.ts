import { degree, neighbors, PEOPLE, UNSORTED, type Graph } from '../data/graph';
import { gauss, rng } from '../data/rng';
import { areas } from './areas';
import { branches } from './branches';
import { clusters } from './clusters';
import { curvePoint, linkSeed, type Bend, type Vec3 } from './curve';
import type { Particles } from './particles';
import { timeline } from './timeline';

export type LayoutKind = 'galaxies' | 'brain' | 'planet' | 'spiral' | 'tree' | 'timeline' | 'areas' | 'branches' | 'clusters-month' | 'clusters-group' | 'clusters-author';
/** The arrangements that are charts: flat, seen head on, with names along their edges and no threads. */
export const CHARTS: ReadonlySet<LayoutKind> = new Set(['timeline', 'areas', 'branches', 'clusters-month', 'clusters-group', 'clusters-author']);
/** A name along the edge of a chart, at a spot on it. */
export interface Mark { id: string; x: number; y: number; text: string }
/** Share of the dust that makes up the galaxy cores. */
export const CORE_SHARE = 0.4;

export interface Layout {
  notes: Float32Array;
  dust: Float32Array;
  anchors: Float32Array; // where each group's name sits
  bend: Bend;
  halfHeight: number; // half extents to fit on screen
  halfWidth: number;
  halfDepth: number; // how far it comes toward the camera as it turns
  chart?: boolean; // places follow the data alone
  marks?: Mark[];
  /** Where a chart writes the names of groups: ending at their spot, over it, or nowhere. */
  names?: 'beside' | 'over' | 'none';
}

const TAU = Math.PI * 2;
const GOLD = Math.PI * (3 - Math.sqrt(5));
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const at = (arr: Float32Array, i: number): Vec3 => [arr[i * 3]!, arr[i * 3 + 1]!, arr[i * 3 + 2]!];
const set = (arr: Float32Array, i: number, v: Vec3) => arr.set(v, i * 3);
const gOf = (p: Particles, i: number): Vec3 => [p.g[i * 3]!, p.g[i * 3 + 1]!, p.g[i * 3 + 2]!];

/**
 * Notes gather round the best-linked note near them, so clumps follow the links themselves and need
 * nothing but the map records. The offset comes from that note's index, so it holds as pages arrive.
 */
function clumpOffsets(graph: Graph, seed: number): Vec3[] {
  const { groupOf } = graph;
  const anchor = Int32Array.from(groupOf, (g, i) => {
    let best = i;
    for (const j of neighbors(graph, i)) {
      const more = degree(graph, j) - degree(graph, best);
      if (groupOf[j] === g && (more > 0 || (more === 0 && j < best))) best = j;
    }
    return best;
  });
  const memo = new Map<number, Vec3>();
  return Array.from(groupOf, (g, i) => {
    const top = anchor[anchor[i]!]!;
    // a note on its own is dealt into one of a few loose clumps
    const key = top === i && anchor[i] === i && !degree(graph, i) ? -1 - (g * 14 + (i % 14)) : top;
    let v = memo.get(key);
    if (!v) {
      const r = rng(seed ^ Math.imul(key, 2654435761));
      memo.set(key, (v = [gauss(r), gauss(r), gauss(r)]));
    }
    return v;
  });
}

function blank(graph: Graph, p: Particles, bend: Bend): Layout {
  return { notes: new Float32Array(graph.groupOf.length * 3), dust: new Float32Array(p.count * 3), anchors: new Float32Array(graph.counts.length * 3), bend, halfHeight: 100, halfWidth: 100, halfDepth: 0 };
}

/** Frame the shape by where almost all notes are, so one stray does not shrink the picture. */
function fit(layout: Layout): Layout {
  const spread = (axis: number) => {
    const v: number[] = [];
    for (let i = axis; i < layout.notes.length; i += 3) v.push(Math.abs(layout.notes[i]!));
    v.sort((a, b) => a - b);
    return v[Math.floor(v.length * 0.985)] || 100;
  };
  layout.halfWidth = spread(0);
  layout.halfHeight = spread(1);
  layout.halfDepth = spread(2);
  return layout;
}

function centroidAnchors(graph: Graph, layout: Layout) {
  const sum = graph.counts.map((): Vec3 => [0, 0, 0]);
  graph.groupOf.forEach((f, i) => (sum[f] = add(sum[f]!, at(layout.notes, i))));
  sum.forEach((s, f) => set(layout.anchors, f, add([0, 0, 0], s, 1 / Math.max(1, graph.counts[f]!))));
}

// Places in a wide, loose cluster, the roomiest first: the largest group takes the first.
const SLOTS: Vec3[] = [[28, 36, -12], [46, -48, 20], [-58, 32, 8], [100, 8, -16], [-18, -8, 28], [-102, -4, -20], [-62, -52, 10], [104, -50, 6], [-6, -68, -18], [52, -4, -30], [-92, 58, 18], [108, 56, -6]];
/** Notes in no group drift by themselves, apart from the cluster. */
const UNSORTED_SLOT: Vec3 = [-130, -60, -10];
/** And people stand together at the top, over all of it. */
const PEOPLE_SLOT: Vec3 = [-14, 84, 6];

/** A stable number for a group, so its shape does not change as records arrive. */
const hash = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

function galaxies(graph: Graph, p: Particles): Layout {
  const out = blank(graph, p, { x: 0, y: 0, z: 0, pull: 0.1, wiggle: 0.12, curl: 0 });
  const total = graph.groupOf.length || 1;
  const loose = graph.groups.findIndex((g) => g.id === UNSORTED);
  const people = graph.groups.findIndex((g) => g.id === PEOPLE);
  const ranked = graph.counts.map((_, g) => g).filter((g) => g !== loose && g !== people).sort((a, b) => graph.counts[b]! - graph.counts[a]! || a - b);
  const many = ranked.length > SLOTS.length;
  const galaxies = graph.counts.map((count, f) => {
    const rank = ranked.indexOf(f);
    const r = rng(hash(graph.groups[f]!.id));
    // more groups than places: a golden-angle disc
    const ring = Math.sqrt((rank + 0.5) / Math.max(1, ranked.length));
    const center: Vec3 = f === loose ? UNSORTED_SLOT : f === people ? PEOPLE_SLOT : many ? [Math.cos(GOLD * rank) * ring * 170, Math.sin(GOLD * rank) * ring * 108, Math.sin(rank * 7) * 28] : SLOTS[rank]!;
    // size by share of the vault, so the picture holds its size at any note count
    const radius = (7 + 0.56 * Math.pow((count / total) * 1500, 0.75)) * (many ? Math.sqrt(12 / ranked.length) + 0.25 : 1);
    const long = rank === 0 ? 1.55 : 0.95 + r() * r() * 1.1;
    const stretch: Vec3 = [long, rank === 0 ? 0.66 : 0.55 + r() * 0.5, 0.45 + r() * 0.35];
    const tilt = rank === 0 ? -0.42 : (r() - 0.5) * 2.4;
    const twist = (r() < 0.5 ? 1 : -1) * (0.15 + r() * 1.5);
    // some galaxies trail a tail
    const tail = r() < 0.45 ? r() * TAU : null;
    return { center, radius, stretch, tilt, twist, tail };
  });
  // squash, tilt and a spiral twist
  const place = (f: number, v: Vec3): Vec3 => {
    const g = galaxies[f]!;
    const x = v[0] * g.stretch[0], y = v[1] * g.stretch[1], z = v[2] * g.stretch[2];
    const a = g.tilt + g.twist * (Math.hypot(x, y) / g.radius) * 0.55;
    return add(g.center, [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z]);
  };
  const r = rng(23);
  const clumps = clumpOffsets(graph, 29);
  const local: Vec3[] = [];
  graph.groupOf.forEach((f, i) => {
    const { radius: R, tail } = galaxies[f]!;
    const g: Vec3 = [gauss(r), gauss(r), gauss(r)];
    let v: Vec3 = add(add([0, 0, 0], clumps[i]!, R * 0.44), g, R * 0.2);
    const roll = r();
    if (roll < 0.18) v = add([0, 0, 0], unit(g), R * (0.85 + r() * r() * 0.8));
    else if (tail !== null && roll < 0.3) {
      const t = r();
      v = add([Math.cos(tail + t * 1.6) * R * (0.6 + t), Math.sin(tail + t * 1.6) * R * (0.6 + t), 0], g, R * 0.08);
    }
    local[i] = v;
    set(out.notes, i, place(f, v));
  });
  for (let i = 0; i < p.count; i++) {
    const f = p.group[i]!, n = p.note[i]!, R = galaxies[f]!.radius;
    const kind = p.u[i * 4]!, t = p.u[i * 4 + 1]!, g = gOf(p, i);
    let v: Vec3;
    if (kind < CORE_SHARE) v = add([0, 0, 0], g, R * (t < 0.55 ? 0.14 : 0.27));
    else if (kind < 0.66) v = add(add([0, 0, 0], clumps[n]!, R * 0.4), g, R * 0.1);
    else if (kind < 0.9) v = add(add([0, 0, 0], local[n]!, t * t * 0.4 + t * 0.6), g, 0.4 + (1 - t) * R * 0.07);
    else v = add([0, 0, 0], g, R * 0.5);
    set(out.dust, i, place(f, v));
  }
  // names sit above each galaxy, clear of its core
  galaxies.forEach((g, f) => set(out.anchors, f, add(g.center, [0, g.radius * Math.max(0.72, g.stretch[1]) + 5, 0])));
  return fit(out);
}

// A brain seen from its side: x front(+)/back, y up, z left/right. The side contour is a list of
// radii by angle (0 = front, 90 = top, 180 = back), then thickened; a striped lobe and a stem hang below.
const CONTOUR: [number, number][] = [[0, 104], [20, 104], [42, 96], [65, 84], [90, 80], [115, 85], [140, 97], [160, 108], [178, 110], [196, 100], [210, 78], [228, 50], [255, 36], [282, 42], [298, 68], [312, 86], [325, 84], [335, 66], [345, 86], [360, 104]];
const MID_Y = 6;
const THICK = 46;

function radiusAt(deg: number): number {
  const a = ((deg % 360) + 360) % 360;
  let i = 0;
  while (CONTOUR[i + 1]![0] < a) i++;
  const [a0, r0] = CONTOUR[i]!, [a1, r1] = CONTOUR[i + 1]!;
  const t = (a - a0) / (a1 - a0);
  return r0 + (r1 - r0) * t * t * (3 - 2 * t);
}

/** d is a direction on the unit sphere, depth 0..1 how far out: a point of the brain. */
function inBrain(d: Vec3, depth: number): Vec3 {
  const deg = (Math.atan2(d[1], d[0]) * 180) / Math.PI;
  const flat = Math.hypot(d[0], d[1]);
  // gentle, fine irregularity in the edge; the big shape comes from the contour
  const edge = radiusAt(deg) * (1 + 0.018 * Math.sin((deg * Math.PI) / 9) + 0.012 * Math.sin((deg * Math.PI) / 4.3 + d[2] * 5));
  const x = d[0] === 0 && d[1] === 0 ? 0 : (d[0] / flat) * flat * edge * depth;
  const y = d[0] === 0 && d[1] === 0 ? 0 : (d[1] / flat) * flat * edge * depth;
  return [x, y + MID_Y, d[2] * THICK * depth * (1 - 0.18 * Math.max(0, d[0]))];
}

/** Dark creases that make the side read as a brain: the long side fissure and the central one. */
const FISSURES: [number, number][][] = [
  [[88, -26], [62, -20], [34, -12], [6, -2], [-24, 8], [-46, 20]],
  [[6, 88], [12, 66], [2, 48], [18, 28], [16, 8]],
  [[-48, 82], [-44, 60], [-62, 44], [-58, 24]],
];
function nearFissure(x: number, y: number): boolean {
  return FISSURES.some((line) =>
    line.slice(1).some(([bx, by], k) => {
      const [ax, ay] = line[k]!;
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
      return Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t) < 3.4;
    }),
  );
}

/** Near zero along winding lines: dust gathered there draws the folds of the surface. */
const groove = (d: Vec3) => Math.sin(d[0] * 10 + 2.7 * Math.sin(d[1] * 7 + d[2] * 4)) + Math.sin(d[1] * 11 - 2.3 * Math.sin(d[0] * 6 - d[2] * 3));

function brain(graph: Graph, p: Particles): Layout {
  const bend: Bend = { x: -6, y: 4, z: 0, pull: 0.12, wiggle: 0.1, curl: 8.5 };
  const out = blank(graph, p, bend);
  const r = rng(31);
  const groups = graph.counts.length;
  // each group holds one region, placed evenly over the sphere of directions
  const regions = graph.counts.map((_, f) => {
    const x = 1 - (2 * (f + 0.5)) / Math.max(1, groups);
    const ring = Math.sqrt(1 - x * x);
    const a = GOLD * f;
    return unit([x, Math.sin(a) * ring, Math.cos(a) * ring * 0.8]);
  });
  const clumps = clumpOffsets(graph, 37);
  const reach = graph.counts.map((count) => Math.max(0.8, Math.min(2.1, Math.sqrt((count * groups) / Math.max(1, graph.groupOf.length)))));
  graph.groupOf.forEach((f, i) => {
    const g: Vec3 = [gauss(r), gauss(r), gauss(r)];
    const d = unit(add(add(regions[f]!, clumps[i]!, 0.3 * reach[f]!), g, 0.2 * reach[f]!));
    // most notes sit in the outer layer
    set(out.notes, i, inBrain(d, 1 - 0.6 * Math.pow(r(), 1.8)));
  });
  const more = rng(33);
  const scatter = (dir: Vec3, spread: number, g: Vec3): Vec3 => unit(add(dir, g, spread));
  for (let i = 0; i < p.count; i++) {
    const f = p.group[i]!, l = p.link[i]!, kind = p.u[i * 4]!, t = p.u[i * 4 + 1]!, s = p.u[i * 4 + 2]!, g = gOf(p, i);
    const dir = regions[f]!;
    if (kind < 0.44 && l >= 0) {
      // strands: dust strung along the links, loose enough to fray
      const q = curvePoint(out.notes, graph.linkA[l]! * 3, out.notes, graph.linkB[l]! * 3, linkSeed(l), t, bend);
      set(out.dust, i, add(q, g, 0.3 + s * s * 1.6));
    } else if (kind < 0.9) {
      let d = scatter(dir, 0.75 * reach[f]!, g);
      let q = inBrain(d, 0.95 + s * 0.06);
      // gather on the folds and keep the fissures dark
      for (let k = 0; k < 10 && (Math.abs(groove(d)) > 0.24 || nearFissure(q[0], q[1] - MID_Y + MID_Y)); k++) {
        d = scatter(dir, 0.75 * reach[f]!, [gauss(more), gauss(more), gauss(more)]);
        q = inBrain(d, 0.95 + s * 0.06);
      }
      set(out.dust, i, q);
    } else if (kind < 0.955) {
      const d = unit(g);
      const k = 0.7 + 0.3 * s;
      // the small lobe under the back, in thin level stripes
      const y = Math.round((d[1] * k * 20) / 3.6) * 3.6;
      set(out.dust, i, [-60 + d[0] * k * 32, -34 + y + d[0] * 5 + (t - 0.5) * 0.8, d[2] * k * 34]);
    } else {
      // the stem: short, thinning and fading away (fewer and finer toward the end)
      const u = 1 - Math.sqrt(1 - t);
      const q = mix(mix([-20, -30, 0], [-34, -50, 0], u), mix([-34, -50, 0], [-30, -78, 0], u), u);
      set(out.dust, i, add(q, g, 3.8 * (1 - u) + 0.3));
    }
  }
  centroidAnchors(graph, out);
  out.halfWidth = 114;
  out.halfHeight = 92;
  out.halfDepth = THICK;
  return out;
}

const PLANET = 96;

function planet(graph: Graph, p: Particles): Layout {
  const out = blank(graph, p, { x: 0, y: 0, z: 0, pull: -0.35, wiggle: 0.02, curl: 0 });
  const r = rng(41);
  const groups = graph.counts.length;
  const total = graph.groupOf.length || 1;
  const caps = graph.counts.map((count, f) => {
    const y = 1 - (2 * (f + 0.5)) / groups;
    const ring = Math.sqrt(1 - y * y);
    const c: Vec3 = [Math.cos(GOLD * f) * ring, y, Math.sin(GOLD * f) * ring];
    const e1 = unit([-c[2], 0, c[0]]);
    const e2: Vec3 = [c[1] * e1[2] - c[2] * e1[1], c[2] * e1[0] - c[0] * e1[2], c[0] * e1[1] - c[1] * e1[0]];
    return { c, e1, e2, angle: Math.acos(Math.max(-1, 1 - 1.55 * (count / total))) };
  });
  const onCap = (f: number, spread: number, a: number, radius: number): Vec3 => {
    const { c, e1, e2, angle } = caps[f]!;
    const th = angle * spread;
    const k = Math.sin(th);
    return add(add(add([0, 0, 0], c, Math.cos(th) * radius), e1, Math.cos(a) * k * radius), e2, Math.sin(a) * k * radius);
  };
  graph.groupOf.forEach((f, i) => set(out.notes, i, onCap(f, Math.sqrt(r()), r() * TAU, PLANET + 1 + Math.abs(gauss(r)) * 1.8)));
  for (let i = 0; i < p.count; i++) {
    const f = p.group[i]!, kind = p.u[i * 4]!, g = gOf(p, i);
    const s = p.u[i * 4 + 1]!, a = p.u[i * 4 + 2]! * TAU;
    let q: Vec3;
    if (kind < 0.72) q = onCap(f, Math.sqrt(s), a, PLANET + g[0] * 0.8);
    else if (kind < 0.86) q = onCap(f, 0.93 + s * 0.09, a, PLANET + g[0] * 0.7);
    else q = add([0, 0, 0], unit(g), PLANET * (0.98 + s * s * 0.22));
    set(out.dust, i, q);
  }
  caps.forEach((cap, f) => set(out.anchors, f, add([0, 0, 0], cap.c, PLANET + 8)));
  out.halfWidth = out.halfHeight = out.halfDepth = PLANET * 1.08;
  return out;
}

const TURNS = 9;

function spiral(graph: Graph, p: Particles): Layout {
  const out = blank(graph, p, { x: 0, y: 0, z: 0, pull: 0.55, wiggle: 0.03, curl: 0 });
  const n = graph.groupOf.length;
  const order = graph.notes.map((_, i) => i).sort((a, b) => graph.notes[a]!.date - graph.notes[b]!.date);
  const when = new Float32Array(n);
  order.forEach((note, rank) => (when[note] = rank / Math.max(1, n - 1)));
  const groups = graph.counts.length;
  const mid = (groups - 1) / 2;
  const step = Math.min(1.5, 18 / groups);
  const onSpiral = (u: number, f: number): Vec3 => {
    const a = u * TURNS * TAU;
    const radius = 24 + 72 * u + (f - mid) * step;
    return [Math.cos(a) * radius, -108 + 216 * u + (f - mid) * step * 0.5, Math.sin(a) * radius];
  };
  const r = rng(43);
  graph.groupOf.forEach((f, i) => set(out.notes, i, add(onSpiral(when[i]!, f), [gauss(r), gauss(r), gauss(r)], 1.1)));
  for (let i = 0; i < p.count; i++) {
    const f = p.group[i]!, kind = p.u[i * 4]!, t = p.u[i * 4 + 1]!, g = gOf(p, i);
    if (kind < 0.93) set(out.dust, i, add(onSpiral(Math.min(1, Math.max(0, when[p.note[i]!]! + (t - 0.5) * 0.045)), f), g, 1.15));
    else set(out.dust, i, [g[0] * (2 + 8 * t), -112 + 224 * t, g[2] * (2 + 8 * t)]);
  }
  // names run down the outside of the funnel
  graph.counts.forEach((_, f) => set(out.anchors, f, onSpiral((f + 0.5) / groups, f)));
  return fit(out);
}

const ROOT: Vec3 = [0, -112, 0];
const FORK: Vec3 = [0, -42, 0];

function tree(graph: Graph, p: Particles): Layout {
  const out = blank(graph, p, { x: 0, y: -20, z: 0, pull: 0.5, wiggle: 0.05, curl: 0 });
  const r = rng(47);
  const groups = graph.counts.length;
  const crowns = graph.counts.map((_, f): Vec3 => {
    const k = (f + 0.5) / groups;
    const ring = Math.sqrt(k) * 108;
    return [Math.cos(GOLD * f) * ring, 86 - k * 80 + (r() - 0.5) * 16, Math.sin(GOLD * f) * ring * 0.8];
  });
  const branch = (f: number, t: number): Vec3 => {
    const c: Vec3 = [crowns[f]![0] * 0.08, crowns[f]![1] * 0.55 - 14, crowns[f]![2] * 0.08];
    return mix(mix(FORK, c, t), mix(c, crowns[f]!, t), t);
  };
  const clumps = clumpOffsets(graph, 53);
  const twig: Vec3[] = [];
  graph.groupOf.forEach((f, i) => {
    twig[i] = add(crowns[f]!, clumps[i]!, 10.5);
    set(out.notes, i, add(twig[i]!, [gauss(r), gauss(r), gauss(r)], 4.6));
  });
  for (let i = 0; i < p.count; i++) {
    const f = p.group[i]!, n = p.note[i]!, kind = p.u[i * 4]!, t = p.u[i * 4 + 1]!, g = gOf(p, i);
    let q: Vec3;
    if (kind < 0.07) {
      const a = p.u[i * 4 + 2]! * TAU + t * 5;
      const wide = 7.5 - 4.5 * t + 16 * Math.pow(1 - t, 7);
      q = add(add(mix(ROOT, FORK, t), [Math.cos(a) * wide, 0, Math.sin(a) * wide]), g, 0.5);
    } else if (kind < 0.24) q = add(branch(f, t), g, 0.5 + (1 - t) * 2.2);
    else if (kind < 0.42) q = add(mix(branch(f, 0.82), twig[n]!, t), g, 0.55);
    else if (kind < 0.58) q = add(mix(twig[n]!, at(out.notes, n), t), g, 0.35);
    else q = add(at(out.notes, n), g, 2.4);
    set(out.dust, i, q);
  }
  crowns.forEach((c, f) => set(out.anchors, f, add(c, [0, 17, 0])));
  fit(out);
  out.halfHeight = 114;
  return out;
}

const BUILD: Record<LayoutKind, (graph: Graph, p: Particles) => Layout> = {
  galaxies, brain, planet, spiral, tree, timeline, areas, branches,
  'clusters-month': (graph, p) => clusters(graph, p, 'month'),
  'clusters-group': (graph, p) => clusters(graph, p, 'group'),
  'clusters-author': (graph, p) => clusters(graph, p, 'author'),
};
export const LAYOUT_KINDS = Object.keys(BUILD) as LayoutKind[];
export const buildLayout = (kind: LayoutKind, graph: Graph, particles: Particles): Layout => BUILD[kind](graph, particles);
