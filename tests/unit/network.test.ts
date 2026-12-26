import { describe, expect, it } from 'vitest';
import { buildGraph, byRing, dotBox, isFriction, labelBox, matches, overlaps, radiusOf, RING_LEVEL, visibleIds } from '../../src/regions/network/model';
import { seed } from './helpers';

const data = seed();
const person = (id: string) => data.people.find((p) => p.id === id)!;

describe('network graph', () => {
  const graph = buildGraph(data);

  it('puts you in the middle and everyone else on their ring', () => {
    expect(graph.nodes).toHaveLength(data.people.length);
    for (const node of graph.nodes) expect(Math.abs(Math.hypot(node.x, node.y) - radiusOf(RING_LEVEL[node.ring]))).toBeLessThan(1);
    expect(graph.nodes.find((n) => n.id === 'me')).toMatchObject({ x: 0, y: 0 });
  });

  it('keeps the sample people apart enough to tap', () => {
    for (const a of graph.nodes) for (const b of graph.nodes) if (a.id < b.id) expect(Math.hypot(a.x - b.x, a.y - b.y), `${a.id} and ${b.id}`).toBeGreaterThanOrEqual(30);
  });

  it('keeps every 3D name off the other names and dots in the opening view', () => {
    for (const { nodes } of [graph, buildGraph(data, visibleIds(data, 'blood'))]) {
      for (const a of nodes) {
        for (const b of nodes) {
          if (a === b) continue;
          expect(overlaps(labelBox(a), labelBox(b)), `${a.id} name on ${b.id} name`).toBe(false);
          expect(overlaps(labelBox(a), dotBox(b)), `${a.id} name on ${b.id} dot`).toBe(false);
        }
      }
    }
    // Some name has to go over its dot, so the check above is not passing by luck of the layout.
    expect(graph.nodes.some((n) => n.above)).toBe(true);
  });

  it('draws one spoke per person, friction ones marked, and no pair twice', () => {
    const spokes = graph.links.filter((l) => l.ring !== 'other');
    expect(spokes).toHaveLength(data.people.length - 1);
    expect(spokes.filter((l) => l.ring !== 'other' && isFriction(l.ring)).map((l) => l.target)).toEqual(['ivan', 'jo']);
    const pairs = graph.links.map((l) => [l.source, l.target].sort().join('|'));
    expect(new Set(pairs).size).toBe(pairs.length);
  });

  it('narrows to blood relations, leaving partners out unless related', () => {
    const ids = visibleIds(data, 'blood');
    expect([...ids].sort()).toEqual(['lia', 'lola', 'mara', 'me', 'nilo']);
    const blood = buildGraph(data, ids);
    expect(blood.nodes).toHaveLength(5);
    expect(blood.links.every((l) => ids.has(l.source) && ids.has(l.target))).toBe(true);
  });

  it('searches names, handles, groups and rings', () => {
    expect(matches(person('ana'), 'EXAMPLE')).toBe(true);
    expect(matches(person('ana'), '@ana')).toBe(true);
    expect(matches(person('eli'), 'bjj partner')).toBe(true);
    expect(matches(person('ben'), 'kawing')).toBe(true);
    expect(matches(person('ben'), 'zzz')).toBe(false);
    expect(matches(person('jo'), '  ')).toBe(true);
  });

  it('lists rings nearest first and leaves empty ones out', () => {
    expect(byRing(data.people).map((g) => g.ring)).toEqual(['self', 'family', 'best_friend', 'friend', 'bjj_partner', 'colleague', 'acquaintance', 'tension', 'enemy']);
    expect(byRing([person('jo'), person('me')]).map((g) => g.ring)).toEqual(['self', 'enemy']);
  });
});
