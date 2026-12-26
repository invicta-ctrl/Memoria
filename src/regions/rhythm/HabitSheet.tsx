import { useRef, useState, type KeyboardEvent } from 'react';
import { useAppData } from '../../core/data-context';
import type { Command } from '../../core/commands';
import { lastDays } from '../../core/dates';
import { round2 } from '../../core/habit-commands';
import { habitDay, ticksFrom } from '../../core/habits';
import { href } from '../../core/router';
import { PencilIcon } from '../../components/icons';
import type { AppData, DayKey, Habit } from '../../core/types';
import { habitIcon, SkipIcon, StatisticsIcon, UndoTurnIcon } from './icons';
import { shortDay, weekdayName } from './logic';
import { MinusBoldIcon, PlusBoldIcon } from './parts/icons';
import { Ring } from './parts/Ring';
import { SleepForm } from './SleepGate';

/** One habit on one day: its ring, what can be done to it, and the week before it. */
export function HabitSheet({ data, habit, day, today, onEdit }: { data: AppData; habit: Habit; day: DayKey; today: DayKey; onEdit: () => void }) {
  const { dispatch } = useAppData();
  /** What would take back each change made since the sheet opened. */
  const [undo, setUndo] = useState<Command[][]>([]);
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState('');
  const number = useRef<HTMLButtonElement>(null);

  const state = habitDay(data, habit, day, today);
  const Icon = habitIcon(habit.icon);
  const sleeps = ticksFrom(habit, 'sleep.logged');
  const counts = !sleeps && state.target !== undefined;
  const amount = state.amount ?? 0;
  const at = { habitId: habit.id, date: day };
  // Adding an amount or marking it done takes a skip back, so undoing puts it back.
  const reskip: Command[] = state.skipped ? [{ type: 'habit.skip', skipped: true, ...at }] : [];

  const send = async (command: Command, back: Command[]) => {
    setError('');
    const result = await dispatch(command);
    if (!result.ok) return setError(result.error.message);
    setUndo((list) => [...list, back]);
  };
  const addTo = (next: number) => {
    if (next !== amount) void send({ type: 'habit.add', by: round2(next - amount), ...at }, [{ type: 'habit.add', by: round2(amount - next), ...at }, ...reskip]);
  };
  const takeBack = async () => {
    setError('');
    for (const command of undo.at(-1) ?? []) {
      const result = await dispatch(command);
      if (!result.ok) return setError(result.error.message);
    }
    setUndo((list) => list.slice(0, -1));
  };

  const save = () => {
    if (typed === null) return;
    const value = Number(typed);
    setTyped(null);
    if (!typed.trim() || value === amount) return;
    void send({ type: 'habit.set', amount: value, ...at }, [{ type: 'habit.add', by: round2(amount - value), ...at }, ...reskip]);
  };
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    save();
    requestAnimationFrame(() => number.current?.focus());
  };

  const main = () => {
    if (state.done) return <p className="hs-main hs-done">Done</p>;
    if (counts && amount < state.target!) {
      const left = round2(state.target! - amount);
      return <button type="button" className="hs-main" onClick={() => addTo(state.target!)}>+{left} {state.unit && state.unit.length <= 4 ? `${state.unit} ` : ''}to finish</button>;
    }
    // Undoing a tick clears the amount, so what was there is put back.
    const back: Command[] = [{ type: 'habit.toggle', ...at }, ...(counts && amount ? [{ type: 'habit.set', amount, ...at } as const] : []), ...reskip];
    return <button type="button" className="hs-main" onClick={() => void send({ type: 'habit.toggle', ...at }, back)}>Mark done</button>;
  };

  const week = lastDays(day, 7).map((d) => ({ day: d, ...habitDay(data, habit, d, today) }));
  const full = week.filter((d) => d.done).length;
  const skipped = week.filter((d) => d.skipped).length;

  return (
    <div className="hs">
      <div className="hs-actions">
        <a href={href('rhythm', 'statistics', habit.id)} aria-label="Statistics"><StatisticsIcon size={20} /></a>
        <button type="button" aria-label="Edit habit" onClick={onEdit}><PencilIcon size={20} /></button>
      </div>

      <div className="hs-dial">
        {counts && <button type="button" className="hs-step" aria-label={`Take away ${habit.step} ${habit.unit}`} disabled={amount <= 0} onClick={() => addTo(Math.max(0, round2(amount - habit.step!)))}><MinusBoldIcon size={22} /></button>}
        <Ring size={210} width={18} share={state.share} className="hs-ring">
          {state.target === undefined ? (
            <span className="hs-mark"><Icon size={64} filled={state.done} /><span>{state.done ? 'Done' : state.skipped ? 'Skipped' : 'Not done'}</span></span>
          ) : (
            <span className="hs-amount">
              {typed !== null ? (
                <input className="hs-number num" inputMode="decimal" aria-label={`Amount in ${state.unit}`} value={typed} autoFocus onFocus={(e) => e.target.select()} onChange={(e) => setTyped(e.target.value)} onBlur={save} onKeyDown={keys} />
              ) : counts ? (
                <button type="button" className="hs-number num" ref={number} aria-label={`${amount}, type the amount`} onClick={() => setTyped(String(amount))}>{amount}</button>
              ) : (
                <span className="hs-number num">{state.amount ?? '–'}</span>
              )}
              <span>of {state.target} {state.unit}</span>
            </span>
          )}
        </Ring>
        {counts && <button type="button" className="hs-step" aria-label={`Add ${habit.step} ${habit.unit}`} onClick={() => addTo(round2(amount + habit.step!))}><PlusBoldIcon size={22} /></button>}
      </div>
      {counts && <p className="hs-hint">{habit.step} {habit.unit} each tap. Tap the number to type it.</p>}
      <p className="rhythm-error" role="alert">{error}</p>

      <div className="hs-acts">
        <div className="hs-act">
          <button type="button" id={`hs-skip-${habit.id}`} disabled={state.done || (!state.planned && !state.skipped)} onClick={() => void send({ type: 'habit.skip', skipped: !state.skipped, ...at }, [{ type: 'habit.skip', skipped: state.skipped, ...at }])} aria-label={state.skipped ? 'Don’t skip' : 'Skip'}><SkipIcon size={21} /></button>
          <span aria-hidden>{state.skipped ? 'Don’t skip' : 'Skip'}</span>
        </div>
        <div className="hs-act">
          <button type="button" aria-label="Undo" disabled={!undo.length} onClick={() => void takeBack()}><UndoTurnIcon size={21} /></button>
          <span aria-hidden>Undo</span>
        </div>
        {main()}
      </div>

      {sleeps && <SleepForm data={data} day={day} onSaved={(back) => back && setUndo((list) => [...list, [back]])} />}

      <section className="hs-week" aria-label="Last 7 days">
        <p><span>Last 7 days</span><span>{full} full{skipped ? `, ${skipped} skipped` : ''}</span></p>
        <ol>
          {week.map((d) => {
            const letter = weekdayName(d.day)[0];
            const text = d.done ? 'done' : d.skipped ? 'skipped' : !d.planned ? 'not planned' : d.target ? `${d.amount ?? 0} of ${d.target} ${d.unit}` : 'not done';
            return (
              <li key={d.day}>
                <span aria-hidden>
                  {d.done ? <span className="ui-day ui-day-full">{letter}</span>
                    : d.skipped ? <span className="ui-day hs-skipped"><SkipIcon size={14} /></span>
                      : d.planned ? <Ring size={36} width={4} share={d.share} className={d.day === day ? 'ui-day hs-shown' : 'ui-day'}>{letter}</Ring>
                        : <span className="ui-day ui-day-quiet">{letter}</span>}
                </span>
                <span className="visually-hidden">{shortDay(d.day)}: {text}</span>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
