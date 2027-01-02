// One exercise: how it is done, what it works, and how it has gone. In a sheet during a lift, or on a page of its own.
import { useEffect, useState } from 'react';
import { Button, buttonVariants, GroupedList, GroupedRow } from '../../components';
import { BackIcon, PlayIcon } from '../../components/icons';
import { useDraft, writeDraft } from '../../core/drafts';
import { href, navigate } from '../../core/router';
import type { AppData, DayKey } from '../../core/types';
import { Figure } from '../../figure/Figure';
import { bestView } from '../../figure/layers';
import { useTakeOver } from './AddExercise';
import { Line, Top } from './charts';
import { about, ExerciseList } from './ExerciseList';
import { useLibrary, type LibraryExercise } from './library';
import { amount, lastSets, MUSCLE_LABELS, newItem, shortDate } from './logic';
import { history } from './progress';
import { addItem, FREE, openLift, parseLift, SESSION_DRAFT, written } from './session';

/** The steps load on their own: a list needs none of them. */
function useSteps(id: string): string[] {
  const [steps, setSteps] = useState<Record<string, string[]>>({});
  useEffect(() => {
    let left = false;
    void import('./library/steps.json').then((file) => { if (!left) setSteps(file.default); }, () => undefined);
    return () => { left = true; };
  }, []);
  return steps[id] ?? [];
}

/** The drawing and the steps, or the muscles on the figure for one without a drawing. */
export function HowTo({ exercise }: { exercise: LibraryExercise }) {
  const library = useLibrary();
  const steps = useSteps(exercise.id);
  const pic = library?.byId.get(exercise.id)?.pic;
  const works = [...exercise.primary, ...exercise.secondary].map((m) => MUSCLE_LABELS[m].toLowerCase()).join(', ');
  return (
    <div className="body-column body-tight">
      <div className="ex-how">
        {pic
          ? <img src={library!.pictures[pic]} alt={`${exercise.name}, drawn at the start and at the end.`} width={520} height={260} decoding="async" />
          : <Figure view={bestView(exercise.primary)} lit={Object.fromEntries([...exercise.secondary.map((m) => [m, 0.4]), ...exercise.primary.map((m) => [m, 1])])} alt={`Body figure. ${exercise.name} works ${works}.`} />}
      </div>
      <ul className="body-muscles" aria-label="Muscles">{exercise.primary.map((m) => <li key={m}>{MUSCLE_LABELS[m]}</li>)}{exercise.secondary.map((m) => <li key={m} data-less>{MUSCLE_LABELS[m]}</li>)}</ul>
      {steps.length > 0 && <ol className="body-steps">{steps.map((step) => <li key={step}>{step}</li>)}</ol>}
      {(pic || steps.length > 0) && <p className="body-note">Drawing and steps: <a href="https://github.com/everkinetic/data" target="_blank" rel="noreferrer">Everkinetic</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>, resized.</p>}
    </div>
  );
}

export function ExercisePage({ data, today, id, from }: { data: AppData; today: DayKey; id: string; /** The workout it was opened from. */ from?: string }) {
  const library = useLibrary();
  const takeOver = useTakeOver(data);
  const [draft] = useDraft(SESSION_DRAFT);
  const [error, setError] = useState('');
  const own = data.body.exercises.find((e) => e.id === id);
  const found = own ? { on: '', ...library?.byId.get(id), ...own } : library?.byId.get(id);
  const bar = (title: string) => (
    <header className="page-bar">
      <a className="round" href={from ? href('body', 'workout', from, 'details') : href('body', 'exercises')} aria-label={from ? 'Back to the workout' : 'Back to the exercises'}><BackIcon size={22} /></a>
      <h1 className="page-bar-title">{title}</h1>
      <span className="body-bar-space" />
    </header>
  );
  if (!found) return <div className="body-page">{bar('Exercise')}<p className="card body-rest-day">{library ? 'That exercise is not here.' : 'Opening the exercises.'}</p></div>;

  const open = parseLift(draft);
  const past = history(data, id);
  const loads = [...past].reverse().slice(-12).map((h) => h.load);
  const best = Math.max(0, ...past.map((h) => h.load));
  const start = async () => {
    const problem = await takeOver(found);
    if (problem) return setError(problem);
    const now = Date.now();
    const lift = open && open.endedAt === undefined ? open : openLift(written(data, FREE)!, now);
    const { sets, reps, seconds, loadKg } = newItem('', id, lastSets(data, id), found.hold === true);
    writeDraft(SESSION_DRAFT, JSON.stringify(addItem(lift, { exerciseId: id, restSec: data.settings.restSeconds, sets: Array.from({ length: sets }, () => (seconds === undefined ? { reps, loadKg } : { seconds, loadKg })) }, now)));
    navigate(href('body', 'train', lift.startId));
  };

  return (
    <div className="body-page">
      {bar(found.name)}
      <p className="body-note">{about(found)}</p>
      <Button variant="primary" block className="body-main" onClick={() => void start()}><PlayIcon size={18} filled />{open && open.endedAt === undefined ? `Add to ${open.title}` : 'Start a lift with it'}</Button>
      <p className="body-error" role="alert">{error}</p>
      <section className="card body-sheet-part" aria-label="How to do it"><HowTo exercise={found} /></section>
      {best > 0 && loads.length > 1 && (
        <section className="card body-liftsc" aria-labelledby="ex-going">
          <Top id="ex-going" title="Heaviest set" aside={`Best ${best} kg`} />
          <Line values={loads} />
          <p className="body-note num">{loads[0]} kg to {loads.at(-1)} kg over {loads.length} sessions.</p>
        </section>
      )}
      <GroupedList header="Done before">
        {!past.length && <GroupedRow title="Not logged yet." />}
        {past.slice(0, 20).map((h) => <GroupedRow key={h.session.id} href={href('body', 'session', h.session.id)} title={<span className="num">{h.sets.map((s) => (s.loadKg ? `${s.loadKg} kg × ${amount(s)}` : amount(s))).join(', ')}</span>} subtitle={`${h.session.date === today ? 'Today' : shortDate(h.session.date)}, ${h.session.title}`} />)}
      </GroupedList>
    </div>
  );
}

export function Exercises({ data }: { data: AppData }) {
  const [query, setQuery] = useState('');
  return (
    <div className="body-page">
      <header className="page-bar">
        <a className="round" href={href('body', 'train')} aria-label="Back to Train"><BackIcon size={22} /></a>
        <h1 className="page-bar-title">Exercises</h1>
        <span className="body-bar-space" />
      </header>
      <ExerciseList data={data} query={query} onQuery={setQuery} row={(e) => ({ href: href('body', 'exercise', e.id) })} />
      <p className="body-note">Names, muscles and equipment: <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noreferrer">Free Exercise DB</a>, in the public domain. Drawings and steps: <a href="https://github.com/everkinetic/data" target="_blank" rel="noreferrer">Everkinetic</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>.</p>
      <a className={buttonVariants({ block: true })} href={href('body', 'plans')}>Ready-made workouts</a>
    </div>
  );
}
