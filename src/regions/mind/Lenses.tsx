// The list lenses: every node by pillar, open loops, the pillar treemap and memories by day.
import { useRef, useState, type CSSProperties } from 'react';
import { buttonVariants, EmptyState, GroupedList, GroupedRow } from '../../components';
import { CaretRightIcon } from '../../components/icons';
import { fromDayKey } from '../../core/dates';
import { mindByDay, mindByPillar, openLoops, PILLAR_LABELS, pillarToken } from '../../core/rules';
import { href } from '../../core/router';
import { PILLARS, type AppData, type DayKey, type MindState, type Pillar } from '../../core/types';
import { treemap } from './logic';
import { writeNote } from './Empty';
import type { Place } from './logic';
import { NodeRow } from './NodeRow';

const dayName = (day: DayKey) => fromDayKey(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

type TagHandler = (label: string) => void;

/** The list equivalent of the canvas: every node but the region hubs, one disclosure for each pillar. */
export function AllNodes({ mind, places, onTag }: { mind: MindState; places?: Map<string, Place>; onTag: TagHandler }) {
  const [open, setOpen] = useState<Pillar[]>([]);
  const groups = mindByPillar(mind);
  return (
    <section className="mind-all" aria-labelledby="mind-all">
      <h2 className="group-header" id="mind-all">All nodes</h2>
      {PILLARS.filter((pillar) => groups[pillar].length > 0).map((pillar) => {
        const nodes = groups[pillar];
        const shown = open.includes(pillar);
        return (
          <details key={pillar} onToggle={(e) => {
            const now = e.currentTarget.open;
            setOpen((list) => (now ? [...new Set([...list, pillar])] : list.filter((p) => p !== pillar)));
          }}>
            <summary>
              <span className="mind-swatch" style={{ background: `var(${pillarToken(pillar)})` }} aria-hidden />
              <span>{PILLAR_LABELS[pillar]}</span>
              <span className="mind-count num">{nodes.length}</span>
              <CaretRightIcon className="mind-all-caret" size={18} />
            </summary>
            {shown && (
              <GroupedList>{nodes.map((node) => <NodeRow key={node.id} node={node} mind={mind} state={places?.get(node.id)?.standing} onTag={onTag} />)}</GroupedList>
            )}
          </details>
        );
      })}
    </section>
  );
}

export function OpenLoops({ data, today }: { data: AppData; today: DayKey }) {
  const loops = openLoops(data, today);
  if (!loops.length) return <EmptyState title="No open loops" description="Unfinished tasks and today's priority show here." action={<a className={buttonVariants()} href={href('focus', 'new')}>New task</a>} />;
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
  const [picked, setPicked] = useState<Pillar | null>(null);
  const chosen = picked && groups[picked].length ? picked : tiles[0]?.key;
  const list = useRef<HTMLDivElement>(null);
  if (!chosen) return <EmptyState title="Nothing to map yet" description="Notes, workouts and finished tasks fill the map." action={writeNote} />;
  return (
    <>
      <div className="mind-treemap" role="group" aria-label="Nodes by pillar">
        {tiles.map((tile) => (
          <button
            key={tile.key}
            type="button"
            className="mind-tile"
            aria-pressed={tile.key === chosen}
            style={{ left: `${tile.x}%`, top: `${tile.y}%`, width: `${tile.w}%`, height: `${tile.h}%`, '--pillar': `var(${pillarToken(tile.key)})` } as CSSProperties}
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
        <GroupedList header={PILLAR_LABELS[chosen]}>
          {groups[chosen].map((node) => <NodeRow key={node.id} node={node} mind={mind} onTag={onTag} />)}
        </GroupedList>
      </div>
    </>
  );
}

export function Days({ mind, onTag }: { mind: MindState; onTag: TagHandler }) {
  const days = mindByDay(mind);
  if (!days.length) return <EmptyState title="No days yet" description="Notes, workouts and finished tasks show here by day." action={writeNote} />;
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
