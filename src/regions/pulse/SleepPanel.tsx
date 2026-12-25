import { useRef, useState, type FormEvent } from 'react';
import { Button, SegmentedControl, TextField } from '../../components';
import { useAppData } from '../../core/data-context';
import { LOW_SLEEP_HOURS } from '../../core/rules';
import type { AppData, DayKey, SleepLog } from '../../core/types';
import { parseHours } from './logic';
import { Panel } from './Panel';

const QUALITY: { value: SleepLog['quality']; label: string }[] = [
  { value: 'sharp', label: 'Sharp' },
  { value: 'ok', label: 'OK' },
  { value: 'foggy', label: 'Foggy' },
];

export function SleepPanel({ data, today }: { data: AppData; today: DayKey }) {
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
    <Panel header="Sleep" footer={`Under ${LOW_SLEEP_HOURS} h, this screen narrows to essentials.`}>
      {log && !editing ? (
        <div className="pulse-split">
          <p role="status">
            <span className="pulse-figure num">{log.hours} h</span> <span className="pulse-quiet">{QUALITY.find((q) => q.value === log.quality)?.label}</span>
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
    </Panel>
  );
}
