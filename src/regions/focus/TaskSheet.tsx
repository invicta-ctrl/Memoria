// One task, drawn as a habit's sheet is: its ring, what can be done to it, and when and with whom.
import { useRef, useState, type Dispatch, type KeyboardEvent, type SetStateAction } from 'react';
import { Button } from '../../components';
import { CaretRightIcon, PencilIcon } from '../../components/icons';
import type { Command } from '../../core/commands';
import { useAppData } from '../../core/data-context';
import { round2 } from '../../core/habit-commands';
import { href } from '../../core/router';
import type { Task } from '../../core/types';
import { MinusBoldIcon, PlusBoldIcon } from '../rhythm/parts/icons';
import { Ring } from '../rhythm/parts/Ring';
import type { View } from './FocusSheet';
import { MoveIcon, StatisticsIcon, UndoTurnIcon } from './icons';
import { dueDate, unitFor } from './logic';

interface Props {
  task: Task;
  /** What would take back each change made since the sheet opened. Held above, so the task's form does not lose it. */
  undo: Command[][];
  setUndo: Dispatch<SetStateAction<Command[][]>>;
  onEdit: (field?: Extract<View, { kind: 'edit' }>['field']) => void;
}

export function TaskSheet({ task, undo, setUndo, onEdit }: Props) {
  const { dispatch } = useAppData();
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState('');
  const number = useRef<HTMLButtonElement>(null);

  const { target, unit, step } = task;
  const amount = task.amount ?? 0;
  const at = { taskId: task.id };
  const open = task.status === 'active';
  const reopen: Command = { type: 'task.update', patch: { status: 'active' }, ...at };

  const send = async (command: Command, back: Command[]) => {
    setError('');
    const result = await dispatch(command);
    if (!result.ok) return setError(result.error.message);
    if (back.length) setUndo((list) => [...list, back]);
  };
  // An amount that reaches the target finishes the task, so taking it back opens it first.
  const backTo = (next: number): Command[] => [...(next >= target! ? [reopen] : []), { type: 'task.progress', by: round2(amount - next), ...at }];
  const addTo = (next: number) => {
    if (next !== amount) void send({ type: 'task.progress', by: round2(next - amount), ...at }, backTo(next));
  };
  const takeBack = async () => {
    setError('');
    for (const [i, command] of (undo.at(-1) ?? []).entries()) {
      const result = await dispatch(command);
      if (!result.ok) {
        // Once part of a step has run, the step is not offered again.
        if (i) setUndo((list) => list.slice(0, -1));
        return setError(result.error.message);
      }
    }
    setUndo((list) => list.slice(0, -1));
  };
  const save = () => {
    if (typed === null) return;
    const value = round2(Number(typed));
    setTyped(null);
    if (!typed.trim() || value === amount) return;
    void send({ type: 'task.progress', amount: value, ...at }, backTo(value));
  };
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    save();
    requestAnimationFrame(() => number.current?.focus());
  };

  const main = () => {
    if (!open) return <button type="button" className="hs-main hs-done" onClick={() => void send(reopen, [])}>{task.status === 'done' ? 'Reopen' : 'Resume'}</button>;
    if (target !== undefined && amount < target) {
      return <button type="button" className="hs-main" onClick={() => addTo(target)}>+{round2(target - amount)} {unit!.length <= 4 ? `${unit} ` : ''}to finish</button>;
    }
    return <button type="button" className="hs-main" onClick={() => void send({ type: 'task.complete', ...at }, [reopen])}>Mark finished</button>;
  };

  const fact = (label: string, value: string, field: 'due' | 'with') => (
    <button type="button" onClick={() => onEdit(field)}>
      <span>{label}</span> <b className="num">{value}</b><CaretRightIcon size={14} />
    </button>
  );

  return (
    <div className="hs">
      <div className="hs-actions">
        <a href={href('focus', 'statistics', task.projectId)} aria-label="Statistics"><StatisticsIcon size={20} /></a>
        <button type="button" aria-label="Edit task" onClick={() => onEdit()}><PencilIcon size={20} /></button>
      </div>

      {target !== undefined && (
        <>
          <div className="hs-dial">
            <button type="button" className="hs-step" aria-label={`Take away ${step} ${unitFor(unit!, step!)}`} disabled={!open || amount <= 0} onClick={() => addTo(Math.max(0, round2(amount - step!)))}><MinusBoldIcon size={22} /></button>
            <Ring size={210} width={18} share={task.status === 'done' ? 1 : Math.min(1, amount / target)} className="hs-ring">
              <span className="hs-amount">
                {typed !== null ? (
                  <input className="hs-number num" inputMode="decimal" aria-label={`Amount in ${unit}`} value={typed} autoFocus onFocus={(e) => e.target.select()} onChange={(e) => setTyped(e.target.value)} onBlur={save} onKeyDown={keys} />
                ) : open ? (
                  <button type="button" className="hs-number num" ref={number} aria-label={`${amount}, type the amount`} onClick={() => setTyped(String(amount))}>{amount}</button>
                ) : (
                  <span className="hs-number num">{amount}</span>
                )}
                <span>of {target} {unit}</span>
              </span>
            </Ring>
            <button type="button" className="hs-step" aria-label={`Add ${step} ${unitFor(unit!, step!)}`} disabled={!open} onClick={() => addTo(round2(amount + step!))}><PlusBoldIcon size={22} /></button>
          </div>
          {open && <p className="hs-hint">{step} {unitFor(unit!, step!)} each tap. Tap the number to type it.</p>}
        </>
      )}
      <p className="rhythm-error" role="alert">{error}</p>

      <div className="hs-acts">
        <div className="hs-act">
          <button type="button" aria-label="Move" onClick={() => onEdit('due')}><MoveIcon size={21} /></button>
          <span aria-hidden>Move</span>
        </div>
        <div className="hs-act">
          <button type="button" aria-label="Undo" disabled={!undo.length} onClick={() => void takeBack()}><UndoTurnIcon size={21} /></button>
          <span aria-hidden>Undo</span>
        </div>
        {main()}
      </div>
      {target === undefined && open && <Button className="focus-add-amount" variant="plain" onClick={() => onEdit('amount')}>Add an amount</Button>}

      <div className="focus-facts">
        {fact('Due', task.due ? dueDate(task.due) : 'No date', 'due')}
        {fact('With', task.delegateTo ?? 'Only me', 'with')}
      </div>
    </div>
  );
}
