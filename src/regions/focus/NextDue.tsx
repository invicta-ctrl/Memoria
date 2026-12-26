// Focus's hero (how long until the next deadline, and the two things to do about it), then what follows it.
import { useState } from 'react';
import { Button, GroupedList, GroupedRow } from '../../components';
import { CheckIcon, FlagIcon, PencilIcon } from '../../components/icons';
import { useAppData } from '../../core/data-context';
import { lead } from '../../core/notes';
import { notesAbout } from '../../core/recall';
import { href } from '../../core/router';
import type { AppData, DayKey, Task } from '../../core/types';
import { byDue, dueLabel, nextDue, shortDay } from './logic';

export function NextDue({ data, today, onEdit }: { data: AppData; today: DayKey; onEdit: (task: Task) => void }) {
  const { dispatch } = useAppData();
  const [message, setMessage] = useState('');
  const next = nextDue(data.focus.tasks, today);
  const late = next !== undefined && next.days < 0;
  const count = next ? Math.abs(next.days) : 0;

  const finish = async (task: Task) => {
    const result = await dispatch({ type: 'task.complete', taskId: task.id });
    setMessage(result.ok ? `${task.title} marked done.` : result.error.message);
  };

  return (
    <section className="hero focus-hero" aria-label="Next due" data-late={late ? '' : undefined}>
      <p className="hero-label"><FlagIcon size={20} />{late ? 'Overdue' : 'Next due'}</p>
      {next ? (
        <>
          <p className="hero-number">{next.days === 0 ? 'Today' : <>{count}<small>{count === 1 ? ' day' : ' days'}{late ? ' late' : ' left'}</small></>}</p>
          <p className="hero-title">{next.task.title}</p>
          <p className="hero-note">{[data.focus.projects.find((p) => p.id === next.task.projectId)?.name, dueLabel(next.task.due!, today)].filter(Boolean).join(' · ')}</p>
          <div className="hero-actions">
            <Button variant="primary" icon={CheckIcon} onClick={() => void finish(next.task)}>Mark done</Button>
            <Button icon={PencilIcon} aria-haspopup="dialog" onClick={() => onEdit(next.task)}>Edit next task</Button>
          </div>
        </>
      ) : (
        <>
          <p className="hero-number">0<small> deadlines</small></p>
          <p className="hero-note">No active task has a due date. Give a task one and it counts down here.</p>
        </>
      )}
      <p className="visually-hidden" role="status">{message}</p>
    </section>
  );
}

/** The deadlines that follow the hero's, each opening its task. */
export function AfterThat({ data, today, onEdit }: { data: AppData; today: DayKey; onEdit: (task: Task) => void }) {
  const later = byDue(data.focus.tasks.filter((t) => t.status === 'active' && t.due)).slice(1, 4);
  if (!later.length) return null;
  return (
    <GroupedList header="After that">
      {later.map((task) => (
        <GroupedRow
          key={task.id}
          onClick={() => onEdit(task)}
          title={<span className="focus-clamp">{task.title}</span>}
          subtitle={<span className={task.due! < today ? 'num focus-overdue' : 'num'}>{[data.focus.projects.find((p) => p.id === task.projectId)?.name, dueLabel(task.due!, today)].filter(Boolean).join(' · ')}</span>}
          trailing={<PencilIcon size={18} />}
        />
      ))}
    </GroupedList>
  );
}

/** What was already written about the next deadline, while it is next. Nothing when no note names it. */
export function FromNotes({ data, today }: { data: AppData; today: DayKey }) {
  const next = nextDue(data.focus.tasks, today);
  if (!next) return null;
  const project = data.focus.projects.find((p) => p.id === next.task.projectId)?.name ?? '';
  const found = notesAbout(data.notes, `${next.task.title} ${project}`);
  if (!found.length) return null;
  return (
    <GroupedList header="From your notes">
      {found.map(({ note, shares }) => (
        <GroupedRow key={note.id} href={href('notes', note.id)} title={<span className="focus-clamp">{lead(note).text}</span>} subtitle={<span className="num">{`${shares.join(', ')} · ${shortDay(note.date)}`}</span>} />
      ))}
    </GroupedList>
  );
}
