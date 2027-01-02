// The groups as branches from one root in the middle, each with its notes as leaves at the end. One level, which is
// all that groups have today. Wider than high, as screens are.
import type { Graph } from '../data/graph';
import { STRAIGHT } from './chart';
import type { Layout } from './layouts';
import type { Particles } from './particles';

const WIDER = 1.6;
const FORK = 44; // from the root to where a branch opens into its leaves
const LEAVES = 60;
const EDGE = 114;
const APART = 0.05; // between two branches, in radians
const STEP = 3.4; // the most room between two leaves

export function branches(graph: Graph, p: Particles): Layout {
  const notes = new Float32Array(graph.notes.length * 3);
  const dust = new Float32Array(p.count * 3);
  const anchors = new Float32Array(graph.counts.length * 3);
  const put = (into: Float32Array, i: number, angle: number, radius: number) => {
    into[i * 3] = Math.cos(angle) * radius * WIDER;
    into[i * 3 + 1] = Math.sin(angle) * radius;
  };
  const members: number[][] = graph.counts.map(() => []);
  graph.groupOf.forEach((g, i) => members[g]!.push(i));
  const grown = members.flatMap((m, g) => (m.length ? [g] : []));
  // by the root of the number of notes, so that a small group next to a large one still has a branch to be seen
  const share = (g: number) => Math.sqrt(members[g]!.length);
  const all = grown.reduce((sum, g) => sum + share(g), 0);
  const angles = new Float32Array(graph.counts.length);
  const angleOf = new Float32Array(graph.notes.length);
  const radiusOf = new Float32Array(graph.notes.length);
  // from the top, clockwise
  let from = Math.PI / 2;
  for (const g of grown) {
    const whole = (Math.PI * 2 * share(g)) / all;
    const width = Math.max(whole * 0.5, whole - APART);
    const middle = (angles[g] = from - whole / 2);
    from -= whole;
    put(anchors, g, middle, FORK);
    const mine = members[g]!;
    const deep = EDGE - LEAVES;
    const across = width * ((LEAVES + EDGE) / 2) * 1.3;
    const columns = Math.max(1, Math.min(mine.length, Math.ceil(Math.sqrt((mine.length * across) / deep))));
    const rows = Math.ceil(mine.length / columns);
    mine.forEach((note, i) => {
      const row = Math.floor(i / columns);
      const inRow = Math.min(columns, mine.length - row * columns);
      const radius = LEAVES + (row + 0.5) * Math.min(STEP * 1.6, deep / rows);
      const step = Math.min(width / columns, STEP / radius);
      angleOf[note] = middle + ((i % columns) - (inRow - 1) / 2) * step;
      radiusOf[note] = radius;
      put(notes, note, angleOf[note]!, radius);
    });
  }
  for (let i = 0; i < p.count; i++) {
    const g = p.group[i]!, n = p.note[i]!, kind = p.u[i * 4]!, t = p.u[i * 4 + 1]!;
    let loose = 0.8;
    if (kind < 0.14) {
      // the branch: straight out of the root, thinner toward the fork
      put(dust, i, angles[g]!, t * FORK);
      loose = 1.5 - t;
    } else if (kind < 0.55) {
      // a twig to each leaf: it leaves the fork along the branch and turns to its leaf
      const turn = t * t * (3 - 2 * t);
      put(dust, i, angles[g]! + (angleOf[n]! - angles[g]!) * turn, FORK + (radiusOf[n]! - FORK) * t);
      loose = 0.12;
    } else put(dust, i, angleOf[n]!, radiusOf[n]!);
    dust[i * 3]! += p.g[i * 3]! * loose;
    dust[i * 3 + 1]! += p.g[i * 3 + 1]! * loose;
  }
  return { notes, dust, anchors, chart: true, names: 'over', bend: STRAIGHT, halfWidth: EDGE * WIDER + 4, halfHeight: EDGE + 4, halfDepth: 0 };
}
