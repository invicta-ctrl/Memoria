import { useState } from 'react';
import { Button, SegmentedControl } from '../../components';
import { formatClock, useCountdown } from '../../core/countdown';
import { useAppData } from '../../core/data-context';
import type { DayKey, ResetSession } from '../../core/types';
import { RESET_MINUTES, resetsOn } from './logic';

const OPTIONS = RESET_MINUTES.map((m) => ({ value: String(m), label: `${m} min` }));

export function ResetTimer({ resets, today }: { resets: ResetSession[]; today: DayKey }) {
  const { dispatch } = useAppData();
  const [minutes, setMinutes] = useState('3');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  /** Minutes of a finished reset that could not be recorded. */
  const [unsaved, setUnsaved] = useState<number | null>(null);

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
  // The length cannot change while the timer runs, so `minutes` is still the one that was started.
  const timer = useCountdown(() => void record(Number(minutes)));
  const count = resetsOn(resets, today);

  const press = () => {
    setError('');
    setUnsaved(null);
    if (timer.running) {
      timer.stop();
      setStatus('Reset cancelled. Nothing was recorded.');
    } else {
      timer.start(Number(minutes) * 60);
      setStatus(`${minutes} minute reset started.`);
    }
  };

  return (
    <section aria-labelledby="rhythm-reset">
      <h2 className="group-header" id="rhythm-reset">Mental reset</h2>
      <div className="rhythm-panel">
        <fieldset className="rhythm-lock" disabled={timer.running}>
          <SegmentedControl label="Reset length" options={OPTIONS} value={minutes} onChange={(v) => { setMinutes(v); setStatus(''); }} />
        </fieldset>
        <div className="rhythm-clock num" role="timer" aria-label="Time left">{formatClock(timer.running ? timer.remaining : Number(minutes) * 60)}</div>
        <Button variant={timer.running ? 'secondary' : 'primary'} block onClick={press}>{timer.running ? 'Cancel reset' : 'Start reset'}</Button>
        <p className="rhythm-note" role="status">{status}</p>
        <p className="rhythm-error" role="alert">{error}</p>
        {unsaved !== null && <Button block onClick={() => void record(unsaved)}>Try saving again</Button>}
      </div>
      <p className="group-footer"><span className="num">{count}</span> {count === 1 ? 'reset' : 'resets'} today. Leaving this screen cancels a running timer.</p>
    </section>
  );
}
