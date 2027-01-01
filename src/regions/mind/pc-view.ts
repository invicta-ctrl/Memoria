// Small rules for the pages of Mind: dates, what is being worked on, and the topics of a note. Pure, over what is given.
import type { ActiveProject, PcMap, PcNote, PcTopic, Touch } from '../../core/pc-map';
import { many } from '../../core/one-mind';
import { href } from '../../core/router';
import { fromDayKey } from '../../core/dates';

export const activeHref = ({ space, project }: { space: string; project: string }) => href('mind', 'active', space, project);

const DAY = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
export const dayOf = (key: string) => DAY.format(fromDayKey(key));

/** The topics of the map that a note is in: its area, its project, the subjects its title names, and its tags. */
export function topicsOf(map: PcMap, note: PcNote): PcTopic[] {
  const title = ` ${note.title.toLowerCase().replace(/['\u2019]s\b/g, '').replace(/[^\p{L}\p{N}'\u2019-]+/gu, ' ')} `;
  const space = note.space || 'Unsorted';
  return map.topics.filter((t) => (t.kind === 'area' ? t.id === `area:${space}` : t.kind === 'project' ? t.id === `project:${space}/${note.project}` : t.kind === 'tag' ? note.tags.includes(t.name) : title.includes(` ${t.id.slice('subject:'.length)} `)));
}

const MINUTE = 60_000;
/** "now", "5 min ago", "3 h ago" or "2 days ago". */
export function ago(at: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - at) / MINUTE));
  if (minutes < 2) return 'now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  return `${many(Math.floor(minutes / 1440), 'day')} ago`;
}
const DOES: Record<string, string> = { read: 'reading', edit: 'editing', run: 'using' };
/** What an agent is at, where it touched the project in the last two minutes: "Claude Code is editing hinge.ts". */
export function doing(one: ActiveProject, recent: Touch[], now: number): string {
  const last = recent.filter((t) => t.space === one.space && t.project === one.project && now - t.at < 2 * MINUTE).sort((a, b) => b.at - a.at)[0];
  return last ? `${last.agent} is ${last.action === 'search' ? 'looking through files' : last.name ? `${DOES[last.action] ?? 'using'} ${last.name}` : 'working'}` : '';
}
