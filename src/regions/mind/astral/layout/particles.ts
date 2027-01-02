import type { Graph } from '../data/graph';
import { gauss, rng } from '../data/rng';

/** Fixed identity of every dust particle, so it keeps its colour while it flows from shape to shape. */
export interface Particles {
  count: number;
  group: Uint16Array;
  note: Uint32Array;
  link: Int32Array;
  u: Float32Array; // 4 uniform draws each
  g: Float32Array; // 3 normal draws each
}

export function makeParticles(graph: Graph, count: number, seed = 11): Particles {
  const r = rng(seed);
  const n = graph.groupOf.length;
  if (!n) count = 0;
  const groupLinks: number[][] = graph.counts.map(() => []);
  graph.linkA.forEach((a, l) => groupLinks[graph.groupOf[a]!]!.push(l));
  const p: Particles = { count, group: new Uint16Array(count), note: new Uint32Array(count), link: new Int32Array(count), u: new Float32Array(count * 4), g: new Float32Array(count * 3) };
  for (let i = 0; i < count; i++) {
    // a random note: groups get dust in proportion to their size, and any prefix is an even sample
    const note = Math.floor(r() * n);
    const group = graph.groupOf[note]!;
    const links = groupLinks[group]!;
    p.note[i] = note;
    p.group[i] = group;
    p.link[i] = links.length ? links[Math.floor(r() * links.length)]! : -1;
    for (let k = 0; k < 4; k++) p.u[i * 4 + k] = r();
    for (let k = 0; k < 3; k++) p.g[i * 3 + k] = gauss(r);
  }
  return p;
}
