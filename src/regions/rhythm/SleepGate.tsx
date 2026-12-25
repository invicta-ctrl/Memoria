import { useState, type FormEvent } from 'react';
import { Button, Pill, SegmentedControl, TextField } from '../../components';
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

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaved('');
    const value = parseHours(hours);
    if (value === null) return setError('Enter the hours you slept, from 0 to 24.');
    setError('');
    const result = await dispatch({ type: 'sleep.log', hours: value, quality, date: today });
    if (!result.ok) return setError(result.error.message);
    setHours('');
    setSaved(`Logged ${value} h for today.`);
  };

  return (
    <section aria-labelledby="rhythm-sleep">
      <h2 className="group-header" id="rhythm-sleep">{SLEEP_GATE_HOURS} hour sleep gate</h2>
      <form className="rhythm-panel" onSubmit={(e) => void submit(e)} noValidate>
        <p className="rhythm-line">
          {log ? (
            <>
              <span className="num">Today: {log.hours} h</span>
              <Pill tone={log.hours >= SLEEP_GATE_HOURS ? 'success' : 'warning'}>{log.hours >= SLEEP_GATE_HOURS ? 'Gate met' : 'Under the gate'}</Pill>
            </>
          ) : (
            <span>No sleep logged today.</span>
          )}
        </p>
        <TextField label="Hours slept" type="number" inputMode="decimal" min={0} max={24} step={0.25} value={hours} error={error} onChange={(e) => { setHours(e.target.value); setError(''); setSaved(''); }} />
        <SegmentedControl label="How you feel" options={QUALITY} value={quality} onChange={setQuality} />
        <Button type="submit" variant="primary" block>{log ? 'Replace today’s sleep' : 'Log sleep'}</Button>
        <p className="rhythm-note" role="status">{saved}</p>
      </form>
    </section>
  );
}
