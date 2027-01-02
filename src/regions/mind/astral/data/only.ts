import { neighbors, type Graph } from './graph';

/** What the map is narrowed to: one note, one group, one project of a group, or some notes by a name. */
export interface Only { kind: 'note' | 'group' | 'part' | 'some'; id: string; sub?: string; notes?: string[] }

/** The ids of what was chosen and, for a note or a group, of every note it is linked with. Null when it is not there. */
export function tied(graph: Graph, only: Only): string[] | null {
  if (only.kind === 'some') return only.notes!.filter((id) => graph.index.has(id));
  const chosen: number[] = [];
  if (only.kind === 'note') chosen.push(...(graph.index.has(only.id) ? [graph.index.get(only.id)!] : []));
  else {
    const group = graph.groups.findIndex((g) => g.id === only.id);
    graph.groupOf.forEach((g, i) => g === group && (only.kind === 'group' || graph.notes[i]!.sub === only.sub) && chosen.push(i));
  }
  if (!chosen.length) return null;
  // a project is shown as a part of the whole: what it is linked with stays where it is, dimmed like the rest
  if (only.kind === 'part') return chosen.map((i) => graph.notes[i]!.id);
  const all = new Set(chosen);
  for (const i of chosen) for (const j of neighbors(graph, i)) all.add(j);
  return Array.from(all, (i) => graph.notes[i]!.id);
}
