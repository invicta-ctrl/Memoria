import { describe, expect, it } from 'vitest';
import { createSim, linkCounts, neighbours, nodeRadius, type Point, type Sim } from '../../src/regions/mind/graph-layout';
import type { MindEdge, MindNode } from '../../src/core/types';
import { seed } from './helpers';

const { mind } = seed();
const node = (id: string): MindNode => ({ id, kind: 'note', label: id, region: 'notes', pillar: 'mind', createdAt: '2026-03-11T00:00:00.000Z' });
const edge = (source: string, target: string): MindEdge => ({ id: `${source}>${target}`, source, target, kind: 'links' });
const settled = (nodes: MindNode[], edges: MindEdge[], previous?: Map<string, Point>) => {
  const sim = createSim(nodes, edges, previous);
  sim.settle();
  return sim;
};
const apart = (sim: Sim, a: string, b: string) => Math.hypot(sim.points.get(a)!.x - sim.points.get(b)!.x, sim.points.get(a)!.y - sim.points.get(b)!.y);
const copy = (points: Map<string, Point>) => new Map([...points].map(([id, p]) => [id, { ...p }]));
const mean = (list: number[]) => list.reduce((sum, n) => sum + n, 0) / list.length;

/** How many pairs of dots sit on each other. */
function overlaps(sim: Sim, edges: MindEdge[]) {
  const counts = linkCounts(edges);
  const ids = [...sim.points.keys()];
  return ids.flatMap((a, i) => ids.slice(i + 1).filter((b) => apart(sim, a, b) < nodeRadius(counts.get(a) ?? 0) + nodeRadius(counts.get(b) ?? 0))).length;
}

describe('the graph layout', () => {
  it('is the same every time for the same data', () => {
    expect([...settled(mind.nodes, mind.edges).points]).toEqual([...settled(mind.nodes, mind.edges).points]);
  });

  it('stops within a bounded number of ticks, and shows under a second of them', () => {
    const sim = createSim(mind.nodes, mind.edges);
    let ticks = 0;
    while (sim.tick() && ticks < 500) ticks += 1;
    expect(ticks).toBeLessThanOrEqual(60);
    expect(sim.tick()).toBe(false);
  });

  it('puts linked nodes closer than unlinked ones and lets none overlap', () => {
    const sim = settled(mind.nodes, mind.edges);
    const linked: number[] = [];
    const other: number[] = [];
    mind.nodes.forEach((a, i) => {
      for (const b of mind.nodes.slice(i + 1)) {
        (neighbours(mind.edges, a.id).has(b.id) ? linked : other).push(apart(sim, a.id, b.id));
      }
    });
    expect(mean(linked)).toBeLessThan(mean(other) * 0.7);
    expect(overlaps(sim, mind.edges)).toBe(0);
  });

  it('lets no dots overlap in a crowded graph', () => {
    const nodes = Array.from({ length: 300 }, (_, i) => node(`n${i}`));
    const edges = Array.from({ length: 600 }, (_, i) => edge(`n${i % 250}`, `n${(i * 7 + 1) % 40}`));
    expect(overlaps(settled(nodes, edges), edges)).toBe(0);
  });

  it('keeps unlinked nodes in a ring around the rest', () => {
    const nodes = ['a', 'b', 'c', 'd', 'x', 'y', 'z'].map(node);
    const edges = [edge('a', 'b'), edge('b', 'c'), edge('c', 'd')];
    const sim = settled(nodes, edges);
    const out = (id: string) => Math.hypot(sim.points.get(id)!.x, sim.points.get(id)!.y);
    const inner = Math.max(...['a', 'b', 'c', 'd'].map(out));
    for (const id of ['x', 'y', 'z']) {
      expect(out(id)).toBeGreaterThan(inner);
      expect(out(id)).toBeLessThan(inner + 120);
    }
    expect(overlaps(settled(['x', 'y', 'z'].map(node), []), [])).toBe(0);
    expect(createSim([], []).tick()).toBe(false);
  });

  it('settles to the shape of the map, with groups that share no link close but apart', () => {
    const chain = (name: string, size: number) => Array.from({ length: size }, (_, i) => edge(`${name}0`, `${name}${i + 1}`));
    const edges = [...chain('a', 12), ...chain('b', 12), ...chain('c', 3)];
    const nodes = [...new Set(edges.flatMap((e) => [e.source, e.target]))].map(node);
    const box = (sim: Sim, start = '') => {
      const at = [...sim.points].filter(([id]) => id.startsWith(start)).map(([, p]) => p);
      const [left, right, top, bottom] = [Math.min(...at.map((p) => p.x)), Math.max(...at.map((p) => p.x)), Math.min(...at.map((p) => p.y)), Math.max(...at.map((p) => p.y))];
      return { left, right, top, bottom, width: right - left, height: bottom - top };
    };
    for (const shape of [0.6, 2]) {
      const sim = createSim(nodes, edges, undefined, shape);
      sim.settle();
      const all = box(sim);
      expect(all.width > all.height).toBe(shape > 1);
      const groups = ['a', 'b', 'c'].map((start) => box(sim, start));
      for (const a of groups) {
        const gaps = groups.filter((b) => b !== a).map((b) => Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom));
        expect(Math.min(...gaps)).toBeGreaterThan(10);
        expect(Math.min(...gaps)).toBeLessThan(60);
      }
    }
  });

  it('holds a pinned node where it is dragged, brings its neighbour along, and lets go', () => {
    const sim = settled([node('a'), node('b')], [edge('a', 'b')]);
    sim.pin('a', { x: 300, y: 0 });
    expect(sim.points.get('a')).toEqual({ x: 300, y: 0 });
    expect(sim.tick()).toBe(true);
    sim.settle();
    expect(sim.points.get('a')).toEqual({ x: 300, y: 0 });
    expect(apart(sim, 'a', 'b')).toBeLessThan(100);
    sim.pin('a', null);
    sim.settle();
    expect(sim.points.get('a')!.x).toBeLessThan(300);
  });

  it('keeps known places and starts a new node beside its neighbour', () => {
    const before = copy(settled(mind.nodes, mind.edges).points);
    const same = createSim(mind.nodes, mind.edges, before);
    expect(same.tick()).toBe(false);
    expect(same.points).toEqual(before);

    const anchor = mind.nodes[0]!.id;
    const edges = [...mind.edges, edge(anchor, 'new')];
    const sim = settled([...mind.nodes, node('new')], edges, before);
    for (const [id, at] of before) expect(sim.points.get(id)).toEqual(at);
    expect(apart(sim, anchor, 'new')).toBeLessThan(100);
  });
});

describe('the layout of a large graph', () => {
  // One hub with most nodes, many groups of two or three, and some with no link.
  const nodes = Array.from({ length: 2000 }, (_, i) => node(`n${i}`));
  const edges = [
    ...Array.from({ length: 1200 }, (_, i) => edge(`n${i + 1}`, i % 3 ? `n${(i % 30) + 1201}` : 'n0')),
    ...Array.from({ length: 30 }, (_, i) => edge(`n${i + 1201}`, 'n0')),
    ...Array.from({ length: 300 }, (_, i) => edge(`n${1300 + i * 2}`, `n${1301 + i * 2}`)),
  ];

  it('takes its unseen steps a few at a time, ends with no dot on another, and is the same every time', () => {
    const sim = createSim(nodes, edges);
    expect(sim.large).toBe(true);
    expect(sim.arranging()).toBe(true);
    let ticks = 0;
    while (sim.tick() && ticks < 1000) ticks += 1;
    expect(sim.arranging()).toBe(false);
    expect(ticks).toBeLessThan(250);
    expect(overlaps(sim, edges)).toBe(0);
    expect([...settled(nodes, edges).points]).toEqual([...sim.points]);
  }, 60_000);

  it('keeps known places without arranging again', () => {
    const before = copy(settled(nodes, edges).points);
    const sim = createSim(nodes, edges, before);
    expect(sim.arranging()).toBe(false);
    expect(sim.tick()).toBe(false);
    expect(sim.points).toEqual(before);
  }, 60_000);
});

describe('neighbours and link counts', () => {
  const edges = [edge('a', 'b'), edge('c', 'b'), edge('c', 'd'), edge('d', 'e')];

  it('reaches one or two links, either way round, and includes the node', () => {
    expect([...neighbours(edges, 'a')].sort()).toEqual(['a', 'b']);
    expect([...neighbours(edges, 'a', 2)].sort()).toEqual(['a', 'b', 'c']);
    expect([...neighbours(edges, 'z', 2)]).toEqual(['z']);
  });

  it('counts both ends', () => {
    expect([linkCounts(edges).get('a'), linkCounts(edges).get('b'), linkCounts(edges).get('z')]).toEqual([1, 2, undefined]);
  });
});
