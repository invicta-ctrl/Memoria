import { PauseIcon, PlayIcon, PlusIcon, TrashIcon } from '../../components/icons';
import { useRef, useState, type FormEvent } from 'react';
import { Button, SelectField, TextField } from '../../components';
import { useAppData } from '../../core/data-context';
import { PILLAR_LABELS } from '../../core/rules';
import type { Project, Task } from '../../core/types';

/** The text fields a new task and an edited one share. */
function TaskFields({ title, onTitle, titleError, delegateTo, onDelegate, due, onDue }: { title: string; onTitle: (v: string) => void; titleError: string; delegateTo: string; onDelegate: (v: string) => void; due: string; onDue: (v: string) => void }) {
  return (
    <>
      <TextField label="Task" value={title} onChange={(e) => onTitle(e.target.value)} error={titleError} enterKeyHint="done" />
      <div className="focus-fields">
        <TextField label="Delegate to" hint="Optional" value={delegateTo} onChange={(e) => onDelegate(e.target.value)} autoComplete="off" />
        <TextField label="Due date" hint="Optional" type="date" value={due} onChange={(e) => onDue(e.target.value)} />
      </div>
    </>
  );
}

export function AddTask({ projects, onAdded }: { projects: Project[]; onAdded: (title: string) => void }) {
  const { dispatch } = useAppData();
  const [projectId, setProjectId] = useState(projects[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [delegateTo, setDelegate] = useState('');
  const [due, setDue] = useState('');
  const [titleError, setTitleError] = useState('');
  const [error, setError] = useState('');
  const busy = useRef(false);
  const tracks = [...new Set(projects.map((p) => p.track))];
  const options = (list: Project[]) => list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy.current) return;
    setTitleError('');
    setError('');
    if (!title.trim()) return setTitleError('Name the task.');
    busy.current = true;
    const result = await dispatch({ type: 'task.add', projectId, title, delegateTo, ...(due ? { due } : {}) });
    busy.current = false;
    // A refusal keeps what was typed.
    if (!result.ok) return setError(result.error.message);
    setTitle('');
    setDelegate('');
    setDue('');
    onAdded(title.trim());
  };

  return (
    <form className="focus-form" onSubmit={(e) => void submit(e)} noValidate>
      {projects.length > 1 && (
        <SelectField label="Project" value={projectId} onChange={(e) => { setProjectId(e.target.value); setError(''); }}>
          {tracks.length > 1
            ? tracks.map((track) => <optgroup key={track} label={PILLAR_LABELS[track]}>{options(projects.filter((p) => p.track === track))}</optgroup>)
            : options(projects)}
        </SelectField>
      )}
      <TaskFields title={title} onTitle={(v) => { setTitle(v); setTitleError(''); setError(''); }} titleError={titleError} delegateTo={delegateTo} onDelegate={setDelegate} due={due} onDue={setDue} />
      <p className="focus-error" role="alert">{error}</p>
      <Button type="submit" variant="primary" icon={PlusIcon} block>Add task</Button>
    </form>
  );
}

export function EditTask({ task, onDone }: { task: Task; onDone: () => void }) {
  const { dispatch } = useAppData();
  const [title, setTitle] = useState(task.title);
  const [delegateTo, setDelegate] = useState(task.delegateTo ?? '');
  const [due, setDue] = useState(task.due ?? '');
  const [titleError, setTitleError] = useState('');
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const active = task.status === 'active';

  const send = async (command: Parameters<typeof dispatch>[0]) => {
    setError('');
    const result = await dispatch(command);
    if (result.ok) onDone();
    else setError(result.error.message);
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return setTitleError('Name the task.');
    void send({ type: 'task.update', taskId: task.id, patch: { title, due: due || null, delegateTo: delegateTo || null } });
  };

  return (
    <form className="focus-form" onSubmit={save} noValidate>
      <TaskFields title={title} onTitle={(v) => { setTitle(v); setTitleError(''); }} titleError={titleError} delegateTo={delegateTo} onDelegate={setDelegate} due={due} onDue={setDue} />
      <p className="focus-error" role="alert">{error}</p>
      <Button type="submit" variant="primary" block>Save</Button>
      <div className="focus-actions">
        <Button icon={active ? PauseIcon : PlayIcon} onClick={() => void send({ type: 'task.update', taskId: task.id, patch: { status: active ? 'parked' : 'active' } })}>
          {active ? 'Park' : task.status === 'done' ? 'Reopen' : 'Resume'}
        </Button>
        <Button variant={confirming ? 'destructive' : 'plain'} icon={TrashIcon} onClick={() => (confirming ? void send({ type: 'task.remove', taskId: task.id }) : setConfirming(true))}>
          {confirming ? 'Confirm delete' : 'Delete'}
        </Button>
      </div>
    </form>
  );
}
