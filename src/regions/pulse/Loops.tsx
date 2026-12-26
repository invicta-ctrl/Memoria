import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { CheckIcon } from '../../components/icons';
import { useAppData } from '../../core/data-context';
import { href } from '../../core/router';
import type { AppData, DayKey } from '../../core/types';
import { dueLabel, loopGroups } from './logic';
import { Panel } from './Panel';

/** A row that slides left to show Done. The circle does the same without a swipe. */
function Loop({ title, note, onDone, to, onOpen }: { title: string; note: ReactNode; onDone: () => void; to?: string; onOpen?: () => void }) {
  const [open, setOpen] = useState(false);
  const start = useRef<number | null>(null);
  const swiped = useRef(false);
  const end = (event: PointerEvent) => {
    if (start.current !== null) {
      const moved = event.clientX - start.current;
      // A drag too short to open the row is still not a press.
      swiped.current = Math.abs(moved) > 10;
      if (Math.abs(moved) > 40) setOpen(moved < 0);
    }
    start.current = null;
  };
  const text = <><strong>{title}</strong><span>{note}</span></>;
  return (
    <li className="pulse-swipe" data-open={open ? '' : undefined}>
      {open && <button type="button" className="pulse-under" onClick={onDone} aria-label={`Done: ${title}`}>Done</button>}
      <div className="pulse-face" onPointerDown={(event) => { start.current = event.clientX; swiped.current = false; }} onPointerUp={end} onPointerCancel={() => { start.current = null; }}
        // A mouse swipe ends in a click, which must not open the row or tick it.
        onClickCapture={(event) => { if (swiped.current) { event.preventDefault(); event.stopPropagation(); swiped.current = false; } }}>
        <button type="button" className="check" aria-pressed="false" aria-label={`Mark done: ${title}`} onClick={onDone}><i><CheckIcon size={16} /></i></button>
        {onOpen
          ? <button type="button" className="pulse-loop-text" onClick={onOpen}>{text}</button>
          : <a className="pulse-loop-text" href={to} draggable={false}>{text}</a>}
      </div>
    </li>
  );
}

export function Loops({ data, today, loops, open, narrow }: { data: AppData; today: DayKey; loops: { id: string; title: string; due?: DayKey }[]; open: number; narrow: boolean }) {
  const { dispatch } = useAppData();
  const hidden = open - loops.length;
  return (
    <Panel header="Open loops" className="pulse-loops" aside={`${open} open`} footer={hidden > 0 ? <span className="num">{hidden} more on the full screen.</span> : undefined}>
      <div className="card pulse-loop-card">
        {loopGroups(loops, today).map((group) => (
          <div key={group.label}>
            <h3 className={group.label === 'By tomorrow' ? 'soon' : undefined}>{group.label}</h3>
            <ul>
              {group.loops.map((loop) => {
                const task = data.focus.tasks.find((t) => t.id === loop.id);
                const project = data.focus.projects.find((p) => p.id === task?.projectId)?.name;
                const due = loop.due && dueLabel(loop.due, today);
                // By tomorrow says so on the row itself, in heavier words as well as color.
                const note = <>{project}{project && due && ' · '}{group.label === 'By tomorrow' ? <b>{due}</b> : due}</>;
                // The only loop with no task behind it is the priority, which lives on this screen.
                return task
                  ? <Loop key={loop.id} title={loop.title} note={note} to={href('focus', 'task', task.id)} onDone={() => void dispatch({ type: 'task.complete', taskId: task.id })} />
                  : <Loop key={loop.id} title={loop.title} note="Today's priority" onDone={() => void dispatch({ type: 'priority.toggle', done: true })} onOpen={() => document.querySelector<HTMLElement>('.pulse-title, .pulse-priority input')?.focus()} />;
              })}
            </ul>
          </div>
        ))}
        {loops.length === 0 && <p className="pulse-none">{narrow ? 'Nothing due by tomorrow' : 'No open loops'}</p>}
      </div>
    </Panel>
  );
}
