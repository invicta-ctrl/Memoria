// When the map is read again, what did not change must stay exactly where it was. Positions, sizes and brightness of
// a note that is still there, in the same group, are copied over; the dust is kept as it was.
import type { Graph } from '../data/graph';
import type { Layout, LayoutKind } from '../layout/layouts';
import type { Prepared } from './prepare';

export interface Before { graph: Graph; prepared: Prepared }

/** For each note of `next`, where it was before, or -1 if it is new or has moved to another group. */
export function sameNotes(before: Graph, next: Graph): Int32Array {
  return Int32Array.from(next.notes, (note, i) => {
    const old = before.index.get(note.id);
    return old !== undefined && before.groups[before.groupOf[old]!]!.id === next.groups[next.groupOf[i]!]!.id ? old : -1;
  });
}

export function keepLayout(layout: Layout, old: Layout, same: Int32Array, before: Graph, next: Graph): Layout {
  // a chart shows where the data puts things: keeping old places would make it wrong
  if (layout.chart) return layout;
  for (let i = 0; i < same.length; i++) {
    const o = same[i]!;
    if (o < 0) continue;
    for (let k = 0; k < 3; k++) layout.notes[i * 3 + k] = old.notes[o * 3 + k]!;
  }
  const groupBefore = new Map(before.groups.map((g, i) => [g.id, i]));
  next.groups.forEach((g, i) => {
    const o = groupBefore.get(g.id);
    if (o !== undefined) layout.anchors.set(old.anchors.subarray(o * 3, o * 3 + 3), i * 3);
  });
  if (old.dust.length === layout.dust.length) layout.dust.set(old.dust);
  layout.halfWidth = old.halfWidth;
  layout.halfHeight = old.halfHeight;
  layout.halfDepth = old.halfDepth;
  layout.bend = old.bend;
  return layout;
}

export function keepPlaces(prepared: Prepared, graph: Graph, before: Before): Prepared {
  const same = sameNotes(before.graph, graph);
  const old = before.prepared;
  for (let i = 0; i < same.length; i++) {
    const o = same[i]!;
    if (o < 0) continue;
    prepared.notes.size[i] = old.notes.size[o]!;
    prepared.notes.alpha[i] = old.notes.alpha[o]!;
    prepared.notes.seed[i] = old.notes.seed[o]!;
  }
  for (const kind of Object.keys(prepared.layouts) as LayoutKind[]) {
    const was = old.layouts[kind];
    if (was) keepLayout(prepared.layouts[kind]!, was, same, before.graph, graph);
  }
  return prepared;
}

/** The dust can be kept only while every group it is coloured after is still in the same place in the list. */
export const sameGroups = (a: Graph, b: Graph) => a.groups.length === b.groups.length && a.groups.every((g, i) => g.id === b.groups[i]!.id);
