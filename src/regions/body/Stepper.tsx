// A number with minus and plus around a value that can also be typed. A time shows and takes m:ss or seconds.
import { useId, useState } from 'react';
import { MinusIcon, PlusIcon } from '../../components/icons';
import { formatClock } from '../../core/countdown';
import { inLimit, LIMITS, type Limit } from '../../core/workouts';

const STEP: Record<Limit, number> = { sets: 1, reps: 1, seconds: 5, restSec: 15, loadKg: 2.5 };
const RANGE: Record<Limit, string> = {
  sets: 'A whole number from 1 to 20.',
  reps: 'A whole number from 1 to 1000.',
  seconds: 'From 5 to 3600 seconds.',
  restSec: 'From 0:00 to 15:00.',
  loadKg: 'From 0 to 1000 kg.',
};

/** The typed number, NaN when it is not one. A time also takes "1:30". */
function read(text: string, time: boolean): number {
  const clock = /^(\d+):([0-5]?\d)$/.exec(text.trim());
  if (time && clock) return Number(clock[1]) * 60 + Number(clock[2]);
  const n = text.trim() ? Number(text.trim().replace(',', '.')) : Number.NaN;
  return Number.isFinite(n) ? n : Number.NaN;
}

export function Stepper({ label, what, limit, value, onChange }: {
  /** Shown above. Without one, what stands beside it says what it is. */
  label?: string;
  /** What the buttons and the field act on, for a screen reader. */
  what: string;
  limit: Limit;
  /** undefined only for a weight, which may be empty. */
  value: number | undefined;
  onChange: (value: number | undefined) => void;
}) {
  const id = useId();
  // What is being typed, until the field is left.
  const [text, setText] = useState<string | null>(null);
  const time = limit === 'restSec';
  const weight = limit === 'loadKg';
  const [min, max] = LIMITS[limit];
  const shown = text ?? (value === undefined ? '' : time ? formatClock(value) : String(value));
  const bad = (value !== undefined && !inLimit(limit, value)) || (text !== null && text.trim() !== '' && Number.isNaN(read(text, time)));
  const atMin = value === undefined ? weight : !weight && value <= min;

  const step = (by: 1 | -1) => {
    setText(null);
    if (value === undefined) return onChange(by > 0 ? STEP[limit] : weight ? undefined : min);
    // A weight taken down from nothing is empty again.
    if (by < 0 && weight && value <= min) return onChange(undefined);
    onChange(Math.min(max, Math.max(min, Math.round((value + by * STEP[limit]) * 100) / 100)));
  };

  return (
    <div className="body-stepper">
      {label && <label htmlFor={id} className="body-stepper-label">{label}{weight && <span className="body-stepper-kg"> (kg)</span>}</label>}
      <div className="body-step">
        <button type="button" aria-label={`Less, ${what}`} aria-disabled={atMin || undefined} onClick={() => step(-1)}><MinusIcon size={20} /></button>
        <span className="body-step-value">
          <input
            id={id}
            className="num"
            inputMode={time ? 'text' : weight ? 'decimal' : 'numeric'}
            autoComplete="off"
            enterKeyHint="done"
            aria-label={what}
            aria-invalid={bad || undefined}
            aria-describedby={bad ? `${id}-error` : undefined}
            placeholder={weight ? 'None' : undefined}
            // As wide as its digits, so that the unit stands right after them.
            data-unit={weight && shown !== '' ? '' : undefined}
            style={weight && shown !== '' ? { width: `${shown.length}ch` } : undefined}
            value={shown}
            onFocus={(event) => event.target.select()}
            onBlur={() => setText(null)}
            onChange={(event) => {
              const next = event.target.value;
              setText(next);
              const n = read(next, time);
              if (!Number.isNaN(n)) onChange(n);
              else if (weight && !next.trim()) onChange(undefined);
            }}
          />
          {weight && shown !== '' && <span className="body-step-unit" aria-hidden>kg</span>}
        </span>
        <button type="button" aria-label={`More, ${what}`} aria-disabled={(value !== undefined && value >= max) || undefined} onClick={() => step(1)}><PlusIcon size={20} /></button>
      </div>
      {bad && <p className="body-error" id={`${id}-error`} role="alert">{RANGE[limit]}</p>}
    </div>
  );
}
