// The list lenses: every node by pillar, open loops, the pillar treemap and memories by day.
import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { Button, buttonVariants, EmptyState, GroupedList, GroupedRow } from '../../components';
import { CaretRightIcon } from '../../components/icons';
import { fromDayKey } from '../../core/dates';
import { groupsOf } from '../../core/one-mind';
import { mindByDay, openLoops } from '../../core/rules';
import { href } from '../../core/router';
import type { AppData, DayKey, MindState } from '../../core/types';
import { treemap } from './logic';
import { writeNote } from './Empty';
import type { Place } from './logic';
import { NodeRow } from './NodeRow';

const dayName = (day: DayKey) => fromDayKey(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

type TagHandler = (label: string) => void;

/** Rows of a list drawn at once. */
const PAGE = 60;

/** The list equivalent of the canvas: every node but the region hubs, one disclosure for each pillar and other area. */
export function AllNodes({ mind, places, onTag }: { mind: MindState; places?: Map<string, Place>; onTag: TagHandler }) {
  const [open, setOpen] = useState<string[]>([]);
  const [limits, setLimits] = useState<Record<string, number>>({});
  const groups = useMemo(() => groupsOf(mind.nodes), [mind]);
  return (
    <section className="mind-all" aria-labelledby="mind-all">
      <h2 className="group-header" id="mind-all">All nodes</h2>
      {groups.map(({ key, label, color, nodes }) => {
        const shown = open.includes(key);
        const limit = limits[key] ?? PAGE;
        return (
          <details key={key} onToggle={(e) => {
            const now = e.currentTarget.open;
            setOpen((list) => (now ? [...new Set([...list, key])] : list.filter((p) => p !== key)));
          }}>
            <summary>
              <span className="mind-swatch" style={{ background: `var(${color})` }} aria-hidden />
              <span>{label}</span>
              <span className="mind-count num">{nodes.length}</span>
              <CaretRightIcon className="mind-all-caret" size={18} />
            </summary>
            {shown && (
              <>
                <GroupedList>{nodes.slice(0, limit).map((node) => <NodeRow key={node.id} node={node} mind={mind} state={places?.get(node.id)?.standing} onTag={onTag} />)}</GroupedList>
                {nodes.length > limit && <Button block onClick={() => setLimits({ ...limits, [key]: limit + PAGE })}>Show more</Button>}
              </>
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
  const groups = useMemo(() => new Map(groupsOf(mind.nodes).map((group) => [group.key, group])), [mind]);
  const tiles = treemap([...groups.values()].map(({ key, nodes }) => ({ key, value: nodes.length })));
  const [picked, setPicked] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const chosen = groups.get(picked ?? '') ?? groups.get(tiles[0]?.key ?? '');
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
            aria-pressed={tile.key === chosen.key}
            style={{ left: `${tile.x}%`, top: `${tile.y}%`, width: `${tile.w}%`, height: `${tile.h}%`, '--pillar': `var(${groups.get(tile.key)!.color})` } as CSSProperties}
            onClick={() => {
              setPicked(tile.key);
              setLimit(PAGE);
              // The list starts below the fold on a phone: bring up its first row, which keeps the map in view.
              list.current?.querySelector('li')?.scrollIntoView({ block: 'nearest' });
            }}
          >
            <span>{groups.get(tile.key)!.label}</span>
            <span className="mind-count num">{groups.get(tile.key)!.nodes.length}</span>
          </button>
        ))}
      </div>
      <p className="group-footer">Larger areas hold more nodes. Small pillars are drawn larger than their share so they stay easy to tap.</p>
      <p className="visually-hidden" role="status">{picked ? `${chosen.label} selected, ${chosen.nodes.length} ${chosen.nodes.length === 1 ? 'node' : 'nodes'} listed below` : ''}</p>
      <div className="mind-treemap-list" ref={list}>
        <GroupedList header={chosen.label}>
          {chosen.nodes.slice(0, limit).map((node) => <NodeRow key={node.id} node={node} mind={mind} onTag={onTag} />)}
        </GroupedList>
        {chosen.nodes.length > limit && <Button block onClick={() => setLimit(limit + PAGE)}>Show more</Button>}
      </div>
    </>
  );
}

export function Days({ mind, onTag }: { mind: MindState; onTag: TagHandler }) {
  const days = useMemo(() => mindByDay(mind), [mind]);
  const [limit, setLimit] = useState(PAGE);
  if (!days.length) return <EmptyState title="No days yet" description="Notes, workouts and finished tasks show here by day." action={writeNote} />;
  return (
    <>
      {days.slice(0, limit).map(({ day, nodes }) => (
        <GroupedList key={day} header={dayName(day)}>
          {nodes.map((node) => <NodeRow key={node.id} node={node} mind={mind} onTag={onTag} />)}
        </GroupedList>
      ))}
      {days.length > limit && <Button block onClick={() => setLimit(limit + PAGE)}>Show more</Button>}
    </>
  );
}
