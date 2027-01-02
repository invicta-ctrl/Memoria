// The notes as a chart: months across, groups down, one row each. A note sits in the cell of its month and group,
// beside the others of that cell; one with no date waits in a column before the first month. Flat, and exact: unlike
// the other shapes it follows the data alone, so nothing of it is kept when the map is read again.
import type { Graph } from '../data/graph';
import { history, monthOf } from '../data/months';
import { bloom, HEIGHT, STRAIGHT, WIDTH } from './chart';
import type { Layout, Mark } from './layouts';
import type { Particles } from './particles';


/**
 * Room on the left for the names of the groups, which end at the chart's edge, and above for the months. In map units,
 * enough for a name of a dozen letters when the panel is open and the map is small.
 */
const NAMES = 100;
const HEAD = 9;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function timeline(graph: Graph, p: Particles): Layout {
  const month = Int32Array.from(graph.notes, (n) => monthOf(n.date));
  const { first, counts, undated } = history(month);
  const extra = undated ? 1 : 0;
  const columns = counts.length + extra;
  // few months or few groups do not stretch into huge cells
  const across = WIDTH / Math.max(columns, 6);
  const rows = graph.counts.reduce((n, count) => n + (count ? 1 : 0), 0);
  const down = HEIGHT / Math.max(rows, 4);
  // the names and the chart are centred together
  const left = (NAMES - across * columns) / 2;
  const top = (down * rows) / 2;

  const row = new Int32Array(graph.counts.length);
  let next = 0;
  graph.counts.forEach((count, g) => (row[g] = count ? next++ : 0));
  const middle = (g: number) => top - (row[g]! + 0.5) * down;

  // the notes of each cell, the oldest first
  const cells = new Map<number, number[]>();
  const order = graph.notes.map((_, i) => i).sort((a, b) => graph.notes[a]!.date - graph.notes[b]!.date || a - b);
  for (const i of order) {
    const column = month[i]! < 0 ? 0 : month[i]! - first + extra;
    const key = graph.groupOf[i]! * columns + column;
    const cell = cells.get(key);
    if (cell) cell.push(i);
    else cells.set(key, [i]);
  }

  const notes = new Float32Array(graph.notes.length * 3);
  const wide = across * 0.8, high = down * 0.74;
  for (const [key, members] of cells) {
    const g = Math.floor(key / columns), column = key % columns;
    const n = members.length;
    const perRow = Math.min(n, Math.max(1, Math.ceil(Math.sqrt((n * wide) / high))));
    const lines = Math.ceil(n / perRow);
    // a few notes stay close together in the middle of a roomy cell
    const stepX = Math.min(wide / perRow, 3.2), stepY = Math.min(high / lines, 3.2);
    members.forEach((note, k) => {
      notes[note * 3] = left + (column + 0.5) * across + ((k % perRow) - (perRow - 1) / 2) * stepX;
      notes[note * 3 + 1] = middle(g) - (Math.floor(k / perRow) - (lines - 1) / 2) * stepY;
    });
  }


  const anchors = new Float32Array(graph.counts.length * 3);
  graph.counts.forEach((_, g) => anchors.set([left - 3, middle(g), 0], g * 3));

  // names of months, the years first and the quarters next, so that they are the ones kept where there is no room
  const marks: (Mark & { rank: number })[] = counts.map((_, i) => {
    const m = first + i;
    const of = m % 12;
    return { id: `month:${m}`, x: left + (i + extra + 0.5) * across, y: top + HEAD, text: of === 0 ? String(1970 + m / 12) : MONTHS[of]!, rank: of === 0 ? 0 : of % 3 === 0 ? 1 : 2 };
  });
  if (extra) marks.push({ id: 'month:none', x: left + across / 2, y: top + HEAD, text: 'no date', rank: 0 });
  marks.sort((a, b) => a.rank - b.rank || a.x - b.x);

  return {
    notes, dust: bloom(notes, p, Math.min(across, down) * 0.09), anchors, marks, chart: true, names: 'beside', bend: STRAIGHT,
    halfWidth: (across * columns + NAMES) / 2 + 4,
    halfHeight: top + HEAD * 2,
    halfDepth: 0,
  };
}
