import { useState, type FormEvent } from 'react';
import { Button, SegmentedControl, TextField } from '../../components';
import { useAppData } from '../../core/data-context';
import { HABIT_ICONS } from '../../core/habit-commands';
import type { AppData, Habit, HabitIcon } from '../../core/types';
import { habitIcon } from './icons';

const WEEK = [1, 2, 3, 4, 5, 6, 0];
const NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const KINDS: { value: 'done' | 'amount'; label: string }[] = [
  { value: 'done', label: 'Just done' },
  { value: 'amount', label: 'An amount' },
];

/** A new habit, or one being edited. Its words stay until it is saved or the sheet is closed. */
export function HabitForm({ data, habit, onSaved, onArchive }: { data: AppData; habit?: Habit; onSaved: () => void; onArchive: (habit: Habit) => void }) {
  const { dispatch } = useAppData();
  const [label, setLabel] = useState(habit?.label ?? '');
  const [icon, setIcon] = useState<HabitIcon>(habit?.icon ?? 'star');
  const [kind, setKind] = useState<'done' | 'amount'>(habit?.target === undefined ? 'done' : 'amount');
  const [target, setTarget] = useState(String(habit?.target ?? ''));
  const [unit, setUnit] = useState(habit?.unit ?? '');
  const [step, setStep] = useState(String(habit?.step ?? ''));
  const [days, setDays] = useState<number[]>(habit?.days ?? WEEK);
  const [error, setError] = useState('');
  const ticks = habit !== undefined && data.rhythm.habits.some((h) => h.id === habit.id && h.autoTick.length > 0);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const amount = kind === 'amount' && !ticks ? { target: Number(target), unit, step: Number(step) } : {};
    const result = await dispatch({ type: 'habit.save', habit: { ...(habit ? { id: habit.id } : {}), label, icon, days, ...amount } });
    if (!result.ok) return setError(result.error.message);
    onSaved();
  };
  const field = (set: (value: string) => void) => (e: { target: { value: string } }) => { set(e.target.value); setError(''); };

  return (
    <form className="hf" onSubmit={(e) => void submit(e)} noValidate>
      <TextField label="Name" value={label} maxLength={60} onChange={field(setLabel)} />
      <fieldset>
        <legend>Icon</legend>
        <div className="hf-icons">
          {HABIT_ICONS.map((name) => {
            const Icon = habitIcon(name);
            return (
              <label key={name}>
                <input type="radio" name="habit-icon" value={name} checked={icon === name} onChange={() => setIcon(name)} />
                <Icon size={24} filled={icon === name} />
                <span className="visually-hidden">{name.replace('-', ' and ')}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {!ticks && <SegmentedControl label="What counts as done" options={KINDS} value={kind} onChange={(v) => { setKind(v); setError(''); }} />}
      {!ticks && kind === 'amount' && (
        <div className="hf-amount">
          <TextField label="Target" type="number" inputMode="decimal" min={0} step="any" value={target} onChange={field(setTarget)} />
          <TextField label="Unit" value={unit} maxLength={12} onChange={field(setUnit)} />
          <TextField label="Each tap" type="number" inputMode="decimal" min={0} step="any" value={step} onChange={field(setStep)} />
        </div>
      )}
      <fieldset>
        <legend>Days</legend>
        <div className="hf-days">
          {WEEK.map((d) => (
            <button type="button" key={d} aria-label={NAMES[d]} aria-pressed={days.includes(d)} onClick={() => { setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d]); setError(''); }}>{NAMES[d]![0]}</button>
          ))}
        </div>
      </fieldset>
      <p className="rhythm-error" role="alert">{error}</p>
      <Button type="submit" variant="primary" block>Save</Button>
      {habit && (
        <>
          <Button block onClick={() => onArchive(habit)}>Archive habit</Button>
          <p className="rhythm-note">Archiving hides it and keeps its history.</p>
        </>
      )}
    </form>
  );
}
