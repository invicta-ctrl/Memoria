// The notes as round clusters on an even grid: one for each month, group or author. The number of notes shows as
// the size of the round. Months read in order of time, line by line; the others from the largest.
import { degree, type Graph } from '../data/graph';
import { monthName, monthOf } from '../data/months';
import { bloom, HEIGHT, NAME, STRAIGHT, WIDTH } from './chart';
import type { Layout, Mark } from './layouts';
import type { Particles } from './particles';

export type ClusterBy = 'month' | 'group' | 'author';
const AUTHORS = { me: 'By me', ai: 'By AI', other: 'Tool activity' } as const;
const GOLD = Math.PI * (3 - Math.sqrt(5));
/** A few notes stay close together: the round of n notes is no wider than this times the root of n. */
const LOOSE = 2.1;

interface Cluster { id: string; name: string; rank: number; notes: number[] }

function gather(graph: Graph, by: ClusterBy): Cluster[] {
  const found = new Map<string, Cluster>();
  graph.notes.forEach((note, i) => {
    const month = by === 'month' ? monthOf(note.date) : 0;
    const g = graph.groupOf[i]!;
    const [id, name, rank] =
      by === 'group' ? [String(g), graph.groups[g]!.name, 0]
      : by === 'author' ? (note.person ? ['people', 'People', 0] : [note.author, AUTHORS[note.author], 0])
      : month < 0 ? ['none', 'No date', Infinity] : [String(month), monthName(month), month];
    const cluster = found.get(id);
    if (cluster) cluster.notes.push(i);
    else found.set(id, { id, name, rank, notes: [i] });
  });
  return [...found.values()].sort((a, b) => (a.rank === b.rank ? b.notes.length - a.notes.length : a.rank - b.rank));
}

/** The number of columns that leaves the largest cells. */
function columnsFor(n: number): number {
  let best = 1, size = 0;
  for (let columns = 1; columns <= n; columns++) {
    const cell = Math.min(WIDTH / columns, HEIGHT / Math.ceil(n / columns));
    if (cell > size) (size = cell), (best = columns);
  }
  return best;
}

export function clusters(graph: Graph, p: Particles, by: ClusterBy): Layout {
  const all = gather(graph, by);
  const columns = columnsFor(all.length);
  const rows = Math.ceil(all.length / columns);
  const cell = Math.min(110, WIDTH / columns, HEIGHT / Math.max(1, rows));
  const most = Math.max(4, cell * 0.45 - NAME / 2);
  const peak = Math.max(1, ...all.map((c) => c.notes.length));
  const notes = new Float32Array(graph.notes.length * 3);
  const anchors = new Float32Array(graph.counts.length * 3);
  const marks: Mark[] = [];
  all.forEach((cluster, k) => {
    const n = cluster.notes.length;
    const line = Math.floor(k / columns);
    // the last line is centred, except where the place in it says when
    const inLine = by === 'month' ? columns : Math.min(columns, all.length - line * columns);
    const x = ((k % columns) - (inLine - 1) / 2) * cell;
    const y = ((rows - 1) / 2 - line) * cell - NAME / 2;
    const radius = Math.min(most * Math.sqrt(n / peak), LOOSE * Math.sqrt(n));
    // colours lie in rings; in a cluster of one colour the most linked are in the middle
    const order = cluster.notes.sort((a, b) => graph.groupOf[a]! - graph.groupOf[b]! || degree(graph, b) - degree(graph, a) || a - b);
    order.forEach((note, i) => {
      const r = radius * Math.sqrt((i + 0.5) / n);
      notes[note * 3] = x + Math.cos(GOLD * i) * r;
      notes[note * 3 + 1] = y + Math.sin(GOLD * i) * r;
    });
    const top = y + radius + NAME * 0.6;
    if (by === 'group') anchors.set([x, top, 0], Number(cluster.id) * 3);
    else marks.push({ id: `cluster:${cluster.id}`, x, y: top, text: cluster.name });
  });
  return {
    notes, anchors, marks, dust: bloom(notes, p, 0.9), chart: true, names: by === 'group' ? 'over' : 'none', bend: STRAIGHT,
    halfWidth: Math.max(60, (cell * columns) / 2 + 4),
    halfHeight: Math.max(40, (cell * rows) / 2 + NAME),
    halfDepth: 0,
  };
}
