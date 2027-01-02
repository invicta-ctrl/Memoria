// The notes as a floor plan: one area for each group, as large as its share of the notes, filled evenly by them.
import type { Graph } from '../data/graph';
import { HEIGHT, NAME, STRAIGHT, WIDTH } from './chart';
import type { Layout } from './layouts';
import type { Particles } from './particles';

export interface Rect { x0: number; y0: number; x1: number; y1: number }

const GAP = 1.6; // from an area's edge to where its light begins
/** The smallest area drawn, as a share of all, so that a group of one note can still be seen. */
const LEAST = 0.003;

/** Split a box into one rectangle for each size, largest first, as near to square as they can be (squarified). */
export function tiles(sizes: number[], box: Rect): Rect[] {
  const scale = ((box.x1 - box.x0) * (box.y1 - box.y0)) / sizes.reduce((a, b) => a + b, 0);
  const left = { ...box };
  const out: Rect[] = [];
  for (let first = 0; first < sizes.length; ) {
    const wide = left.x1 - left.x0 > left.y1 - left.y0;
    const side = wide ? left.y1 - left.y0 : left.x1 - left.x0;
    // a row lies along the shorter side: take in one more as long as the worst of them gets no longer
    const worst = (sum: number, last: number) => {
      const deep = sum / side;
      return Math.max(sizes[first]! * scale / (deep * deep), (deep * deep) / (sizes[last]! * scale));
    };
    let last = first;
    let sum = sizes[first]! * scale;
    while (last + 1 < sizes.length && worst(sum + sizes[last + 1]! * scale, last + 1) <= worst(sum, last)) sum += sizes[++last]! * scale;
    const deep = sum / side;
    let along = wide ? left.y1 : left.x0;
    for (let i = first; i <= last; i++) {
      const length = (sizes[i]! * scale) / deep;
      out.push(wide ? { x0: left.x0, x1: left.x0 + deep, y0: along - length, y1: along } : { x0: along, x1: along + length, y0: left.y1 - deep, y1: left.y1 });
      along += wide ? -length : length;
    }
    if (wide) left.x0 += deep;
    else left.y1 -= deep;
    first = last + 1;
  }
  return out;
}

export function areas(graph: Graph, p: Particles): Layout {
  const notes = new Float32Array(graph.notes.length * 3);
  const dust = new Float32Array(p.count * 3);
  const anchors = new Float32Array(graph.counts.length * 3);
  const order = graph.counts.map((_, g) => g).filter((g) => graph.counts[g]).sort((a, b) => graph.counts[b]! - graph.counts[a]! || a - b);
  const sizes = order.map((g) => Math.max(graph.counts[g]!, graph.notes.length * LEAST));
  const box = { x0: -WIDTH / 2, y0: -HEIGHT / 2, x1: WIDTH / 2, y1: HEIGHT / 2 };
  const members: number[][] = graph.counts.map(() => []);
  graph.groupOf.forEach((g, i) => members[g]!.push(i));
  const plan = new Map<number, Rect>();
  tiles(sizes, box).forEach((r, k) => {
    const g = order[k]!;
    const inner = { x0: r.x0 + GAP, y0: r.y0 + GAP, x1: r.x1 - GAP, y1: r.y1 - GAP };
    plan.set(g, inner);
    const w = inner.x1 - inner.x0;
    // the name lies along the top, inside, where there is room for it
    const head = inner.y1 - inner.y0 > NAME * 2 ? NAME : 0;
    const h = inner.y1 - inner.y0 - head;
    anchors.set([(inner.x0 + inner.x1) / 2, inner.y1 - NAME / 2, 0], g * 3);
    const mine = members[g]!;
    const columns = Math.max(1, Math.min(mine.length, Math.ceil(Math.sqrt((mine.length * w) / h))));
    const rows = Math.ceil(mine.length / columns);
    mine.forEach((note, i) => {
      notes[note * 3] = inner.x0 + ((i % columns) + 0.5) * (w / columns);
      notes[note * 3 + 1] = inner.y1 - head - (Math.floor(i / columns) + 0.5) * (h / rows);
    });
  });
  for (let i = 0; i < p.count; i++) {
    const room = plan.get(p.group[i]!);
    // dust kept from before, of a group with no notes left: it stays by the note it has been given
    if (!room) {
      dust[i * 3] = notes[p.note[i]! * 3]!;
      dust[i * 3 + 1] = notes[p.note[i]! * 3 + 1]!;
      continue;
    }
    const { x0, y0, x1, y1 } = room;
    const u = p.u[i * 4 + 1]!, v = p.u[i * 4 + 2]!;
    let x = x0 + u * (x1 - x0), y = y0 + v * (y1 - y0);
    if (p.u[i * 4]! < 0.3) {
      // part of the dust draws the edge
      const w = x1 - x0, h = y1 - y0;
      const along = u * (w + h);
      if (along < w) (x = x0 + along), (y = v < 0.5 ? y0 : y1);
      else (y = y0 + along - w), (x = v < 0.5 ? x0 : x1);
      x += p.g[i * 3]! * 0.12;
      y += p.g[i * 3 + 1]! * 0.12;
    }
    dust[i * 3] = x;
    dust[i * 3 + 1] = y;
  }
  return { notes, dust, anchors, chart: true, names: 'over', bend: STRAIGHT, halfWidth: WIDTH / 2 + 2, halfHeight: HEIGHT / 2 + 2, halfDepth: 0 };
}
