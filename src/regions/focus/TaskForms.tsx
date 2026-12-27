import { PauseIcon, PlayIcon, PlusIcon, TrashIcon } from '../../components/icons';
import { useRef, useState, type FormEvent } from 'react';
import type { Command } from '../../core/commands';
import { Button, SegmentedControl, SelectField, TextField } from '../../components';
import { useAppData } from '../../core/data-context';
import { PILLAR_LABELS } from '../../core/rules';
import type { MemoryEvent, Project, Task } from '../../core/types';
import type { View } from './FocusSheet';

const KINDS: { value: 'done' | 'amount'; label: string }[] = [
  { value: 'done', label: 'Just done' },
  { value: 'amount', label: 'An amount' },
];

interface Draft {
  title: string;
  delegateTo: string;
  due: string;
  kind: 'done' | 'amount';
  target: string;
  unit: string;
  step: string;
}

const draftOf = (task?: Task, amount = task?.target !== undefined): Draft => ({
  title: task?.title ?? '',
  delegateTo: task?.delegateTo ?? '',
  due: task?.due ?? '',
  kind: amount ? 'amount' : 'done',
  target: String(task?.target ?? ''),
  unit: task?.unit ?? '',
  step: String(task?.step ?? ''),
});

const amountOf = (draft: Draft) => ({ target: Number(draft.target), unit: draft.unit, step: Number(draft.step) });

/** The fields a new task and an edited one share. `first` takes the focus when it opens. */
function TaskFields({ draft, set, titleError, first }: { draft: Draft; set: (patch: Partial<Draft>) => void; titleError: string; first?: Extract<View, { kind: 'edit' }>['field'] }) {
  const field = (key: keyof Draft) => (e: { target: { value: string } }) => set({ [key]: e.target.value });
  return (
    <>
      <TextField label="Task" value={draft.title} onChange={field('title')} error={titleError} enterKeyHint="done" />
      <div className="focus-fields">
        <TextField label="Delegate to" hint="Optional" value={draft.delegateTo} onChange={field('delegateTo')} autoComplete="off" autoFocus={first === 'with'} />
        <TextField label="Due date" hint="Optional" type="date" value={draft.due} onChange={field('due')} autoFocus={first === 'due'} />
      </div>
      <SegmentedControl label="What counts as done" options={KINDS} value={draft.kind} onChange={(kind) => set({ kind })} />
      {draft.kind === 'amount' && (
        <div className="hf-amount">
          <TextField label="Target" type="number" inputMode="decimal" min={0} step="any" value={draft.target} onChange={field('target')} autoFocus={first === 'amount'} />
          <TextField label="Unit" value={draft.unit} maxLength={12} onChange={field('unit')} />
          <TextField label="Each tap" type="number" inputMode="decimal" min={0} step="any" value={draft.step} onChange={field('step')} />
        </div>
      )}
    </>
  );
}

function useDraft(start: () => Draft) {
  const [draft, setDraft] = useState(start);
  const [titleError, setTitleError] = useState('');
  const [error, setError] = useState('');
  const set = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setTitleError('');
    setError('');
  };
  return { draft, set, titleError, setTitleError, error, setError };
}

export function AddTask({ projects, onAdded }: { projects: Project[]; onAdded: () => void }) {
  const { dispatch } = useAppData();
  const [projectId, setProjectId] = useState(projects[0]?.id ?? '');
  const { draft, set, titleError, setTitleError, error, setError } = useDraft(() => draftOf());
  const busy = useRef(false);
  const tracks = [...new Set(projects.map((p) => p.track))];
  const options = (list: Project[]) => list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy.current) return;
    if (!draft.title.trim()) return setTitleError('Name the task.');
    busy.current = true;
    const result = await dispatch({ type: 'task.add', projectId, title: draft.title, delegateTo: draft.delegateTo, ...(draft.due ? { due: draft.due } : {}), ...(draft.kind === 'amount' ? amountOf(draft) : {}) });
    busy.current = false;
    // A refusal keeps what was typed.
    if (!result.ok) return setError(result.error.message);
    onAdded();
  };

  if (!projects.length) return <p className="focus-about">There are no projects to add to. Restoring a copy from Core brings them back.</p>;

  return (
    <form className="focus-form" onSubmit={(e) => void submit(e)} noValidate>
      {projects.length > 1 && (
        <SelectField label="Project" value={projectId} onChange={(e) => { setProjectId(e.target.value); setError(''); }}>
          {tracks.length > 1
            ? tracks.map((track) => <optgroup key={track} label={PILLAR_LABELS[track]}>{options(projects.filter((p) => p.track === track))}</optgroup>)
            : options(projects)}
        </SelectField>
      )}
      <TaskFields draft={draft} set={set} titleError={titleError} />
      <p className="focus-error" role="alert">{error}</p>
      <Button type="submit" variant="primary" icon={PlusIcon} block>Add task</Button>
    </form>
  );
}

interface EditProps {
  task: Task;
  field?: Extract<View, { kind: 'edit' }>['field'];
  /** Saved. `back` reopens a task that a lowered target finished, with the amount it asked for before. */
  onSaved: (back?: Command) => void;
  /** Parked, resumed or deleted. */
  onDone: () => void;
}

export function EditTask({ task, field, onSaved, onDone }: EditProps) {
  const { dispatch } = useAppData();
  const { draft, set, titleError, setTitleError, error, setError } = useDraft(() => draftOf(task, field === 'amount' || task.target !== undefined));
  const [confirming, setConfirming] = useState(false);
  const active = task.status === 'active';

  const send = async (command: Command, then: (events: MemoryEvent[]) => void = onDone) => {
    setError('');
    const result = await dispatch(command);
    if (result.ok) then(result.events);
    else setError(result.error.message);
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.title.trim()) return setTitleError('Name the task.');
    const amount = draft.kind === 'amount' ? amountOf(draft) : task.target !== undefined ? { target: null, unit: null, step: null } : {};
    const back: Command = { type: 'task.update', taskId: task.id, patch: { status: 'active', target: task.target, unit: task.unit, step: task.step } };
    void send(
      { type: 'task.update', taskId: task.id, patch: { title: draft.title, due: draft.due || null, delegateTo: draft.delegateTo || null, ...amount } },
      (events) => onSaved(events.some((e) => e.kind === 'task.completed') ? back : undefined),
    );
  };

  return (
    <form className="focus-form" onSubmit={save} noValidate>
      <TaskFields draft={draft} set={set} titleError={titleError} first={field} />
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
