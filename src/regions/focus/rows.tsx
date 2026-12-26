// A task and a project as rows that fill, and what a row's round button does, with a way back.
import { useState } from 'react';
import { Button } from '../../components';
import { CaretRightIcon } from '../../components/icons';
import type { Command } from '../../core/commands';
import { useAppData } from '../../core/data-context';
import { projectShare, type sampleThesis } from '../../core/focus';
import type { AppData, DayKey, Project, Task } from '../../core/types';
import { tapStep } from '../rhythm/logic';
import type { FillRowProps } from '../rhythm/parts/FillRow';
import { PlayBoldIcon, PlusBoldIcon } from '../rhythm/parts/icons';
import { projectIcon } from './icons';
import { sideDue, taskLine, unitFor } from './logic';

export type RowProps = FillRowProps & { key: string };
export type Run = (task: Task, command: Command) => void;

/** The visible projects, with the sample thesis first where the sample has it, and each one's tasks. */
export function withThesis(data: AppData, thesis: ReturnType<typeof sampleThesis>) {
  const projects: Project[] = thesis ? [thesis.project, ...data.focus.projects] : data.focus.projects;
  const tasksOf = (id: string) => (id === thesis?.project.id ? thesis.tasks : data.focus.tasks.filter((t) => t.projectId === id));
  return { projects, tasksOf };
}

/**
 * A row that changes lists is drawn anew, and a pressed Undo goes: a focus that was lost with either goes to the
 * row's round button in its new place. A tap that never took the focus moves nothing.
 */
function keepFocus(title: string) {
  const held = document.activeElement;
  return () => requestAnimationFrame(() => {
    if (!held || held === document.body || held.isConnected) return;
    const row = [...document.querySelectorAll('.focus .ui-row-open')].find((b) => b.getAttribute('aria-label') === title);
    (row?.nextElementSibling as HTMLElement | null | undefined)?.focus({ preventScroll: true });
  });
}

/** Runs what a row asks. A task it finished can be taken back, and the amount the tap added with it. */
export function useRows() {
  const { dispatch } = useAppData();
  const [finished, setFinished] = useState<{ title: string; back: Command[] } | null>(null);
  const [error, setError] = useState('');

  const send = async (command: Command) => {
    setError('');
    const result = await dispatch(command);
    if (!result.ok) setError(result.error.message);
    return result.ok ? result : null;
  };
  const run: Run = async (task, command) => {
    setFinished(null);
    const restore = keepFocus(task.title);
    const result = await send(command);
    if (result) restore();
    if (!result?.events.some((e) => e.kind === 'task.completed')) return;
    const added = command.type === 'task.progress' && command.by !== undefined ? command.by : 0;
    setFinished({ title: task.title, back: [{ type: 'task.update', taskId: task.id, patch: { status: 'active' } }, ...(added ? [{ type: 'task.progress', taskId: task.id, by: -added } as const] : [])] });
  };
  const undo = async () => {
    if (!finished) return;
    const restore = keepFocus(finished.title);
    for (const [i, command] of finished.back.entries()) {
      // Once part of it has run, it is not offered again.
      if (!(await send(command))) return i ? setFinished(null) : undefined;
    }
    setFinished(null);
    restore();
  };

  const notice = (
    <>
      <p className="rhythm-error" role="alert">{error}</p>
      <div className={finished ? 'rhythm-archived' : 'visually-hidden'}>
        <p role="status">{finished ? `Finished: ${finished.title}` : ''}</p>
        {finished && <Button aria-label={`Undo: ${finished.title}`} onClick={() => void undo()}>Undo</Button>}
      </div>
    </>
  );
  return { run, notice };
}

export function taskRow(task: Task, project: Project | undefined, today: DayKey, onOpen: () => void, run: Run): RowProps {
  const line = taskLine(task, project?.name, today);
  const amount = task.amount ?? 0;
  const done = task.status === 'done';
  // What one tap adds. Nothing for a task without an amount, or one that already has enough: that tap finishes it.
  const step = task.target !== undefined && amount < task.target ? tapStep(task.step!, amount, task.target) : 0;
  const at = { taskId: task.id };
  const action: FillRowProps['action'] = done ? { name: `${task.title}: done, open`, onPress: onOpen }
    : task.status === 'parked' ? { name: `Resume ${task.title}`, mark: <PlayBoldIcon size={16} />, onPress: () => run(task, { type: 'task.update', patch: { status: 'active' }, ...at }) }
      : step ? { name: `Add ${step} ${unitFor(task.unit!, step)} to ${task.title}`, mark: <PlusBoldIcon size={16} />, onPress: () => run(task, { type: 'task.progress', by: step, ...at }) }
        : { name: `Finish ${task.title}`, onPress: () => run(task, { type: 'task.complete', ...at }) };
  return {
    key: task.id,
    icon: projectIcon(project),
    title: task.title,
    subtitle: line.text,
    late: line.late,
    share: task.target === undefined ? 0 : Math.min(1, amount / task.target),
    done,
    state: done ? 'Finished' : task.status === 'parked' ? 'Parked' : line.late ? 'Overdue' : 'Not finished',
    action,
    onOpen,
  };
}

export function projectRow(project: Project, tasks: Task[], today: DayKey, onOpen: () => void): RowProps {
  const { done, total, share } = projectShare(tasks);
  return {
    key: project.id,
    icon: projectIcon(project),
    title: project.name,
    subtitle: total ? `${done} of ${total} ${total === 1 ? 'task' : 'tasks'} finished` : 'No tasks yet',
    side: sideDue(tasks, today),
    share,
    // Grey is done: nothing left to fill.
    done: total > 0 && done === total,
    state: `${Math.round(share * 100)}% finished`,
    action: { name: `Open ${project.name}`, mark: <CaretRightIcon size={16} />, onPress: onOpen },
    onOpen,
  };
}
