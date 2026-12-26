import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, Meter, Pill, SegmentedControl, TextField } from '../../components';
import { useAppData } from '../../core/data-context';
import { SLEEP_GATE_HOURS } from '../../core/rules';
import type { AppData, DayKey, SleepLog } from '../../core/types';
import { parseHours } from './logic';

const QUALITY: { value: SleepLog['quality']; label: string }[] = [
  { value: 'sharp', label: 'Sharp' },
  { value: 'ok', label: 'OK' },
  { value: 'foggy', label: 'Foggy' },
];

export function SleepGate({ data, today }: { data: AppData; today: DayKey }) {
  const { dispatch } = useAppData();
  const log = data.sleep.find((s) => s.date === today);
  const [hours, setHours] = useState('');
  const [quality, setQuality] = useState<SleepLog['quality']>('ok');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [open, setOpen] = useState(false);
  const change = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);

  // Saving folds the form away with the focused control in it. The button it lands on may only exist after the next render.
  useEffect(() => {
    if (!refocus.current || !change.current) return;
    refocus.current = false;
    change.current.focus();
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaved('');
    const value = parseHours(hours);
    if (value === null) return setError('Enter the hours you slept, from 0 to 24.');
    setError('');
    const result = await dispatch({ type: 'sleep.log', hours: value, quality, date: today });
    if (!result.ok) return setError(result.error.message);
    setHours('');
    setOpen(false);
    refocus.current = true;
    setSaved(`Logged ${value} h for today.`);
  };

  return (
    <section aria-labelledby="rhythm-sleep">
      <h2 className="group-header" id="rhythm-sleep">{SLEEP_GATE_HOURS} hour sleep habit</h2>
      <div className="rhythm-panel">
        {log ? (
          <>
            <p className="rhythm-line">
              <span className="rhythm-sleep-hours num">{log.hours} h</span>
              <Pill tone={log.hours >= SLEEP_GATE_HOURS ? 'success' : 'warning'}>{log.hours >= SLEEP_GATE_HOURS ? 'Habit met' : `Short of ${SLEEP_GATE_HOURS} h`}</Pill>
            </p>
            <Meter label="Slept today" value={log.hours} max={SLEEP_GATE_HOURS} unit="h" />
          </>
        ) : (
          <p>No sleep logged today.</p>
        )}
        {log && (
          <Button ref={change} block aria-expanded={open} onClick={() => { setOpen(!open); setError(''); setSaved(''); }}>Change sleep</Button>
        )}
        {(!log || open) && (
          <form className="rhythm-sleep-form" onSubmit={(e) => void submit(e)} noValidate>
            <TextField label="Hours slept" type="number" inputMode="decimal" min={0} max={24} step={0.25} value={hours} error={error} onChange={(e) => { setHours(e.target.value); setError(''); setSaved(''); }} />
            <SegmentedControl label="How you feel" options={QUALITY} value={quality} onChange={setQuality} />
            <Button type="submit" variant="primary" block>{log ? 'Replace today’s sleep' : 'Log sleep'}</Button>
          </form>
        )}
        <p className="rhythm-note" role="status">{saved}</p>
      </div>
    </section>
  );
}
