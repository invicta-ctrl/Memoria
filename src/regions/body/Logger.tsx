// The logger for one split session that is not a lift: a run with Pampanga Heat Adjust, or a BJJ class.
import { CaretLeftIcon, PlayIcon } from '../../components/icons';
import { useState, type FormEvent } from 'react';
import { Button, buttonVariants, Switch, TextField } from '../../components';
import { useAppData } from '../../core/data-context';
import { heatPaceFactor, previousSession } from '../../core/rules';
import { href } from '../../core/router';
import type { AppData, DayKey, RunLog, SplitSession } from '../../core/types';
import { Effort } from './send';
import { formatPace, shortDate, targetPace, typed } from './logic';

export function Logger({ data, session, today }: { data: AppData; session: SplitSession; today: DayKey }) {
  const { dispatch } = useAppData();
  const previous = previousSession(data, session.id, today);
  const [effort, setEffort] = useState<number>();
  const [minutes, setMinutes] = useState(session.type === 'bjj' ? '120' : '60');
  const [distance, setDistance] = useState(session.run ? String(session.run.distanceKm) : '');
  const [runMin, setRunMin] = useState('');
  const [runSec, setRunSec] = useState('0');
  const [heatIndex, setHeatIndex] = useState(String(data.settings.heatIndexC));
  const [heatError, setHeatError] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const factor = heatPaceFactor(data.settings);
  const target = targetPace(previous, factor);
  const loggedToday = data.body.sessions.some((s) => s.date === today && s.splitId === session.id);

  const settings = async (patch: { heatAdjust?: boolean; heatIndexC?: number }) => {
    setHeatError('');
    const result = await dispatch({ type: 'settings.update', patch });
    if (!result.ok) setHeatError(result.error.message);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setStatus('');
    setError('');
    let run: RunLog | undefined;
    let durationMin = typed(minutes);
    if (session.type === 'run') {
      const durationSec = typed(runMin) * 60 + typed(runSec || '0');
      run = { distanceKm: typed(distance), durationSec, heatAdjusted: factor > 1 };
      if (!(run.distanceKm > 0 && durationSec > 0)) return setError('A run needs a distance and a time.');
      durationMin = Math.round(durationSec / 60);
    }
    if (!(durationMin >= 0 && durationMin <= 1440)) return setError('Enter the minutes, from 0 to 1440.');
    setSaving(true);
    const result = await dispatch({ type: 'workout.complete', splitId: session.id, sessionType: session.type, title: session.title, sets: [], ...(run ? { run } : {}), durationMin, ...(effort ? { effort } : {}), date: today });
    setSaving(false);
    if (!result.ok) return setError(result.error.message);
    setStatus(`${session.title} saved.`);
  };

  return (
    <form className="body-logger" onSubmit={(e) => void save(e)} noValidate>
      <a className={buttonVariants({ variant: 'plain', className: 'body-back' })} href={href('body', 'train')}>
        <CaretLeftIcon size={18} />
        Train
      </a>
      <div>
        <h2>{session.title}</h2>
        <p className="body-note">{previous ? <>Last time, <span className="num">{shortDate(previous.date)}</span>.</> : 'No earlier session on record.'}{loggedToday ? ' Already logged today; saving adds another.' : ''}</p>
      </div>

      {session.type === 'run' && (
        <>
          <a className={buttonVariants({ variant: 'primary', block: true, className: 'body-main' })} href={href('body', 'go', session.id)}><PlayIcon size={18} filled />Run with the timer</a>
          <section className="body-panel" aria-label="Pampanga Heat Adjust">
            <Switch label="Pampanga Heat Adjust" description="1% slower for each degree of heat index above 27 C, to at most 15%." checked={data.settings.heatAdjust} onCheckedChange={(heatAdjust) => void settings({ heatAdjust })} />
            {data.settings.heatAdjust && (
              <TextField label="Heat index (C)" inputMode="decimal" value={heatIndex} error={heatError} onChange={(e) => setHeatIndex(e.target.value)} onBlur={() => { if (typed(heatIndex) !== data.settings.heatIndexC) void settings({ heatIndexC: typed(heatIndex) }); }} />
            )}
            <p className="body-note num">
              {factor > 1 ? `Run ${Math.round((factor - 1) * 100)}% slower today.` : 'No slowdown today.'}
              {target ? ` Aim for about ${formatPace(target)}.` : ''}
              {previous?.run ? ` Last: ${previous.run.distanceKm} km at ${formatPace(previous.run.durationSec / previous.run.distanceKm)}${previous.run.heatAdjusted ? ', heat adjusted' : ''}.` : ''}
            </p>
          </section>
          <div className="body-panel">
            <TextField label="Distance (km)" inputMode="decimal" value={distance} onChange={(e) => setDistance(e.target.value)} />
            <div className="body-pair">
              <TextField label="Minutes" inputMode="numeric" value={runMin} onChange={(e) => setRunMin(e.target.value)} />
              <TextField label="Seconds" inputMode="numeric" value={runSec} onChange={(e) => setRunSec(e.target.value)} />
            </div>
          </div>
        </>
      )}

      {session.type !== 'run' && (
        <div className="body-panel">
          <TextField label="Duration (minutes)" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        </div>
      )}

      <div className="body-panel"><Effort value={effort} onChange={setEffort} /></div>
      <Button type="submit" variant={session.type === 'run' ? 'secondary' : 'primary'} block disabled={saving}>Save workout</Button>
      <p className="body-note" role="status">{status}</p>
      <p className="body-error" role="alert">{error}</p>
    </form>
  );
}
