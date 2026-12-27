import { CircleIcon, PencilIcon, PlayIcon, PlusIcon } from '../../components/icons';
import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import { Button, buttonVariants, GroupedList, GroupedRow, Meter } from '../../components';
import { useAppData } from '../../core/data-context';
import { dayKey } from '../../core/dates';
import { KAWING_ACTIVE_LIMIT, kawingActiveCount, tasksInTrack } from '../../core/rules';
import { href } from '../../core/router';
import type { AppData, DayKey, Project, Task, Track } from '../../core/types';
import { byDue, dueLabel, projectState, shortDay } from './logic';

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
      onClick={() => onEdit(task)}
      action={(
        <button
          type="button"
          className="focus-icon"
          aria-label={`Finish ${task.title}`}
          onClick={(e) => {
            const section = e.currentTarget.closest<HTMLElement>('.focus-track');
            void run({ type: 'task.complete', taskId: task.id }, `Finished: ${task.title}`).then((ok) => ok && section?.focus({ preventScroll: true }));
          }}
        >
          <CircleIcon size={24} />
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
                <PlayIcon size={18} />
              </button>
            )}
            trailing={(
              <button type="button" className="focus-icon" aria-label={`Edit ${task.title}`} aria-haspopup="dialog" onClick={() => onEdit(task)}>
                <PencilIcon size={18} />
              </button>
            )}
          />
        );
      })}
    </GroupedList>
  );
}

/** One project: its name, its state in words, then what it holds. */
function ProjectCard({ name, state, warn, note, about, children }: { name?: string; state: string; warn: boolean; note?: string; about?: Project; children?: ReactNode }) {
  const id = useId();
  return (
    <section className="card focus-project" aria-labelledby={name ? id : undefined}>
      <div className="focus-project-head">
        {name && <h3 id={id}>{name}</h3>}
        <p className={warn ? 'focus-state focus-overdue' : 'focus-state'}>{state}</p>
        {note && <p className="focus-about">{note}</p>}
      </div>
      {children}
      {about && (
        <p>
          <a className={buttonVariants({ variant: 'secondary' })} href={href('notes', 'living', 'for', 'project', about.id)}>
            Keep a living note<span className="visually-hidden"> on {about.name}</span>
          </a>
        </p>
      )}
    </section>
  );
}

const inTrack = (data: AppData, track: Track) => data.focus.projects.filter((p) => p.track === track);

export function Projects({ data, today, onEdit, onAdd }: Actions & { data: AppData; onAdd: (track: Track) => void }) {
  const academic = useNotice();
  const kawing = useNotice();
  const astral = useNotice();
  const count = kawingActiveCount(data);
  const academicTasks = tasksInTrack(data, 'academic');
  const kawingTasks = tasksInTrack(data, 'kawing');
  const astralTasks = tasksInTrack(data, 'astral');
  const astralActive = astralTasks.filter((t) => t.status === 'active');
  const astralState = projectState(astralTasks, today);
  const full = count >= KAWING_ACTIVE_LIMIT;
  const free = KAWING_ACTIVE_LIMIT - count;

  return (
    <div className="focus-columns">
      <section className="focus-track" tabIndex={-1} aria-labelledby="focus-academic">
        <div className="focus-heading">
          <h2 id="focus-academic">Academic</h2>
          <Button icon={PlusIcon} aria-haspopup="dialog" onClick={() => onAdd('academic')}>New task</Button>
        </div>
        {academic.notice}
        {inTrack(data, 'academic').map((project) => {
          const tasks = academicTasks.filter((t) => t.projectId === project.id && t.status === 'active');
          const state = projectState(tasks, today);
          return (
            <ProjectCard key={project.id} name={project.name} state={state.text} warn={state.late} note={project.description} about={project}>
              {tasks.length > 0 && <ul className="focus-rows"><TaskRows tasks={tasks} today={today} onEdit={onEdit} run={academic.run} /></ul>}
            </ProjectCard>
          );
        })}
        <SetAside tasks={academicTasks} onEdit={onEdit} run={academic.run} />
      </section>

      <div className="focus-column">
        <section className="focus-track" tabIndex={-1} aria-labelledby="focus-kawing">
          <div className="focus-heading">
            <h2 id="focus-kawing">Kawing &amp; Co.</h2>
            <Button icon={PlusIcon} aria-haspopup="dialog" onClick={() => onAdd('kawing')}>New task</Button>
          </div>
          {kawing.notice}
          {full && <p className="focus-full">All {KAWING_ACTIVE_LIMIT} places are taken. Finish, park or delete a task to add another.</p>}
          <ProjectCard
            state={full ? `All ${KAWING_ACTIVE_LIMIT} slots in use` : `${free} ${free === 1 ? 'slot' : 'slots'} free`}
            warn={full}
            note={`At most ${KAWING_ACTIVE_LIMIT} active tasks. Delegated ones count.`}
            about={inTrack(data, 'kawing')[0]}
          >
            {/* A limit, not progress: the bar is cut into its places. */}
            <div className="focus-slots" style={{ '--focus-slots': KAWING_ACTIVE_LIMIT } as CSSProperties}>
              <Meter label="Active tasks" value={count} max={KAWING_ACTIVE_LIMIT} unit="slots" />
            </div>
            <ul className="focus-rows">
              <TaskRows tasks={kawingTasks.filter((t) => t.status === 'active')} today={today} onEdit={onEdit} run={kawing.run} />
            </ul>
          </ProjectCard>
          <SetAside tasks={kawingTasks} onEdit={onEdit} run={kawing.run} />
        </section>

        <section className="focus-track" tabIndex={-1} aria-labelledby="focus-astral">
          <div className="focus-heading">
            <h2 id="focus-astral">Astral</h2>
          </div>
          {astral.notice}
          <ProjectCard state={astralState.text} warn={astralState.late} about={inTrack(data, 'astral')[0]}>
            {astralActive.length > 0 && <ul className="focus-rows"><TaskRows tasks={astralActive} today={today} onEdit={onEdit} run={astral.run} /></ul>}
            <h3 className="focus-subhead">Pointers</h3>
            <ul className="focus-rows">
              {data.focus.pointers.map((p) => <GroupedRow key={p.id} title={p.title} subtitle={p.note} />)}
            </ul>
          </ProjectCard>
          <SetAside tasks={astralTasks} onEdit={onEdit} run={astral.run} />
        </section>
      </div>
    </div>
  );
}
