// One saved workout, before it is done: the figure with what it works, large, and a smoked sheet over it from the waist.
import { useState, type ReactNode } from 'react';
import { buttonVariants, SegmentedControl } from '../../components';
import { BackIcon, PencilIcon, PlayIcon, TimerIcon } from '../../components/icons';
import { useDraft } from '../../core/drafts';
import { href } from '../../core/router';
import type { AppData, DayKey, Workout } from '../../core/types';
import { totalSeconds } from '../../core/workouts';
import { Figure } from '../../figure/Figure';
import { bestView, type View } from '../../figure/layers';
import { ContinueSession } from './Lift';
import { groupOf, itemLine, minutesLabel, MUSCLE_LABELS, startOf, worked } from './logic';
import { parseLift, SESSION_DRAFT } from './session';

export function Detail({ data, today, id }: { data: AppData; today: DayKey; id: string }) {
  const workout = data.body.workouts.find((w) => w.id === id);
  const back = <a className="round" href={href('body', 'train')} aria-label="Back to Train"><BackIcon size={22} /></a>;
  if (!workout) {
    return (
      <div className="body-detail">
        <header className="page-bar">{back}<h1 className="page-bar-title">Workout</h1></header>
        <p className="card body-rest-day">That workout is no longer here.</p>
      </div>
    );
  }
  return <Shown data={data} today={today} workout={workout} back={back} />;
}

function Shown({ data, today, workout, back }: { data: AppData; today: DayKey; workout: Workout; back: ReactNode }) {
  const { sets, muscles, primary, lit } = worked(data, workout.items);
  const [view, setView] = useState<View>(() => bestView(primary));
  const [draft] = useDraft(SESSION_DRAFT);
  const names = new Map(data.body.exercises.map((e) => [e.id, e.name]));
  const edit = href('body', 'workout', workout.id);
  const legs = groupOf(sets) === 'Lower body';
  const stats = [
    ['Sets', workout.items.reduce((total, item) => total + item.sets, 0)],
    ['Minutes', Math.max(1, Math.round(totalSeconds(workout) / 60))],
    ['Exercises', workout.items.length],
  ];

  return (
    <div className="body-detail">
      <header className="page-bar">
        {back}
        <h1 className="page-bar-title">{workout.name}</h1>
        <span className="page-bar-end"><a className="round" href={edit} aria-label={`Edit ${workout.name}`}><PencilIcon size={20} /></a></span>
      </header>

      <div className="body-stage" data-legs={legs || undefined}>
        <Figure view={view} lit={lit} alt={`${view === 'front' ? 'Front' : 'Back'} view.${muscles.length ? ` Works ${muscles.map((m) => MUSCLE_LABELS[m].toLowerCase()).join(', ')}.` : ''}`} />
        <SegmentedControl label="Side" options={[{ value: 'front', label: 'Front' }, { value: 'back', label: 'Back' }]} value={view} onChange={setView} />
      </div>

      <section className="body-frost body-about" aria-labelledby="body-about">
        <i className="body-grabber" aria-hidden />
        <div className="body-about-head">
          <h2 className="body-title" id="body-about">{workout.name}</h2>
          <p className="num"><TimerIcon size={18} />{minutesLabel(workout)}</p>
        </div>
        <ContinueSession />
        <dl className="body-stats">
          {stats.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd className="num">{value}</dd>
            </div>
          ))}
        </dl>
        {primary.length > 0 && <ul className="body-muscles" aria-label="Muscles">{primary.map((m) => <li key={m}>{MUSCLE_LABELS[m]}</li>)}</ul>}
        <div className="body-detail-actions">
          <a className={buttonVariants({ variant: parseLift(draft) ? 'secondary' : 'primary' })} href={href('body', 'train', startOf(data, workout, today))} aria-label={`Start ${workout.name}`}><PlayIcon size={18} filled />Start</a>
          <a className={buttonVariants()} href={edit}>Edit</a>
        </div>
        <ol className="body-lines" aria-label="Exercises">
          {workout.items.map((item) => (
            <li key={item.id}>
              <b>{names.get(item.exerciseId) ?? 'Gone exercise'}</b>
              <span className="num">{itemLine(item, workout.restSec)}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
