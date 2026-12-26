import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Button, SegmentedControl, TextField } from '../../components';
import { MoonIcon, PencilIcon } from '../../components/icons';
import { useAppData } from '../../core/data-context';
import { href, navigate, useRoute } from '../../core/router';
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
  const input = useRef<HTMLInputElement>(null);
  // #/pulse/sleep, where the Add sheet links, asks for the form.
  const asked = useRoute().path[0] === 'sleep';
  const low = isLowSleep(data, today);

  const fill = () => {
    setHours(String(log?.hours ?? ''));
    setQuality(log?.quality ?? 'ok');
    setError('');
  };
  const edit = () => {
    fill();
    setEditing(true);
  };

  useEffect(() => {
    if (!asked) return;
    if (log && !editing) fill();
    input.current?.focus();
    // A closing sheet hands the focus to <main> after this field took it, so take it back once.
    if (!document.querySelector('[data-vaul-drawer]')) return;
    const main = document.getElementById('main');
    const back = () => input.current?.focus();
    main?.addEventListener('focus', back, { once: true });
    return () => main?.removeEventListener('focus', back);
  }, [asked]);
  const close = () => {
    refocus.current = true;
    setEditing(false);
    setHours('');
    setQuality('ok');
    setError('');
    // Replaced, so back does not reopen the form.
    if (asked) navigate(href('pulse'), { replace: true });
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
    <section className="hero pulse-gate" aria-label="Sleep" data-low={low ? '' : undefined}>
      {log && !editing && !asked ? (
        <>
          <p className="hero-label"><MoonIcon size={18} /> Last night</p>
          <div className="pulse-gate-top">
            <p className="hero-number">{log.hours}<small> h</small></p>
            <p className="pulse-gate-what" role="status">
              <strong>{low ? 'Short night' : 'Full day'}</strong>
              <span>{low ? 'Under' : 'Meets'} the {LOW_SLEEP_HOURS} h gate</span>
              <span>Slept {QUALITY.find((q) => q.value === log.quality)?.label.toLowerCase()}</span>
            </p>
          </div>
          {/* The bar runs from 4 to 9 hours, so the gate sits in its middle. */}
          <div className="pulse-scale" role="img" aria-label={`${log.hours} hours against the ${LOW_SLEEP_HOURS} hour gate`}>
            <span><b style={{ width: `${Math.min(Math.max((log.hours - 4) / 5, 0), 1) * 100}%` }} /><u /></span>
            <p><i>4 h</i><i>{LOW_SLEEP_HOURS} h gate</i><i>9 h</i></p>
          </div>
          <Button
            block
            icon={PencilIcon}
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
        </>
      ) : (
        <form className="pulse-stack" onSubmit={save} noValidate>
          <TextField ref={input} label="Hours slept last night" type="number" inputMode="decimal" min={0} max={24} step={0.25} className="num" value={hours} onChange={(e) => setHours(e.target.value)} error={error} autoFocus={editing} />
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
