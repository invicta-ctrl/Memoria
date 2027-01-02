// Workouts that others wrote and many follow, each with the page it is from: routines to keep, and runs to start.
import { useState } from 'react';
import { Button, GroupedList, GroupedRow, SegmentedControl } from '../../components';
import { BackIcon, CheckIcon, PlusIcon } from '../../components/icons';
import { href, navigate } from '../../core/router';
import { useAppData } from '../../core/data-context';
import type { AppData } from '../../core/types';
import { useTakeOver } from './AddExercise';
import { useLibrary } from './library';
import { ExercisePicture } from './Picture';
import { asWorkout, LIFT_PLANS, planMinutes, RUN_PLANS, type LiftPlan } from './workout-plans';

export function Plans({ data, runs }: { data: AppData; runs: boolean }) {
  return (
    <div className="body-page">
      <header className="page-bar">
        <a className="round" href={href('body', 'train')} aria-label="Back to Train"><BackIcon size={22} /></a>
        <h1 className="page-bar-title">Ready-made workouts</h1>
        <span className="body-bar-space" />
      </header>
      <SegmentedControl label="Kind" options={[{ value: 'lift', label: 'Lifting' }, { value: 'runs', label: 'Running' }]} value={runs ? 'runs' : 'lift'} onChange={(next) => navigate(next === 'runs' ? href('body', 'plans', 'runs') : href('body', 'plans'), { replace: true })} />
      {runs ? (
        <>
          <GroupedList header="Couch to 5K" footer="For starting, or starting again. Three runs a week, from the NHS.">
            {RUN_PLANS.filter((p) => p.id.startsWith('c25k')).map((p) => <GroupedRow key={p.id} href={href('body', 'go', p.id)} title={p.name.replace('Couch to 5K, w', 'W')} subtitle={`${planMinutes(p)} min with the walks`} />)}
          </GroupedList>
          <GroupedList header="Faster">
            {RUN_PLANS.filter((p) => !p.id.startsWith('c25k')).map((p) => <GroupedRow key={p.id} href={href('body', 'go', p.id)} title={p.name} subtitle={`${planMinutes(p)} min, from ${p.source.name}`} />)}
          </GroupedList>
        </>
      ) : LIFT_PLANS.map((plan) => <Routine key={plan.id} data={data} plan={plan} />)}
    </div>
  );
}

function Routine({ data, plan }: { data: AppData; plan: LiftPlan }) {
  const { dispatch } = useAppData();
  const library = useLibrary();
  const takeOver = useTakeOver(data);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const has = (name: string) => data.body.workouts.some((w) => w.name === name);
  const all = plan.days.every((day) => has(day.name));
  const find = (id: string) => data.body.exercises.find((e) => e.id === id) ?? library?.byId.get(id);

  const add = async () => {
    setBusy(true);
    setError('');
    for (const day of plan.days) {
      if (has(day.name)) continue;
      for (const { exerciseId } of day.items) {
        const e = library?.byId.get(exerciseId);
        const problem = e ? await takeOver(e) : '';
        if (problem) { setError(problem); return setBusy(false); }
      }
      const result = await dispatch({ type: 'routine.save', workout: asWorkout(day), weekdays: [] });
      if (!result.ok) { setError(result.error.message); return setBusy(false); }
    }
    setBusy(false);
  };

  return (
    <section className="card body-sheet-part" aria-labelledby={`plan-${plan.id}`}>
      <h2 className="body-heading" id={`plan-${plan.id}`}>{plan.name}</h2>
      <p className="body-note">{plan.how}</p>
      {plan.days.map((day) => (
        <details key={day.name} className="plan-day">
          <summary>{day.name}<span className="body-note num">{day.items.length} exercises</span></summary>
          <ul>{day.items.map((own) => <li key={own.exerciseId}><ExercisePicture exercise={find(own.exerciseId)} /><span>{find(own.exerciseId)?.name ?? ''}</span><span className="num">{own.sets} × {own.reps}</span></li>)}</ul>
        </details>
      ))}
      <Button variant={all ? 'secondary' : 'primary'} block disabled={busy || all || !library} onClick={() => void add()}>{all ? <><CheckIcon size={18} />In your workouts</> : <><PlusIcon size={18} />Add to my workouts</>}</Button>
      <p className="body-error" role="alert">{error}</p>
      <p className="body-note">From <a href={plan.source.url} target="_blank" rel="noreferrer">{plan.source.name}</a>. You pick the weights.</p>
    </section>
  );
}
