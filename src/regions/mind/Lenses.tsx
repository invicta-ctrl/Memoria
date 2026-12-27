// The list lenses: every node by pillar, open loops, the pillar treemap and memories by day.
import { useRef } from 'react';
import { Button, EmptyState, GroupedList, GroupedRow } from '../../components';
import { CaretRightIcon } from '../../components/icons';
import { fromDayKey } from '../../core/dates';
import { mindByDay, mindByPillar, openLoops, PILLAR_LABELS, pillarToken } from '../../core/rules';
import { href } from '../../core/router';
import { PILLARS, type AppData, type DayKey, type MindState } from '../../core/types';
import { treemap } from './logic';
import { NodeList, NodeRow } from './NodeRow';
import { useKept, usePaged } from './visit';

const dayName = (day: DayKey) => fromDayKey(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

type TagHandler = (label: string) => void;

/** The list equivalent of the canvas: every node but the region hubs, one disclosure for each pillar. */
export function AllNodes({ mind, onTag }: { mind: MindState; onTag: TagHandler }) {
  const [open, setOpen] = useKept('open');
  const groups = mindByPillar(mind);
  return (
    <section className="mind-all" aria-labelledby="mind-all">
      <h2 className="group-header" id="mind-all">All nodes</h2>
      {PILLARS.map((pillar) => {
        const nodes = groups[pillar];
        const shown = open.includes(pillar);
        return (
          <details key={pillar} open={shown} onToggle={(e) => {
            const now = e.currentTarget.open;
            setOpen((list) => (now ? [...new Set([...list, pillar])] : list.filter((p) => p !== pillar)));
          }}>
            <summary>
              <span className="mind-swatch" style={{ background: `var(${pillarToken(pillar)})` }} aria-hidden />
              <span>{PILLAR_LABELS[pillar]}</span>
              <span className="mind-count num">{nodes.length}</span>
              <CaretRightIcon className="mind-all-caret" size={18} />
            </summary>
            {shown && (nodes.length ? (
              <NodeList name={`all:${pillar}`} nodes={nodes} mind={mind} onTag={onTag} />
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
          href={loop.id === 'priority' ? href('pulse') : href('focus', 'task', loop.id)}
        />
      ))}
    </GroupedList>
  );
}

export function Treemap({ mind, onTag }: { mind: MindState; onTag: TagHandler }) {
  const groups = mindByPillar(mind);
  const tiles = treemap(PILLARS.map((pillar) => ({ key: pillar, value: groups[pillar].length })));
  const [picked, setPicked] = useKept('tile');
  const chosen = picked && groups[picked].length ? picked : tiles[0]?.key;
  const list = useRef<HTMLDivElement>(null);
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
            onClick={() => {
              setPicked(tile.key);
              // The list starts below the fold on a phone: bring up its first row, which keeps the map in view.
              list.current?.querySelector('li')?.scrollIntoView({ block: 'nearest' });
            }}
          >
            <span>{PILLAR_LABELS[tile.key]}</span>
            <span className="mind-count num">{groups[tile.key].length}</span>
          </button>
        ))}
      </div>
      <p className="group-footer">Larger areas hold more nodes. Small pillars are drawn larger than their share so they stay easy to tap.</p>
      <p className="visually-hidden" role="status">{picked ? `${PILLAR_LABELS[chosen]} selected, ${groups[chosen].length} ${groups[chosen].length === 1 ? 'node' : 'nodes'} listed below` : ''}</p>
      <div className="mind-treemap-list" ref={list}>
        <NodeList key={chosen} name={`tree:${chosen}`} header={PILLAR_LABELS[chosen]} nodes={groups[chosen]} mind={mind} onTag={onTag} />
      </div>
    </>
  );
}

export function Days({ mind, onTag }: { mind: MindState; onTag: TagHandler }) {
  const days = mindByDay(mind);
  const [limit, more] = usePaged('days');
  if (!days.length) return <EmptyState title="No days yet" description="Notes, workouts and finished tasks show here by day." />;
  // The newest days first, up to a page of rows in all.
  let left = limit;
  const shown = days.flatMap(({ day, nodes }) => {
    const part = nodes.slice(0, Math.max(0, left));
    left -= part.length;
    return part.length ? [{ day, nodes: part }] : [];
  });
  return (
    <>
      {shown.map(({ day, nodes }) => (
        <GroupedList key={day} header={dayName(day)}>
          {nodes.map((node) => <NodeRow key={node.id} node={node} mind={mind} onTag={onTag} />)}
        </GroupedList>
      ))}
      {days.reduce((sum, d) => sum + d.nodes.length, 0) > limit && <Button block onClick={more}>Show more</Button>}
    </>
  );
}
