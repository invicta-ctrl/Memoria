// What the screens are given. The thesis is set aside for now, on Earl's word of 2026-12-26: it stays in the saved
// data and in backups, and shows nowhere. Emptying SET_ASIDE brings it back.
import type { AppData } from './types';

const SET_ASIDE: string[] = ['rca-thesis'];

export function visible(data: AppData): AppData {
  if (!data.focus.projects.some((p) => SET_ASIDE.includes(p.id))) return data;
  const hidden = new Set(data.focus.tasks.filter((t) => SET_ASIDE.includes(t.projectId)).map((t) => t.id));
  const nodes = data.mind.nodes.filter((n) => !((n.kind === 'task' && hidden.has(n.refId!)) || (n.kind === 'project' && SET_ASIDE.includes(n.refId!))));
  const shown = new Set(nodes.map((n) => n.id));
  return {
    ...data,
    focus: { ...data.focus, projects: data.focus.projects.filter((p) => !SET_ASIDE.includes(p.id)), tasks: data.focus.tasks.filter((t) => !hidden.has(t.id)) },
    mind: nodes.length === data.mind.nodes.length ? data.mind : { nodes, edges: data.mind.edges.filter((e) => shown.has(e.source) && shown.has(e.target)) },
  };
}
