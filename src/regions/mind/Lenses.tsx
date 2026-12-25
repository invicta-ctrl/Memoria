// The list lenses: every node by pillar, open loops, the pillar treemap and memories by day.
import { useState } from 'react';
import { EmptyState, GroupedList, GroupedRow } from '../../components';
import { fromDayKey } from '../../core/dates';
import { mindByDay, mindByPillar, openLoops, PILLAR_LABELS, pillarToken } from '../../core/rules';
import { href } from '../../core/router';
import { PILLARS, type AppData, type DayKey, type MindState, type Pillar } from '../../core/types';
import { treemap } from './logic';
import { NodeRow } from './NodeRow';

const dayName = (day: DayKey) => fromDayKey(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

type TagHandler = (label: string) => void;

/** The list equivalent of the canvas: every node, hubs included, one disclosure for each pillar. */
export function AllNodes({ mind, onTag }: { mind: MindState; onTag: TagHandler }) {
  const [open, setOpen] = useState<Pillar[]>([]);
  const groups = mindByPillar(mind);
  return (
    <section className="mind-all" aria-labelledby="mind-all">
      <h2 className="group-header" id="mind-all">All nodes</h2>
      {PILLARS.map((pillar) => {
        const nodes = mind.nodes.filter((n) => n.pillar === pillar);
        const shown = open.includes(pillar);
        // The same count as the cluster legend and the Treemap; the hubs listed here are counted apart.
        const hubs = nodes.length - groups[pillar].length;
        return (
          <details key={pillar} onToggle={(e) => {
            const now = e.currentTarget.open;
            setOpen((list) => (now ? [...new Set([...list, pillar])] : list.filter((p) => p !== pillar)));
          }}>
            <summary>
              <span className="mind-swatch" style={{ background: `var(${pillarToken(pillar)})` }} aria-hidden />
              <span>{PILLAR_LABELS[pillar]}</span>
              <span className="mind-count num">{groups[pillar].length}{hubs > 0 && ` + ${hubs} ${hubs === 1 ? 'hub' : 'hubs'}`}</span>
            </summary>
            {shown && (nodes.length ? (
              <GroupedList>{nodes.map((node) => <NodeRow key={node.id} node={node} mind={mind} onTag={onTag} />)}</GroupedList>
            ) : <p className="group-footer">No nodes in this pillar yet.</p>)}
          </details>
        );
      })}
    </section>
  );
}

export function OpenLoops({ data, today }: { data: AppData; today: DayKey }) {
  const loops = openLoops(data, today);
  if (!loops.length) return <EmptyState title="No open loops" description="Unfinished tasks and today's priority show here." />;
  return (
    <GroupedList header={`${loops.length} open ${loops.length === 1 ? 'loop' : 'loops'}`}>
      {loops.map((loop) => (
        <GroupedRow
          key={loop.id}
          title={loop.title}
          subtitle={loop.id === 'priority' ? "Today's priority" : loop.due ? <span className="num">Due {dayName(loop.due)}{loop.due < today ? ', overdue' : ''}</span> : 'No due date'}
          href={href(loop.id === 'priority' ? 'pulse' : 'focus')}
        />
      ))}
    </GroupedList>
  );
}

export function Treemap({ mind, onTag }: { mind: MindState; onTag: TagHandler }) {
  const groups = mindByPillar(mind);
  const tiles = treemap(PILLARS.map((pillar) => ({ key: pillar, value: groups[pillar].length })));
  const [picked, setPicked] = useState<Pillar | null>(null);
  const chosen = picked && groups[picked].length ? picked : tiles[0]?.key;
  if (!chosen) return <EmptyState title="Nothing to map yet" description="Notes, workouts and finished tasks fill the map." />;
  return (
    <>
      <div className="mind-treemap" role="group" aria-label="Nodes by pillar">
        {tiles.map((tile) => (
          <button
            key={tile.key}
            type="button"
            className="mind-tile"
            aria-pressed={tile.key === chosen}
            style={{ left: `${tile.x}%`, top: `${tile.y}%`, width: `${tile.w}%`, height: `${tile.h}%`, borderTopColor: `var(${pillarToken(tile.key)})` }}
            onClick={() => setPicked(tile.key)}
          >
            <span>{PILLAR_LABELS[tile.key]}</span>
            <span className="mind-count num">{groups[tile.key].length}</span>
          </button>
        ))}
      </div>
      <p className="group-footer">Larger areas hold more nodes. Small pillars are drawn larger than their share so they stay easy to tap.</p>
      <GroupedList header={PILLAR_LABELS[chosen]}>
        {groups[chosen].map((node) => <NodeRow key={node.id} node={node} mind={mind} onTag={onTag} />)}
      </GroupedList>
    </>
  );
}

export function Days({ mind, onTag }: { mind: MindState; onTag: TagHandler }) {
  const days = mindByDay(mind);
  if (!days.length) return <EmptyState title="No days yet" description="Notes, workouts and finished tasks show here by day." />;
  return (
    <>
      {days.map(({ day, nodes }) => (
        <GroupedList key={day} header={dayName(day)}>
          {nodes.map((node) => <NodeRow key={node.id} node={node} mind={mind} onTag={onTag} />)}
        </GroupedList>
      ))}
    </>
  );
}
