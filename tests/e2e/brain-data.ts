// Made-up records for the brain's browser tests, with every state in known numbers.
import { blankData } from '../../src/core/blank';
import { SCHEMA_VERSION } from '../../src/core/data-adapter';
import { withMap } from '../../src/core/mind-map';
import { emptyMind } from '../../src/core/neural-bus';
import type { AppData, Note } from '../../src/core/types';

const DAY = 86_400_000;
const AREAS = [['Alpha Study', 'academic'], ['Beta Orders', 'kawing'], ['Gamma Build', 'astral']] as const;

/**
 * `count` records: of every ten, one is an AI's words, one new and held by nothing, two old and held by nothing, one a
 * finished task with no area and five notes held by a project or a topic. One record alone is a new note.
 */
export function madeUp(count: number, theme: 'light' | 'dark', now = Date.now()) {
  const data: AppData = blankData(new Date(now));
  data.settings.theme = theme;
  data.focus.projects = AREAS.map(([name, track]) => ({ id: track, track, name, description: 'made up' }));
  data.mind = emptyMind(new Date(now).toISOString());
  const counts = { settled: 0, organising: 0, orphan: 0, ai: 0 };
  for (let i = 0; i < count; i += 1) {
    const turn = count === 1 ? 1 : i % 10;
    const kind = turn === 0 ? 'ai' : turn === 1 ? 'organising' : turn < 4 ? 'orphan' : 'settled';
    counts[kind] += 1;
    const age = kind === 'organising' ? i % 5 : kind === 'orphan' ? 10 + (i % 60) : i % 90;
    const at = new Date(now - age * DAY).toISOString();
    if (turn === 4) {
      // A finished task of a project with no area: settled, and in the neutral colour.
      data.mind.nodes.push({ id: `task:made-${i}`, kind: 'task', label: `Made-up chore ${i}`, region: 'focus', pillar: 'none', createdAt: at, refId: `made-${i}` });
      data.mind.edges.push({ id: `task:made-${i}>hub:focus`, source: `task:made-${i}`, target: 'hub:focus', kind: 'belongs' });
      continue;
    }
    const link = turn >= 8 ? `Made Topic ${i % 4}` : turn > 4 ? AREAS[i % 3]![0] : '';
    const note: Note = {
      id: `made-${i}`,
      createdAt: at,
      date: at.slice(0, 10),
      source: 'text',
      blocks: [{ id: `block-${i}`, kind: 'original', by: kind === 'ai' ? 'ai' : 'me', text: `Made-up record ${i}${link && ` [[${link}]]`}`, at }],
      tags: [],
      links: link ? [link] : [],
      handles: [],
    };
    data.notes.unshift(note);
  }
  const saved = withMap(data);
  // The topics and projects those notes name are records too, each held by a line.
  counts.settled += saved.mind.nodes.filter((node) => node.kind === 'topic' || node.kind === 'project').length;
  const records = counts.settled + counts.organising + counts.orphan + counts.ai;
  return { text: JSON.stringify({ version: SCHEMA_VERSION, data: saved }), counts, records };
}
