import { Circle, Pencil, Play, Plus } from 'lucide-react';
import { useState } from 'react';
import { Button, GroupedList, GroupedRow, Meter } from '../../components';
import { useAppData } from '../../core/data-context';
import { dayKey } from '../../core/dates';
import { KAWING_ACTIVE_LIMIT, kawingActiveCount, tasksInTrack } from '../../core/rules';
import type { AppData, DayKey, Task, Track } from '../../core/types';
import { byDue, dueLabel, shortDay } from './logic';
import { Matrix } from './Matrix';
import { AddTask } from './TaskForms';

interface Actions {
  today: DayKey;
  onEdit: (task: Task) => void;
}

/** What one track says about its last action. */
function useNotice() {
  const { dispatch } = useAppData();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const say = (text: string) => { setError(''); setMessage(text); };
  const run = async (command: Parameters<typeof dispatch>[0], success: string) => {
    say('');
    const result = await dispatch(command);
    if (result.ok) say(success);
    else setError(result.error.message);
    return result.ok;
  };
  const notice = (
    <>
      <p className="focus-note" role="status">{message}</p>
      <p className="focus-error" role="alert">{error}</p>
    </>
  );
  return { say, run, notice };
}

type Run = ReturnType<typeof useNotice>['run'];

function TaskRows({ tasks, today, onEdit, run }: Actions & { tasks: Task[]; run: Run }) {
  if (!tasks.length) return <GroupedRow title={<span className="focus-none">No active tasks</span>} />;
  return byDue(tasks).map((task) => (
    <GroupedRow
      key={task.id}
      title={task.title}
      subtitle={(task.due || task.delegateTo) && (
        <span className="num">
          {task.due && <span className={task.due < today ? 'focus-overdue' : undefined}>{dueLabel(task.due, today)}</span>}
          {task.due && task.delegateTo && ' · '}
          {task.delegateTo && `Delegated to ${task.delegateTo}`}
        </span>
      )}
      leading={(
        <button
          type="button"
          className="focus-icon"
          aria-label={`Finish ${task.title}`}
          onClick={(e) => {
            const section = e.currentTarget.closest<HTMLElement>('.focus-track');
            void run({ type: 'task.complete', taskId: task.id }, `Finished: ${task.title}`).then((ok) => ok && section?.focus({ preventScroll: true }));
          }}
        >
          <Circle aria-hidden size={24} strokeWidth={1.5} />
        </button>
      )}
      trailing={(
        <button type="button" className="focus-icon" aria-label={`Edit ${task.title}`} aria-haspopup="dialog" onClick={() => onEdit(task)}>
          <Pencil aria-hidden size={18} strokeWidth={1.5} />
        </button>
      )}
    />
  ));
}

/** Parked tasks and the last few finished ones, each with a way back. */
function SetAside({ tasks, onEdit, run }: { tasks: Task[]; onEdit: (task: Task) => void; run: Run }) {
  const parked = tasks.filter((t) => t.status === 'parked');
  const finished = tasks.filter((t) => t.status === 'done').sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? '')).slice(0, 3);
  if (!parked.length && !finished.length) return null;
  return (
    <GroupedList header="Parked and recently finished">
      {[...parked, ...finished].map((task) => {
        const done = task.status === 'done';
        const verb = done ? 'Reopen' : 'Resume';
        return (
          <GroupedRow
            key={task.id}
            title={task.title}
            subtitle={done ? `Finished${task.completedAt ? ` ${shortDay(dayKey(new Date(task.completedAt)))}` : ''}` : 'Parked'}
            leading={(
              <button type="button" className="focus-icon" aria-label={`${verb} ${task.title}`} onClick={() => void run({ type: 'task.update', taskId: task.id, patch: { status: 'active' } }, `${verb === 'Reopen' ? 'Reopened' : 'Resumed'}: ${task.title}`)}>
                <Play aria-hidden size={18} strokeWidth={1.5} />
              </button>
            )}
            trailing={(
              <button type="button" className="focus-icon" aria-label={`Edit ${task.title}`} aria-haspopup="dialog" onClick={() => onEdit(task)}>
                <Pencil aria-hidden size={18} strokeWidth={1.5} />
              </button>
            )}
          />
        );
      })}
    </GroupedList>
  );
}

const inTrack = (data: AppData, track: Track) => data.focus.projects.filter((p) => p.track === track);

export function Projects({ data, today, onEdit, onAdd }: Actions & { data: AppData; onAdd: () => void }) {
  const academic = useNotice();
  const kawing = useNotice();
  const astral = useNotice();
  const count = kawingActiveCount(data);
  const academicTasks = tasksInTrack(data, 'academic');
  const kawingTasks = tasksInTrack(data, 'kawing');
  const astralTasks = tasksInTrack(data, 'astral');

  return (
    <div className="focus-columns">
      <section className="focus-track" tabIndex={-1} aria-labelledby="focus-academic">
        <div className="focus-heading">
          <h2 id="focus-academic">Academic</h2>
          <Button icon={Plus} aria-haspopup="dialog" onClick={onAdd}>New task</Button>
        </div>
        {academic.notice}
        {inTrack(data, 'academic').map((project) => (
          <GroupedList key={project.id} header={project.name} footer={project.description}>
            <TaskRows tasks={academicTasks.filter((t) => t.projectId === project.id && t.status === 'active')} today={today} onEdit={onEdit} run={academic.run} />
          </GroupedList>
        ))}
        <Matrix cells={data.focus.thesisMatrix} />
        <SetAside tasks={academicTasks} onEdit={onEdit} run={academic.run} />
      </section>

      <div className="focus-column">
        <section className="focus-track" tabIndex={-1} aria-labelledby="focus-kawing">
          <div className="focus-heading">
            <h2 id="focus-kawing">Kawing &amp; Co.</h2>
          </div>
          <Meter label="Active tasks" value={count} max={KAWING_ACTIVE_LIMIT} />
          {kawing.notice}
          <GroupedList header="Active" footer={`At most ${KAWING_ACTIVE_LIMIT} active tasks. Delegated ones count.`}>
            <TaskRows tasks={kawingTasks.filter((t) => t.status === 'active')} today={today} onEdit={onEdit} run={kawing.run} />
          </GroupedList>
          <section aria-labelledby="focus-kawing-add">
            <h3 className="group-header" id="focus-kawing-add">Add a task</h3>
            <div className="focus-panel">
              {count >= KAWING_ACTIVE_LIMIT && <p className="focus-full">All {KAWING_ACTIVE_LIMIT} places are taken. Finish, park or delete a task to add another.</p>}
              {inTrack(data, 'kawing').length > 0 && <AddTask projects={inTrack(data, 'kawing')} onAdded={(title) => kawing.say(`Added: ${title}`)} />}
            </div>
          </section>
          <SetAside tasks={kawingTasks} onEdit={onEdit} run={kawing.run} />
        </section>

        <section className="focus-track" tabIndex={-1} aria-labelledby="focus-astral">
          <div className="focus-heading">
            <h2 id="focus-astral">Astral</h2>
          </div>
          {astral.notice}
          {astralTasks.some((t) => t.status === 'active') && (
            <GroupedList header="Tasks">
              <TaskRows tasks={astralTasks.filter((t) => t.status === 'active')} today={today} onEdit={onEdit} run={astral.run} />
            </GroupedList>
          )}
          <GroupedList header="Pointers">
            {data.focus.pointers.map((p) => <GroupedRow key={p.id} title={p.title} subtitle={p.note} />)}
          </GroupedList>
          <SetAside tasks={astralTasks} onEdit={onEdit} run={astral.run} />
        </section>
      </div>
    </div>
  );
}
