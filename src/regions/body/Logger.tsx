// The logger for one split session: lifts set by set, a run with Pampanga Heat Adjust, or a BJJ class.
import { CheckIcon, CaretLeftIcon } from '../../components/icons';
import { useState, type FormEvent } from 'react';
import { Button, buttonVariants, Input, Switch, TextField } from '../../components';
import { useAppData } from '../../core/data-context';
import { heatPaceFactor, previousSession } from '../../core/rules';
import { href } from '../../core/router';
import type { AppData, DayKey, RunLog, SetLog, SplitSession } from '../../core/types';
import { Effort } from './send';
import { doneSets, draftFor, formatPace, lastSession, recall, shortDate, targetPace, typed, type DraftSet } from './logic';

// Unsaved sets are kept while the app is open, so switching tabs mid-workout loses nothing.
const drafts = new Map<string, DraftSet[]>();

export function Logger({ data, session, today, onSetDone }: { data: AppData; session: SplitSession; today: DayKey; onSetDone: (restSeconds: number) => void }) {
  const { dispatch } = useAppData();
  const { workoutId } = session;
  const workout = data.body.workouts.find((w) => w.id === workoutId);
  // false for a saved workout with no day, which has no row in the split.
  const inPlan = data.body.split.some((s) => s.id === session.id);
  const previous = previousSession(data, session.id, today, workoutId);
  // A workout changed since starts again from what is written now.
  const key = `${session.id}:${today}:${JSON.stringify(session.exercises)}`;
  const [sets, setSets] = useState<DraftSet[]>(() => drafts.get(key) ?? draftFor(session));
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
  const loggedToday = data.body.sessions.some((s) => s.date === today && (s.splitId === session.id || (workoutId !== undefined && s.workoutId === workoutId)));

  const change = (index: number, patch: Partial<DraftSet>) => {
    const next = sets.map((s, i) => (i === index ? { ...s, ...patch } : s));
    drafts.set(key, next);
    setSets(next);
    setStatus('');
    setError('');
  };

  const settings = async (patch: { heatAdjust?: boolean; heatIndexC?: number }) => {
    setHeatError('');
    const result = await dispatch({ type: 'settings.update', patch });
    if (!result.ok) setHeatError(result.error.message);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setStatus('');
    setError('');
    let logged: SetLog[] = [];
    let run: RunLog | undefined;
    let durationMin = typed(minutes);
    if (session.type === 'lift') {
      const done = doneSets(sets);
      if (!done) return setError('A set marked done needs reps or seconds of 1 or more and a load of 0 kg or more.');
      if (!done.length) return setError('Mark at least one set done first.');
      logged = done;
    }
    if (session.type === 'run') {
      const durationSec = typed(runMin) * 60 + typed(runSec || '0');
      run = { distanceKm: typed(distance), durationSec, heatAdjusted: factor > 1 };
      if (!(run.distanceKm > 0 && durationSec > 0)) return setError('A run needs a distance and a time.');
      durationMin = Math.round(durationSec / 60);
    }
    if (!(durationMin >= 0 && durationMin <= 1440)) return setError('Enter the minutes, from 0 to 1440.');
    setSaving(true);
    const result = await dispatch({ type: 'workout.complete', ...(inPlan ? { splitId: session.id } : {}), ...(workoutId ? { workoutId } : {}), sessionType: session.type, title: session.title, sets: logged, ...(run ? { run } : {}), durationMin, ...(effort ? { effort } : {}), date: today });
    setSaving(false);
    if (!result.ok) return setError(result.error.message);
    drafts.delete(key);
    setSets((current) => current.map((s) => ({ ...s, done: false })));
    setStatus(`${session.title} saved${logged.length ? ` with ${logged.length} ${logged.length === 1 ? 'set' : 'sets'}` : ''}.`);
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

      {session.type === 'lift' && session.exercises.map((planned, item) => {
        const name = data.body.exercises.find((e) => e.id === planned.exerciseId)?.name ?? planned.exerciseId;
        const before = recall(lastSession(data, planned.exerciseId, today), planned.exerciseId);
        const timed = planned.seconds !== undefined;
        let number = 0;
        return (
          <fieldset className="body-panel body-exercise" key={item}>
            <legend className="visually-hidden">{name}</legend>
            <p className="body-heading" aria-hidden>{name}</p>
            <p className="body-note num">{before ? `Last: ${before}` : `Plan: ${planned.sets} × ${timed ? `${planned.seconds} s` : planned.reps}`}</p>
            <div className="body-set body-set-head" aria-hidden>
              <span>Set</span><span>{timed ? 'Seconds' : 'Reps'}</span><span>kg</span><span>Done</span>
            </div>
            {sets.map((set, index) => {
              if (set.item !== item) return null;
              number += 1;
              const label = `${name} set ${number}`;
              return (
                <div className="body-set" key={index}>
                  <span className="num">{number}</span>
                  <Input className="num" inputMode="numeric" aria-label={`${label} ${timed ? 'seconds' : 'reps'}`} value={timed ? set.seconds : set.reps} onChange={(e) => change(index, timed ? { seconds: e.target.value } : { reps: e.target.value })} />
                  <Input className="num" inputMode="decimal" aria-label={`${label} load in kg`} value={set.loadKg} onChange={(e) => change(index, { loadKg: e.target.value })} />
                  <button type="button" className="body-icon body-done" aria-pressed={set.done} aria-label={`${label} done`} onClick={() => { change(index, { done: !set.done }); if (!set.done) onSetDone(planned.restSec ?? workout?.restSec ?? data.settings.restSeconds); }}>
                    <CheckIcon size={22} />
                  </button>
                </div>
              );
            })}
          </fieldset>
        );
      })}

      {session.type === 'run' && (
        <>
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
      <Button type="submit" variant="primary" block disabled={saving}>Save workout</Button>
      <p className="body-note" role="status">{status}</p>
      <p className="body-error" role="alert">{error}</p>
    </form>
  );
}
