import { useState, type FormEvent } from 'react';
import { Button, SegmentedControl, TextField } from '../../components';
import { useAppData } from '../../core/data-context';
import type { Command } from '../../core/commands';
import type { AppData, DayKey, SleepLog } from '../../core/types';
import { parseHours } from './logic';

const QUALITY: { value: SleepLog['quality']; label: string }[] = [
  { value: 'sharp', label: 'Sharp' },
  { value: 'ok', label: 'OK' },
  { value: 'foggy', label: 'Foggy' },
];

/** The sleep habit's hours and quality. `onSaved` gets the command that would take a replaced log back. */
export function SleepForm({ data, day, onSaved }: { data: AppData; day: DayKey; onSaved: (back: Command | null) => void }) {
  const { dispatch } = useAppData();
  const log = data.sleep.find((s) => s.date === day);
  const [hours, setHours] = useState('');
  const [quality, setQuality] = useState<SleepLog['quality']>(log?.quality ?? 'ok');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaved('');
    const value = parseHours(hours);
    if (value === null) return setError('Enter the hours you slept, from 0 to 24.');
    setError('');
    const result = await dispatch({ type: 'sleep.log', hours: value, quality, date: day });
    if (!result.ok) return setError(result.error.message);
    setHours('');
    setSaved(`Logged ${value} h.`);
    onSaved(log ? { type: 'sleep.log', hours: log.hours, quality: log.quality, date: day } : null);
  };

  return (
    <form className="rhythm-sleep" onSubmit={(e) => void submit(e)} noValidate>
      <TextField label="Hours slept" type="number" inputMode="decimal" min={0} max={24} step={0.25} value={hours} error={error} onChange={(e) => { setHours(e.target.value); setError(''); setSaved(''); }} />
      <SegmentedControl label="How you feel" options={QUALITY} value={quality} onChange={setQuality} />
      <Button type="submit" block>{log ? 'Replace sleep' : 'Log sleep'}</Button>
      <p className="rhythm-note" role="status">{saved}</p>
    </form>
  );
}
