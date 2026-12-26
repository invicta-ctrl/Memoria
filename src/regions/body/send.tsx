// Sending a command and saying what became of it.
import { useState, type ReactNode } from 'react';
import type { Command } from '../../core/commands';
import { useAppData } from '../../core/data-context';

export function useSend() {
  const { dispatch } = useAppData();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const send = async (command: Command, done = ''): Promise<boolean> => {
    setStatus('');
    setError('');
    const result = await dispatch(command);
    if (result.ok) setStatus(done);
    else setError(result.error.message);
    return result.ok;
  };
  return { send, status, error, setError };
}

/** Both stay on the page while empty, so a message is announced when it comes. */
export function Outcome({ status, error }: { status: string; error: string }) {
  return (
    <>
      <p className="body-note" role="status">{status}</p>
      <p className="body-error" role="alert">{error}</p>
    </>
  );
}

/** A row of choices, one or several. The boxes and dots are real inputs, so keys and screen readers work as they should. */
export function Choices<T extends string | number>({ label, options, picked, onPick, many, hint }: { label: string; options: { value: T; label: ReactNode }[]; picked: T[]; onPick: (next: T[]) => void; many?: boolean; hint?: string }) {
  return (
    <fieldset className="body-choices">
      <legend>{label}</legend>
      <div>
        {options.map((option) => {
          const on = picked.includes(option.value);
          return (
            <label key={option.value} className="body-choice">
              <input type={many ? 'checkbox' : 'radio'} name={many ? undefined : label} checked={on} onChange={() => onPick(many ? (on ? picked.filter((v) => v !== option.value) : [...picked, option.value]) : [option.value])} />
              <span>{option.label}</span>
            </label>
          );
        })}
      </div>
      {hint && <p className="body-note">{hint}</p>}
    </fieldset>
  );
}

const EFFORTS = Array.from({ length: 10 }, (_, i) => ({ value: i + 1, label: String(i + 1) }));

export const Effort = ({ value, onChange }: { value?: number; onChange: (value: number) => void }) => (
  <Choices label="How hard was it? 1 to 10" options={EFFORTS} picked={value ? [value] : []} onPick={([next]) => { if (next) onChange(next); }} hint="At 8, you had about two reps left." />
);
