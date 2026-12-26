import { useRef, useState } from 'react';
import { Button } from '../../components';
import { formatClock, useCountdown } from '../../core/countdown';
import { useAppData } from '../../core/data-context';
import type { DayKey, ResetSession } from '../../core/types';
import { RESET_MINUTES, resetsOn, resetsText } from './logic';
import { Ring } from './parts/Ring';

/** The mental reset's countdown. The screen holds it, so that the habit's row can start it too. */
export function useReset() {
  const { dispatch } = useAppData();
  const [minutes, setMinutes] = useState(5);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  /** Minutes of a finished reset that could not be recorded. */
  const [unsaved, setUnsaved] = useState<number | null>(null);
  const card = useRef<HTMLElement>(null);

  const record = async (length: number) => {
    setError('');
    const result = await dispatch({ type: 'reset.complete', minutes: length });
    if (!result.ok) {
      setUnsaved(length);
      setStatus('');
      return setError(result.error.message);
    }
    setUnsaved(null);
    setStatus(`${length} minute reset finished and recorded.`);
  };
  // No other length can be picked while the timer runs, so `minutes` is still the one that was started.
  const timer = useCountdown(() => void record(minutes));

  const start = (length = minutes) => {
    card.current?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    if (timer.running) return;
    setMinutes(length);
    setError('');
    setUnsaved(null);
    timer.start(length * 60);
    setStatus(`${length} minute reset started. Leaving this screen cancels it.`);
  };
  const cancel = () => {
    timer.stop();
    setStatus('Reset cancelled. Nothing was recorded.');
  };
  return { card, minutes, timer, status, error, unsaved, start, cancel, record };
}

export function ResetCard({ reset, resets, today }: { reset: ReturnType<typeof useReset>; resets: ResetSession[]; today: DayKey }) {
  const { card, minutes, timer, status, error, unsaved, start, cancel, record } = reset;
  return (
    <section className="ui-card rhythm-reset" aria-labelledby="rhythm-reset" ref={card}>
      <div className="rhythm-reset-top">
        <h2 id="rhythm-reset">Mental reset</h2>
        <p>{resetsText(resetsOn(resets, today))}</p>
      </div>
      {timer.running ? (
        <div className="rhythm-reset-run">
          {/* The share of the chosen length still to go. The clock inside carries the value. */}
          <Ring size={168} width={10} share={timer.remaining / (minutes * 60)} className="rhythm-reset-ring">
            <span className="rhythm-clock num" role="timer" aria-label="Time left">{formatClock(timer.remaining)}</span>
          </Ring>
          <Button block onClick={cancel}>Cancel reset</Button>
        </div>
      ) : (
        <div className="rhythm-reset-lengths">
          {RESET_MINUTES.map((m) => (
            <button type="button" key={m} data-on={m === minutes || undefined} onClick={() => start(m)}>
              <span className="visually-hidden">Start </span>{m} min<span className="visually-hidden"> reset</span>
            </button>
          ))}
        </div>
      )}
      <p className="rhythm-note" role="status">{status}</p>
      <p className="rhythm-error" role="alert">{error}</p>
      {unsaved !== null && <Button block onClick={() => void record(unsaved)}>Try saving again</Button>}
    </section>
  );
}
