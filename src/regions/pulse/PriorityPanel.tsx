import { CheckIcon, PencilIcon, UndoIcon } from '../../components/icons';
import { useRef, useState, type FormEvent } from 'react';
import { Button, SelectField, TextField } from '../../components';
import { useAppData } from '../../core/data-context';
import type { AppData, DayKey } from '../../core/types';

export function PriorityPanel({ data, today }: { data: AppData; today: DayKey }) {
  const { dispatch } = useAppData();
  // A priority belongs to its day; yesterday's is not shown.
  const priority = data.priority?.date === today ? data.priority : null;
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [taskId, setTaskId] = useState('');
  const [error, setError] = useState('');
  const refocus = useRef(false);
  // The linked task is listed even when it is no longer active, so the link shows and can be removed.
  const tasks = data.focus.tasks.filter((t) => t.status === 'active' || t.id === priority?.taskId);
  const form = editing || !priority;

  const edit = () => {
    setTitle(priority?.title ?? '');
    setTaskId(priority?.taskId ?? '');
    setError('');
    setEditing(true);
  };
  const close = () => {
    refocus.current = true;
    setEditing(false);
    setTitle('');
    setTaskId('');
    setError('');
  };

  async function save(event: FormEvent) {
    event.preventDefault();
    // Saving unchanged words must not reopen a finished priority.
    if (priority && title.trim() === priority.title && taskId === (priority.taskId ?? '')) return close();
    // A linked task that was since removed cannot be linked again.
    const link = data.focus.tasks.some((t) => t.id === taskId) ? taskId : '';
    const result = await dispatch({ type: 'priority.set', title, ...(link ? { taskId: link } : {}) });
    if (result.ok) close();
    else setError(result.error.message);
  }

  async function toggle(done: boolean) {
    const result = await dispatch({ type: 'priority.toggle', done });
    setError(result.ok ? '' : result.error.message);
  }

  return (
    <section aria-label="Top priority">
      <div className="head"><h2>Current mission</h2></div>
      <div className="card pulse-priority" data-done={!form && priority.done ? '' : undefined}>
        {form ? (
          <form className="pulse-stack" onSubmit={save} noValidate>
            {!priority && <p className="pulse-quiet">No mission yet</p>}
            <TextField label="The one thing for today" value={title} onChange={(e) => setTitle(e.target.value)} error={error} autoFocus={editing} enterKeyHint="done" />
            {tasks.length > 0 && (
              <SelectField
                label="Or take a Focus task"
                value={taskId}
                onChange={(e) => {
                  setTaskId(e.target.value);
                  const task = tasks.find((t) => t.id === e.target.value);
                  if (task) setTitle(task.title);
                }}
              >
                <option value="">None</option>
                {tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
              </SelectField>
            )}
            <div className="pulse-actions">
              <Button type="submit" variant="primary">{priority ? 'Save priority' : 'Set priority'}</Button>
              {priority && <Button variant="plain" onClick={close}>Cancel</Button>}
            </div>
          </form>
        ) : (
          <div className="pulse-stack">
            <h3 className={priority.done ? 'pulse-title pulse-done' : 'pulse-title'} tabIndex={-1}>{priority.title}</h3>
            <p className="pulse-quiet" role="status">{priority.done ? 'Today’s one thing, done' : 'Today’s one thing'}</p>
            {priority.taskId && <p className="pulse-quiet pulse-caption">Marking it done finishes its Focus task too.</p>}
            <div className="pulse-actions">
              <Button className="pulse-mark" variant={priority.done ? 'secondary' : 'primary'} icon={priority.done ? UndoIcon : CheckIcon} onClick={() => toggle(!priority.done)}>
                {priority.done ? 'Not done yet' : 'Mark done'}
              </Button>
              <Button
                icon={PencilIcon}
                onClick={edit}
                ref={(el) => {
                  if (el && refocus.current) {
                    refocus.current = false;
                    el.focus();
                  }
                }}
              >
                Edit
              </Button>
            </div>
            {error && <p className="field-error" role="alert">{error}</p>}
          </div>
        )}
      </div>
    </section>
  );
}
