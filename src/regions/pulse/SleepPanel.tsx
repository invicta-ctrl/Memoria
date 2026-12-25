import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Button, SegmentedControl, TextField } from '../../components';
import { useAppData } from '../../core/data-context';
import { isLowSleep, LOW_SLEEP_HOURS } from '../../core/rules';
import type { AppData, DayKey, SleepLog } from '../../core/types';
import { parseHours } from './logic';

const QUALITY: { value: SleepLog['quality']; label: string }[] = [
  { value: 'sharp', label: 'Sharp' },
  { value: 'ok', label: 'OK' },
  { value: 'foggy', label: 'Foggy' },
];

/** Pulse's hero: the night's hours, which decide what the rest of the screen shows. `children` picks the view. */
export function SleepPanel({ data, today, children }: { data: AppData; today: DayKey; children: ReactNode }) {
  const { dispatch } = useAppData();
  const log = data.sleep.find((s) => s.date === today);
  const [editing, setEditing] = useState(false);
  const [hours, setHours] = useState('');
  const [quality, setQuality] = useState<SleepLog['quality']>('ok');
  const [error, setError] = useState('');
  const refocus = useRef(false);

  const edit = () => {
    setHours(String(log?.hours ?? ''));
    setQuality(log?.quality ?? 'ok');
    setError('');
    setEditing(true);
  };
  const close = () => {
    refocus.current = true;
    setEditing(false);
    setHours('');
    setQuality('ok');
    setError('');
  };

  async function save(event: FormEvent) {
    event.preventDefault();
    const value = parseHours(hours);
    if (value === null) return setError('Enter hours from 0 to 24.');
    const result = await dispatch({ type: 'sleep.log', hours: value, quality });
    if (result.ok) close();
    else setError(result.error.message);
  }

  return (
    <section className="hero pulse-gate" aria-label="Sleep">
      {log && !editing ? (
        <>
          <div className="pulse-gate-top">
            <p className="hero-number">{log.hours}<small> h</small></p>
            <p className="pulse-gate-what" role="status">
              <strong>{isLowSleep(data, today) ? 'Short night' : 'Full day'}</strong>
              <span>Slept {QUALITY.find((q) => q.value === log.quality)?.label.toLowerCase()}</span>
            </p>
            <Button
              onClick={edit}
              ref={(el) => {
                if (el && refocus.current) {
                  refocus.current = false;
                  el.focus();
                }
              }}
            >
              Change sleep
            </Button>
          </div>
          {/* The bar runs from 4 to 9 hours, so the gate sits in its middle. */}
          <div className="pulse-scale" role="img" aria-label={`${log.hours} hours against the ${LOW_SLEEP_HOURS} hour gate`}>
            <span><b style={{ width: `${Math.min(Math.max((log.hours - 4) / 5, 0), 1) * 100}%` }} /><u /></span>
            <p><i>4 h</i><i>{LOW_SLEEP_HOURS} h gate</i><i>9 h</i></p>
          </div>
        </>
      ) : (
        <form className="pulse-stack" onSubmit={save} noValidate>
          <TextField label="Hours slept last night" type="number" inputMode="decimal" min={0} max={24} step={0.25} className="num" value={hours} onChange={(e) => setHours(e.target.value)} error={error} autoFocus={editing} />
          <SegmentedControl label="How you feel" options={QUALITY} value={quality} onChange={setQuality} />
          <div className="pulse-actions">
            <Button type="submit" variant="primary">Log sleep</Button>
            {log && <Button variant="plain" onClick={close}>Cancel</Button>}
          </div>
        </form>
      )}
      {children}
    </section>
  );
}
