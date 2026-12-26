// The workout builder: a name, what it takes in time, one rest for all, the exercises, and the days of the week.
// What is not saved yet is kept as a draft, so a reload loses nothing.
import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '../../components';
import { BackIcon, CaretDownIcon, MoreIcon, PencilIcon, PlusIcon, TimerIcon } from '../../components/icons';
import { useAppData } from '../../core/data-context';
import { useDraft, writeDraft } from '../../core/drafts';
import { href, navigate } from '../../core/router';
import type { AppData, WorkoutItem } from '../../core/types';
import { cleanItem, inLimit, LIMITS, routineProblem, timeLabel, type Limit } from '../../core/workouts';
import { AddExercise } from './AddExercise';
import { itemLine, lastLine, lastSession, newItem, parseForm, type WorkoutForm } from './logic';
import { DAY_NAMES } from './plan';
import { useSend } from './send';
import { Stepper } from './Stepper';

// Monday first, as the week is everywhere else.
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

const newId = () => Math.random().toString(36).slice(2, 10);
/** The same exercises under new ids. */
const copy = (items: WorkoutItem[]) => items.map((item) => ({ ...item, id: newId() }));
const same = (a: WorkoutForm, b: WorkoutForm) => {
  const text = ({ name, restSec, items, weekdays }: WorkoutForm) => JSON.stringify([name, restSec, items.map((item) => cleanItem(item, restSec)), [...weekdays].sort()]);
  return text(a) === text(b);
};
const badNumber = (item: WorkoutItem) => (['sets', 'reps', 'seconds', 'restSec', 'loadKg'] as const).find((key: Limit) => item[key] !== undefined && !inLimit(key, item[key]));

export function Builder({ data, id, onDone }: { data: AppData; /** undefined for a new one. */ id?: string; onDone: (message: string) => void }) {
  const { dispatch } = useAppData();
  const { send, error, setError } = useSend();
  const workout = data.body.workouts.find((w) => w.id === id);
  const saved: WorkoutForm = workout
    ? { name: workout.name, restSec: workout.restSec, items: workout.items, weekdays: [...new Set(data.body.split.filter((s) => s.workoutId === id).map((s) => s.weekday))].sort() }
    : { name: '', restSec: Math.min(LIMITS.restSec[1], data.settings.restSeconds), items: [], weekdays: [] };
  const key = `workout:${id ?? 'new'}`;
  const [kept, setKept] = useDraft(key);
  const draft = parseForm(kept);
  const form = draft ?? saved;
  // Whether this visit started from a draft, which is then said at the top, where it is seen.
  const [resumed, setResumed] = useState(draft !== null);
  const [open, setOpen] = useState<string | null>(form.items[0]?.id ?? null);
  const [menu, setMenu] = useState(false);
  const [more, setMore] = useState(false);
  const [sure, setSure] = useState(false);
  const [adding, setAdding] = useState<boolean | null>(null);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const added = useRef<string | null>(null);
  // The element that takes the focus once the screen is drawn again.
  const focus = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!focus.current) return;
    document.getElementById(focus.current)?.focus();
    focus.current = null;
  });

  const exercises = new Map(data.body.exercises.map((e) => [e.id, e]));
  const nameOf = (item: WorkoutItem) => exercises.get(item.exerciseId)?.name ?? 'Gone exercise';

  const change = (patch: Partial<WorkoutForm>) => {
    const next = { ...form, ...patch };
    setKept(same(next, saved) ? '' : JSON.stringify(next));
    setError('');
    setSure(false);
  };
  const changeItem = (item: WorkoutItem, patch: Partial<WorkoutItem>) =>
    change({ items: form.items.map((other) => (other.id === item.id ? cleanItem({ ...item, ...patch }, form.restSec) : other)) });
  const toggle = (itemId: string) => {
    setOpen(open === itemId ? null : itemId);
    setMenu(false);
  };

  const insert = (item: WorkoutItem, at: number) => {
    change({ items: [...form.items.slice(0, at), item, ...form.items.slice(at)] });
    setOpen(item.id);
    setMenu(false);
  };
  const move = (from: number, by: 1 | -1, button: string) => {
    if (!form.items[from + by]) return;
    const items = [...form.items];
    [items[from], items[from + by]] = [items[from + by]!, items[from]!];
    change({ items });
    focus.current = button;
  };
  const remove = (item: WorkoutItem, at: number) => {
    const items = form.items.filter((other) => other.id !== item.id);
    change({ items });
    setOpen(null);
    setMenu(false);
    const next = items[Math.min(at, items.length - 1)];
    focus.current = next ? `item-${next.id}` : 'add-exercise';
  };

  const discard = () => {
    setKept('');
    setResumed(false);
    setError('');
    setTried(false);
    setOpen(saved.items[0]?.id ?? null);
  };

  const save = async () => {
    setTried(true);
    if (routineProblem(data.body.exercises, form, form.weekdays)) {
      // To the first thing that is wrong, which says so beside itself.
      const wrong = form.items.find((item) => badNumber(item) || !exercises.has(item.exerciseId));
      if (!form.name.trim()) focus.current = 'workout-name';
      else if (!form.items.length) focus.current = 'add-exercise';
      else if (wrong) {
        setOpen(wrong.id);
        focus.current = `item-${wrong.id}`;
      } else setError(routineProblem(data.body.exercises, form, form.weekdays)!);
      return;
    }
    setSaving(true);
    const ok = await send({ type: 'routine.save', workout: { ...(id ? { id } : {}), name: form.name, restSec: form.restSec, items: form.items }, weekdays: form.weekdays });
    setSaving(false);
    if (!ok) return;
    writeDraft(key, '');
    onDone(`${form.name.trim()} saved.`);
    navigate(href('body', 'train'), { replace: true });
  };

  const remake = async () => {
    setSaving(true);
    const result = await dispatch({ type: 'routine.save', workout: { name: `${form.name.trim()} copy`, restSec: form.restSec, items: copy(form.items) }, weekdays: [] });
    if (!result.ok) {
      setSaving(false);
      return setError(result.error.message);
    }
    onDone('Copied. The copy has no days yet.');
    navigate(href('body', 'workout', result.id!));
  };
  const erase = async () => {
    if (!(await send({ type: 'routine.delete', workoutId: id! }))) return;
    writeDraft(key, '');
    onDone(`${workout!.name} deleted. What you did with it is kept.`);
    navigate(href('body', 'train'), { replace: true });
  };

  const sets = form.items.reduce((sum, item) => sum + item.sets, 0);
  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const noName = tried && !form.name.trim();

  const back = <a className="round" href={href('body', 'train')} aria-label="Back to Train"><BackIcon size={22} /></a>;
  // Keeps the title in the middle when there is no button on the right.
  const noButton = <span className="body-bar-space" />;
  if (id && !workout) {
    return (
      <div className="body-builder">
        <header className="page-bar">{back}<h1 className="page-bar-title">Edit workout</h1>{noButton}</header>
        <p className="card body-rest-day">That workout is no longer here.</p>
      </div>
    );
  }

  return (
    <div className="body-builder">
      <header className="page-bar">
        {back}
        <h1 className="page-bar-title">{id ? 'Edit workout' : 'New workout'}</h1>
        {id ? <button type="button" className="round" aria-label="Copy or delete" aria-expanded={more} onClick={() => { setMore(!more); setSure(false); }}><MoreIcon size={22} /></button> : noButton}
      </header>
      {more && (
        <div className="body-buttons body-end">
          <Button disabled={saving} onClick={() => void remake()}>Copy</Button>
          {sure
            ? <Button variant="destructive" onClick={() => void erase()}>Delete for good</Button>
            : <Button onClick={() => setSure(true)}>Delete</Button>}
        </div>
      )}
      {resumed && draft && (
        <div className="body-line body-draft">
          <p>Not saved yet.</p>
          <Button onClick={discard}>Discard</Button>
        </div>
      )}

      <div>
        <div className="body-name">
          <input id="workout-name" aria-label="Workout name" placeholder="Workout name" autoComplete="off" enterKeyHint="done" maxLength={60} aria-invalid={noName || undefined} aria-describedby={noName ? 'workout-name-error' : undefined} value={form.name} onChange={(e) => change({ name: e.target.value })} />
          <label htmlFor="workout-name" aria-hidden><PencilIcon size={22} /></label>
        </div>
        {noName && <p className="body-error" id="workout-name-error" role="alert">Name the workout.</p>}
      </div>

      <div className="hero body-total" role="status">
        <div>
          <p className="body-total-time num">{timeLabel(form) || 'No time yet'}</p>
          <p className="hero-note num">{count(form.items.length, 'exercise')}, {count(sets, 'set')}</p>
        </div>
        <TimerIcon size={34} />
      </div>

      <div className="card body-restall">
        <div>
          <p>Rest between sets</p>
          <p className="body-note">For every exercise</p>
        </div>
        <Stepper what="Rest between sets" limit="restSec" value={form.restSec} onChange={(restSec) => change({ restSec: restSec! })} />
      </div>

      <section aria-labelledby="body-exercises" className="body-column body-tight">
        <h2 className="body-heading" id="body-exercises">Exercises</h2>
        {form.items.length > 0 && (
          <ol className="body-items">
            {form.items.map((item, at) => {
              const name = nameOf(item);
              const shown = open === item.id;
              const last = shown ? lastLine(lastSession(data, item.exerciseId)?.sets.filter((s) => s.exerciseId === item.exerciseId) ?? []) : '';
              const wrong = !exercises.has(item.exerciseId) ? 'This exercise is gone. Remove it.' : !shown && badNumber(item) ? 'Open this to fix a number.' : '';
              const timed = item.seconds !== undefined;
              return (
                <li className="card body-item" key={item.id} data-open={shown || undefined}>
                  <div className="body-item-head">
                    <h3>
                      <button type="button" id={`item-${item.id}`} aria-expanded={shown} onClick={() => toggle(item.id)}>
                        <span>
                          <b>{name}</b>
                          <small className="num">{shown ? last : itemLine(item, form.restSec)}</small>
                        </span>
                        {!shown && <CaretDownIcon size={20} />}
                      </button>
                    </h3>
                    {shown && <button type="button" className="body-icon body-item-more" aria-label={`Move or remove ${name}`} aria-expanded={menu} onClick={() => setMenu(!menu)}><MoreIcon size={22} /></button>}
                  </div>
                  {wrong && <p className="body-error" role="alert">{wrong}</p>}
                  {shown && menu && (
                    <div className="body-buttons">
                      <Button id={`up-${item.id}`} aria-disabled={at === 0 || undefined} onClick={() => move(at, -1, `up-${item.id}`)}>Move up</Button>
                      <Button id={`down-${item.id}`} aria-disabled={at === form.items.length - 1 || undefined} onClick={() => move(at, 1, `down-${item.id}`)}>Move down</Button>
                      <Button onClick={() => changeItem(item, timed ? { seconds: undefined, reps: 10 } : { reps: undefined, seconds: 30 })}>{timed ? 'Count reps' : 'Time it'}</Button>
                      <Button onClick={() => { const [next] = copy([item]); insert(next!, at + 1); focus.current = `item-${next!.id}`; }}>Copy</Button>
                      <Button onClick={() => remove(item, at)}>Remove</Button>
                    </div>
                  )}
                  {shown && (
                    <div className="body-steppers">
                      <Stepper label="Sets" what={`${name} sets`} limit="sets" value={item.sets} onChange={(n) => changeItem(item, { sets: n! })} />
                      {timed
                        ? <Stepper label="Seconds" what={`${name} seconds`} limit="seconds" value={item.seconds} onChange={(n) => changeItem(item, { seconds: n! })} />
                        : <Stepper label="Reps" what={`${name} reps`} limit="reps" value={item.reps} onChange={(n) => changeItem(item, { reps: n! })} />}
                      <Stepper label="Weight" what={`${name} weight in kg`} limit="loadKg" value={item.loadKg} onChange={(loadKg) => changeItem(item, { loadKg })} />
                      <Stepper label="Rest" what={`${name} rest`} limit="restSec" value={item.restSec ?? form.restSec} onChange={(restSec) => changeItem(item, { restSec })} />
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        <Button id="add-exercise" block onClick={() => { added.current = null; setAdding(true); }}><PlusIcon size={18} />Add exercise</Button>
        {tried && !form.items.length && <p className="body-error" role="alert">Add at least one exercise.</p>}
      </section>

      <fieldset className="body-weekdays">
        <legend>Every week on</legend>
        <div>
          {WEEK_ORDER.map((day) => {
            const on = form.weekdays.includes(day);
            return <button type="button" key={day} aria-pressed={on} onClick={() => change({ weekdays: (on ? form.weekdays.filter((d) => d !== day) : [...form.weekdays, day]).sort() })}>{DAY_NAMES[day]!.slice(0, 3)}</button>;
          })}
        </div>
      </fieldset>

      <Button variant="primary" block className="body-save" disabled={saving} onClick={() => void save()}>Save workout</Button>
      <p className="body-error" role="alert">{error}</p>
      {!resumed && draft && <Button variant="plain" onClick={discard}>Discard changes</Button>}

      {adding !== null && (
        <AddExercise
          exercises={data.body.exercises}
          open={adding}
          onClose={() => setAdding(false)}
          returnTo={() => (added.current ? document.getElementById(added.current) : null)}
          onPick={(exerciseId) => {
            const item = newItem(newId(), exerciseId, lastSession(data, exerciseId)?.sets.filter((s) => s.exerciseId === exerciseId) ?? []);
            insert(item, form.items.length);
            added.current = `item-${item.id}`;
            setAdding(false);
          }}
        />
      )}
    </div>
  );
}
