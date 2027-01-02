// One saved workout, before it is done: the body with what it works, every exercise with its picture, and one Start.
import { useState, type ReactNode } from 'react';
import { buttonVariants, SegmentedControl } from '../../components';
import { BackIcon, PencilIcon, PlayIcon } from '../../components/icons';
import { useDraft } from '../../core/drafts';
import { href } from '../../core/router';
import type { AppData, DayKey, Workout } from '../../core/types';
import { Figure } from '../../figure/Figure';
import { bestView, type View } from '../../figure/layers';
import { ContinueSession } from './Lift';
import { groupOf, itemLine, minutesLabel, MUSCLE_LABELS, startOf, worked } from './logic';
import { ExercisePicture } from './Picture';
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
  const open = parseLift(draft) !== null;
  const edit = href('body', 'workout', workout.id);
  const legs = groupOf(sets) === 'Lower body';
  return (
    <div className="body-detail">
      <header className="page-bar">
        {back}
        <span className="page-bar-title" />
        <span className="page-bar-end"><a className="round" href={edit} aria-label={`Edit ${workout.name}`}><PencilIcon size={20} /></a></span>
      </header>
      <div className="body-about">
        <h1>{workout.name}</h1>
        <p className="body-note num">{[minutesLabel(workout), `${workout.items.length} ${workout.items.length === 1 ? 'exercise' : 'exercises'}`, `${workout.items.reduce((total, item) => total + item.sets, 0)} sets`].join(', ')}</p>
      </div>
      <div className="body-stage" data-legs={legs || undefined}>
        <Figure view={view} lit={lit} alt={`${view === 'front' ? 'Front' : 'Back'} view.${muscles.length ? ` Works ${muscles.map((m) => MUSCLE_LABELS[m].toLowerCase()).join(', ')}.` : ''}`} />
        <SegmentedControl label="Side" options={[{ value: 'front', label: 'Front' }, { value: 'back', label: 'Back' }]} value={view} onChange={setView} />
      </div>
      <ol className="body-lines" aria-label="Exercises">
        {workout.items.map((item) => {
          const exercise = data.body.exercises.find((e) => e.id === item.exerciseId);
          return (
            <li key={item.id}>
              <a href={href('body', 'exercise', item.exerciseId, workout.id)}>
                <ExercisePicture exercise={exercise} />
                <span><b>{exercise?.name ?? 'Gone exercise'}</b><span className="num">{itemLine(item, workout.restSec)}</span></span>
              </a>
            </li>
          );
        })}
      </ol>
      <div className="body-go-bar">
        {open
          ? <ContinueSession />
          : <a className={buttonVariants({ variant: 'primary', block: true, className: 'body-main' })} href={href('body', 'train', startOf(data, workout, today))} aria-label={`Start workout ${workout.name}`}><PlayIcon size={18} filled />Start workout</a>}
      </div>
    </div>
  );
}
