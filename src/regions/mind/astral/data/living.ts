// What is being worked on, as the Windows side tells it: active projects, their files, and what agents do.
import type { Graph } from './graph';

export interface Touch { at: number; agent: string; action: string; name: string | null; space: string | null; project: string | null }
export interface LivingProject { space: string; project: string; last: number; agents: string[]; files: { name: string; last: number; edited: boolean }[] }
export interface Living { projects: LivingProject[]; recent: Touch[] }

const MINUTE = 60_000;
/** Touched this recently, it counts as happening now. */
export const NOW_MS = 2 * MINUTE;
const DAY = 24 * 60 * MINUTE;

/** "now", "5 min", "3 h" or "2 days" since. */
export function since(at: number, now = Date.now()): string {
  const ms = Math.max(0, now - at);
  if (ms < NOW_MS) return 'now';
  if (ms < 60 * MINUTE) return `${Math.floor(ms / MINUTE)} min`;
  if (ms < DAY) return `${Math.floor(ms / (60 * MINUTE))} h`;
  const days = Math.floor(ms / DAY);
  return days === 1 ? '1 day' : `${days} days`;
}

const DOES: Record<string, string> = { read: 'reading', edit: 'editing', run: 'using' };

/** One touch in words: "editing App.tsx". */
export function does({ action, name }: Touch): string {
  if (action === 'records') return 'searching your notes';
  if (action === 'search') return 'looking through files';
  return name ? `${DOES[action] ?? 'using'} ${name}` : 'working';
}

/** How much of a project is still to be seen: whole while it is worked on, and less with each quiet day. */
export const freshness = (last: number, now = Date.now()): number => Math.max(0.5, 1 - Math.max(0, now - last - DAY) / (12 * DAY));

/** The newest notes of a project on the map, to light when an agent works in it. One named as its space is all of it. */
export function notesOf(graph: Graph, space: string, project: string, most = 6): string[] {
  const group = graph.groups.findIndex((g) => g.id === space);
  if (group < 0) return [];
  const found: number[] = [];
  graph.notes.forEach((n, i) => (project === space || n.sub === project) && graph.groupOf[i] === group && found.push(i));
  return found.sort((a, b) => graph.notes[b]!.date - graph.notes[a]!.date).slice(0, most).map((i) => graph.notes[i]!.id);
}
