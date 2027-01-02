// A lift: every exercise with a row for each set, ticked as it is done, with the rest counting in reach of the thumb.
// Then the finish screen. Everything but what is being announced is in the draft.
import { useEffect, useId, useReducer, useRef, useState } from 'react';
import { Button, buttonVariants, Sheet, TextField } from '../../components';
import { BackIcon, CheckIcon, MinusIcon, MoreIcon, PlusIcon } from '../../components/icons';
import { formatClock, secondsLeft } from '../../core/countdown';
import { useAppData } from '../../core/data-context';
import { addDays, dayKey, daysBetween } from '../../core/dates';
import { readDraft, useDraft, writeDraft } from '../../core/drafts';
import { href, navigate } from '../../core/router';
import type { AppData, DayKey, SetLog } from '../../core/types';
import { Figure } from '../../figure/Figure';
import { AddExercise } from './AddExercise';
import { HowTo } from './Exercise';
import { useLibrary } from './library';
import { addItem, addSet, anyDone, badSet, bests, doneLogs, doneTimes, dropItem, dropSet, finish, FREE, minutes, openLift, parseLift, refresh, SESSION_DRAFT, setRest, shiftRest, tick, typeSet, untick, volume, written, type Lift, type LiftItem, type LiftSet } from './session';
import { amount, detail, formatTime, lastSets, MUSCLE_LABELS, newItem, worked } from './logic';
import { ExercisePicture } from './Picture';
import { dayName, nextPlanned, weekPlan, weeksInARow } from './plan';
import { Choices } from './send';
import { Stepper } from './Stepper';

const EFFORTS = [{ value: 3, label: 'Easy' }, { value: 5, label: 'Good' }, { value: 8, label: 'Hard' }, { value: 10, label: 'Too much' }];

const save = (lift: Lift) => writeDraft(SESSION_DRAFT, JSON.stringify(lift));
const discard = () => writeDraft(SESSION_DRAFT, '');
const nameOf = (data: AppData, exerciseId: string) => data.body.exercises.find((e) => e.id === exerciseId)?.name ?? exerciseId;
const counted = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const kilos = (kg: number) => kg.toLocaleString('en-US');

/** The way back to the open session, from Today and Train. */
export function ContinueSession() {
  const [text] = useDraft(SESSION_DRAFT);
  const lift = parseLift(text);
  return lift && <a className={buttonVariants({ variant: 'primary', block: true })} href={href('body', 'train', lift.startId)}>Continue {lift.title}</a>;
}

/** Draws again a few times a second, so that what is counted from the time of day stays right. */
export function useNow(): number {
  const [, again] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const id = setInterval(again, 250);
    return () => clearInterval(id);
  }, []);
  return Date.now();
}

/** Keeps the screen on while the session is showing. The browser lets go by itself when the page is hidden. */
export function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let left = false;
    const ask = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await navigator.wakeLock?.request('screen');
        if (left) await next?.release();
        else lock = next;
      } catch {
        // Refused, for one by a low battery. The session works the same.
      }
    };
    void ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      left = true;
      document.removeEventListener('visibilitychange', ask);
      void lock?.release().catch(() => undefined);
    };
  }, []);
}

/** A new screen under the same address starts at its top, and a screen reader starts at its heading. */
export function useTop() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (document.activeElement !== document.body) return;
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);
  return heading;
}

export function LiftScreen({ data, today, startId, onDone }: { data: AppData; today: DayKey; startId: string; onDone: (message: string) => void }) {
  const [text] = useDraft(SESSION_DRAFT);
  const kept = parseLift(text);
  const source = written(data, startId);
  const mine = kept !== null && (kept.startId === startId || (source !== undefined && ((source.workoutId !== undefined && kept.workoutId === source.workoutId) || (source.splitId !== undefined && kept.splitId === source.splitId))));
  const now = mine ? written(data, kept.workoutId ?? kept.splitId ?? kept.startId) : undefined;
  const lift = mine ? (now ? refresh(kept, now) : kept) : null;
  const [edited, setEdited] = useState(false);
  const [ending, setEnding] = useState(false);
  const opened = useRef(false);

  useEffect(() => {
    // Read here and not from the render, so that running twice opens one session.
    if (parseLift(readDraft(SESSION_DRAFT))) {
      opened.current = true;
      return;
    }
    // It was finished or discarded, here or in another tab.
    if (opened.current) navigate(href('body', 'train'), { replace: true });
    else if (source) {
      opened.current = true;
      save(openLift(source, Date.now()));
    }
  });
  useEffect(() => {
    if (!lift || lift === kept) return;
    save(lift);
    setEdited(true);
  });

  if (kept && !mine && source) {
    return (
      <div className="body-lift">
        <h1>{kept.title} is still open</h1>
        <p className="body-note">Only one session is open at a time.</p>
        <a className={buttonVariants({ variant: 'primary', block: true })} href={href('body', 'train', kept.startId)}>Continue {kept.title}</a>
        <Button block onClick={() => save(openLift(source, Date.now()))}>Discard it and start {source.startId === FREE ? 'a new one' : source.title}</Button>
        <a className={buttonVariants({ variant: 'plain' })} href={href('body', 'train')}>Back to Train</a>
      </div>
    );
  }
  if (!lift) return null;

  return (
    <>
      {lift.endedAt === undefined
        ? <Session data={data} lift={lift} edited={edited} onDiscard={() => setEnding(true)} />
        : <Finish data={data} today={today} lift={lift} onDone={onDone} />}
      <Sheet open={ending} onOpenChange={setEnding} title={`Discard ${lift.title}?`} description={anyDone(lift) ? 'The sets you ticked are not saved.' : 'Nothing is ticked yet.'}>
        <Button variant="destructive" block onClick={() => { setEnding(false); discard(); }}>Discard</Button>
        <Button block onClick={() => setEnding(false)}>Keep going</Button>
      </Sheet>
    </>
  );
}

function Session({ data, lift, edited, onDiscard }: { data: AppData; lift: Lift; edited: boolean; onDiscard: () => void }) {
  const now = useNow();
  const heading = useTop();
  useAwake();
  // The end of a rest or of a timed set is shown and said. A tick is only said: its row shows it.
  const [said, setSaid] = useState('');
  const [heard, setHeard] = useState('');
  const [adding, setAdding] = useState<boolean | null>(null);
  const [how, setHow] = useState<{ id: string; open: boolean } | null>(null);
  const library = useLibrary();
  const added = useRef<string | null>(null);
  const tickNext = useRef(false);
  const logs = doneLogs(lift);
  const all = lift.items.reduce((n, item) => n + item.sets.length, 0);
  const shown = how && data.body.exercises.find((e) => e.id === how.id);

  useEffect(() => {
    const over = (end: number) => now >= end;
    const buzz = (end: number) => {
      // Only when it has just ended: the browser drops it on a silent phone and before any tap.
      if (now - end < 2000 && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(200);
    };
    if (lift.rest !== undefined && over(lift.rest)) {
      buzz(lift.rest);
      setHeard('');
      setSaid('Rest over. Next set.');
      save({ ...lift, rest: undefined });
    } else if (lift.work !== undefined && over(lift.work)) {
      buzz(lift.work);
      setHeard('');
      setSaid('Time is up.');
      save({ ...lift, work: undefined });
    }
  });

  const change = (to: Lift, message = '') => {
    setSaid('');
    setHeard(message);
    save(to);
  };
  /** A press that ends the rest takes its own button away, so the keyboard goes to the next tick. */
  const rest = (to: Lift) => {
    if (to.rest === undefined) tickNext.current = true;
    change(to);
  };
  useEffect(() => {
    if (!tickNext.current) return;
    tickNext.current = false;
    document.querySelector<HTMLElement>('.lift-sets [aria-current] .lift-tick')?.focus({ preventScroll: true });
  });

  return (
    <div className="body-lift" data-session>
      {/* Back leaves the session open: Train and Today then say Continue. */}
      <header className="page-bar">
        <a className="round" href={href('body', 'train')} aria-label="Back to Train"><BackIcon size={22} /></a>
        <h1 ref={heading} tabIndex={-1} className="page-bar-title">{lift.title}</h1>
        <span className="page-bar-end"><Button variant="primary" disabled={!anyDone(lift)} onClick={() => change(finish(lift, Date.now()))}>Finish</Button></span>
      </header>
      <p className="body-note" role="status">{edited ? 'The workout changed. Done sets are kept.' : ''}</p>

      <dl className="lift-sum num">
        <div><dt>Time</dt><dd>{formatTime(secondsLeft(now, lift.startedAt))}</dd></div>
        <div><dt>Lifted</dt><dd>{kilos(volume(logs))}<small>kg</small></dd></div>
        <div><dt>Sets</dt><dd>{logs.length}<small>of {all}</small></dd></div>
      </dl>

      {!lift.items.length && <p className="card body-rest-day">Add your first exercise. There are {library ? library.all.length : 'hundreds'} to pick from.</p>}
      {lift.items.map((item, i) => <ItemCard key={item.key} data={data} lift={lift} item={item} index={i} now={now} change={change} onHow={() => setHow({ id: item.exerciseId, open: true })} />)}

      <Button id="lift-add" variant={lift.items.length ? 'secondary' : 'primary'} block className="body-main" onClick={() => { added.current = null; setAdding(true); }}><PlusIcon size={18} />Add exercise</Button>
      <Button variant="plain" onClick={onDiscard}>Discard this workout</Button>

      <section className="lift-rest" data-on={lift.rest !== undefined || undefined} aria-label="Rest">
        {lift.rest !== undefined && (
          <div>
            <button type="button" aria-label="−15 s" onClick={() => rest(shiftRest(lift, -15, Date.now()))}>−15</button>
            <p className="num" role="timer" aria-label="Rest left">{formatClock(secondsLeft(lift.rest, now))}</p>
            <button type="button" aria-label="+15 s" onClick={() => change(shiftRest(lift, 15, Date.now()))}>+15</button>
            <button type="button" className="lift-skip" onClick={() => rest({ ...lift, rest: undefined })}>Skip rest</button>
          </div>
        )}
        <p className="body-note" role="status">{said}</p>
        <p className="visually-hidden" role="status">{heard}</p>
      </section>

      {adding !== null && (
        <AddExercise
          data={data}
          open={adding}
          onClose={() => setAdding(false)}
          returnTo={() => (added.current ? document.getElementById(added.current) : document.getElementById('lift-add'))}
          onPick={(exerciseId, hold) => {
            const { sets, reps, seconds, loadKg } = newItem('', exerciseId, lastSets(data, exerciseId), hold);
            const to = addItem(lift, { exerciseId, restSec: data.settings.restSeconds, sets: Array.from({ length: sets }, () => (seconds === undefined ? { reps, loadKg } : { seconds, loadKg })) }, Date.now());
            added.current = `lift-${to.items.at(-1)!.key}`;
            change(to);
            setAdding(false);
          }}
        />
      )}
      {how && shown && <Sheet open={how.open} onOpenChange={(open) => setHow({ ...how, open })} title={shown.name}><HowTo exercise={{ on: '', ...shown }} /></Sheet>}
    </div>
  );
}

/** "60 × 8", "45 s": what this set was the last time. */
const before = (set: SetLog | undefined) => (set ? (set.loadKg ? `${set.loadKg} × ${amount(set)}` : amount(set)) : '–');

function ItemCard({ data, lift, item, index, now, change, onHow }: { data: AppData; lift: Lift; item: LiftItem; index: number; now: number; change: (to: Lift, message?: string) => void; onHow: () => void }) {
  const [menu, setMenu] = useState(false);
  const [error, setError] = useState('');
  const name = nameOf(data, item.exerciseId);
  const last = lastSets(data, item.exerciseId);
  const timed = item.sets[0]?.seconds !== undefined;
  const at = lift.item === index ? lift.set : -1;
  const turn = at >= 0 ? item.sets[at] : undefined;

  const press = (s: number) => {
    const set = item.sets[s]!;
    setError('');
    if (set.at !== undefined) return change(untick(lift, index, s), `${name}, set ${s + 1} not done.`);
    if (badSet(set)) return setError(`Check the numbers of set ${s + 1}.`);
    change(tick(lift, index, s, Date.now()), `${name}, set ${s + 1} done.`);
  };

  return (
    <section className="card lift-item" aria-label={name}>
      <header>
        <button type="button" className="lift-pic" aria-label={`How to do ${name}`} onClick={onHow}><ExercisePicture exercise={data.body.exercises.find((e) => e.id === item.exerciseId)} /></button>
        <div>
          <h2 id={`lift-${item.key}`} tabIndex={-1}>{name}</h2>
          <p className="body-note num">{item.restSec ? `Rest ${formatClock(item.restSec)}` : 'No rest'}</p>
        </div>
        <button type="button" className="body-icon" aria-label={`Change ${name}`} aria-expanded={menu} onClick={() => setMenu(!menu)}><MoreIcon size={22} /></button>
      </header>
      {menu && (
        <div className="lift-menu">
          <Stepper label="Rest" what={`${name} rest`} limit="restSec" value={item.restSec} onChange={(restSec) => change(setRest(lift, index, restSec!))} />
          <Button onClick={() => { change(dropItem(lift, index)); document.getElementById('lift-add')?.focus(); }}>Remove {name}</Button>
        </div>
      )}
      <div className="lift-head" aria-hidden><span>Set</span><span>Last time</span><span>kg</span><span>{timed ? 'Seconds' : 'Reps'}</span><span /></div>
      <ol className="lift-sets" aria-label={`${name}, sets`}>
        {item.sets.map((set, s) => (
          <SetRow key={s} name={name} set={set} number={s + 1} was={last[s]} here={at === s} removable={menu && item.sets.length > 1 && set.at === undefined}
            onType={(patch) => { setError(''); change(typeSet(lift, index, s, patch)); }} onTick={() => press(s)} onRemove={() => change(dropSet(lift, index, s))} />
        ))}
      </ol>
      {timed && turn && turn.at === undefined && (
        <div className="lift-work">
          {lift.work !== undefined && <p className="num" role="timer" aria-label="Set time left">{formatClock(secondsLeft(lift.work, now))}</p>}
          {/* One button for Start and Stop, so that the keyboard stays on it. */}
          <Button disabled={lift.work === undefined && badSet(turn)} onClick={() => change(lift.work === undefined ? { ...lift, rest: undefined, work: Date.now() + turn.seconds! * 1000 } : { ...lift, work: undefined })}>{lift.work === undefined ? `Time set ${at + 1}` : 'Stop'}</Button>
        </div>
      )}
      <p className="body-error" role="alert">{error || (item.sets.some((set) => set.at !== undefined && badSet(set)) ? 'Check the numbers of the sets you ticked.' : '')}</p>
      <Button variant="plain" className="lift-more" onClick={() => change(addSet(lift, index))} aria-label={`Add set of ${name}`}><PlusIcon size={18} />Add set</Button>
    </section>
  );
}

/** What a field holds while it is typed in, so that "62." is not taken away under the thumb. */
function NumberField({ label, value, decimal, onChange }: { label: string; value: number | undefined; decimal?: boolean; onChange: (value: number | undefined) => void }) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? (value == null || Number.isNaN(value) ? '' : String(value));
  return (
    <input className="num" inputMode={decimal ? 'decimal' : 'numeric'} enterKeyHint="done" autoComplete="off" aria-label={label} placeholder={decimal ? '0' : '–'} value={shown}
      onFocus={(event) => event.target.select()} onBlur={() => setText(null)}
      onChange={(event) => {
        const next = event.target.value;
        setText(next);
        const n = Number(next.trim().replace(',', '.'));
        onChange(next.trim() && Number.isFinite(n) ? n : undefined);
      }} />
  );
}

function SetRow({ name, set, number, was, here, removable, onType, onTick, onRemove }: {
  name: string;
  set: LiftSet;
  number: number;
  was?: SetLog;
  here: boolean;
  removable: boolean;
  onType: (patch: Pick<LiftSet, 'reps' | 'seconds' | 'loadKg'>) => void;
  onTick: () => void;
  onRemove: () => void;
}) {
  const id = useId();
  const timed = set.seconds !== undefined;
  const done = set.at !== undefined;
  const what = `${name}, set ${number}`;
  return (
    <li data-done={done || undefined} aria-current={here && !done ? 'step' : undefined}>
      {removable
        ? <button type="button" className="lift-out" aria-label={`Remove ${what}`} onClick={onRemove}><MinusIcon size={18} /></button>
        : <span className="num" id={id}>{number}</span>}
      {/* A press takes last time's numbers. */}
      {was && !done
        ? <button type="button" className="lift-was num" aria-label={`${what}, use last time’s ${before(was)}`} onClick={() => onType({ loadKg: was.loadKg || undefined, ...(was.seconds === undefined ? (timed ? {} : { reps: was.reps }) : timed ? { seconds: was.seconds } : {}) })}>{before(was)}</button>
        : <span className="lift-was num">{before(was)}</span>}
      <NumberField label={`${what}, weight in kg`} decimal value={set.loadKg} onChange={(loadKg) => onType({ loadKg })} />
      {timed
        ? <NumberField label={`${what}, seconds`} value={set.seconds} onChange={(seconds) => onType({ seconds: seconds ?? Number.NaN })} />
        : <NumberField label={`${what}, reps`} value={set.reps} onChange={(reps) => onType({ reps })} />}
      <button type="button" className="lift-tick" aria-pressed={done} aria-label={`${what} done`} onClick={onTick}><CheckIcon size={22} /></button>
    </li>
  );
}

/** The week so far as half a ring: the thick orange of what is done, and a thin line with a knob where it ends. */
function Arc({ value, max }: { value: number; max: number }) {
  const share = Math.min(1, value / max);
  const half = (r: number) => `M ${100 - r} 100 A ${r} ${r} 0 0 1 ${100 + r} 100`;
  const angle = Math.PI * (1 - share);
  return (
    <div className="card body-arc" role="meter" aria-label="This week" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-valuetext={`${value} of ${max}`}>
      <svg viewBox="0 0 200 110" aria-hidden>
        <linearGradient id="body-amber" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="200" y2="0">
          <stop offset="0" style={{ stopColor: 'var(--accent-2)' }} />
          <stop offset="1" style={{ stopColor: 'var(--accent)' }} />
        </linearGradient>
        <path className="body-arc-track" d={half(92)} strokeWidth={3} />
        <path className="body-arc-track" d={half(70)} strokeWidth={24} />
        {share > 0 && <path className="body-arc-fill" d={half(92)} strokeWidth={3} pathLength={100} strokeDasharray={`${share * 100} 100`} />}
        {share > 0 && <path className="body-arc-fill" d={half(70)} strokeWidth={24} pathLength={100} strokeDasharray={`${share * 100} 100`} />}
        <circle cx={100 + 92 * Math.cos(angle)} cy={100 - 92 * Math.sin(angle)} r={6} />
      </svg>
      <p aria-hidden><b className="num">{value} of {max}</b> this week</p>
    </div>
  );
}

function Finish({ data, today, lift, onDone }: { data: AppData; today: DayKey; lift: Lift; onDone: (message: string) => void }) {
  const { dispatch } = useAppData();
  const heading = useTop();
  useAwake();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [keep, setKeep] = useState(false);
  const busy = useRef(false);
  const sets = doneLogs(lift);
  const times = doneTimes(lift);
  const durationMin = minutes(lift.startedAt, lift.endedAt!, times.length ? Math.max(...times) : lift.endedAt!);
  // The day of the first set, so that a session over midnight stays on the day it was planned for.
  const date = dayKey(new Date(times.length ? Math.min(...times) : lift.endedAt!));
  const inPlan = data.body.split.some((s) => s.id === lift.splitId);
  const exercises = new Set(sets.map((s) => s.exerciseId)).size;
  const free = lift.startId === FREE;
  const title = lift.title.trim() || 'Lift';
  const best = bests(data, sets);
  const { muscles, lit } = worked(data, [...new Set(sets.map((s) => s.exerciseId))].map((exerciseId) => ({ exerciseId, sets: sets.filter((s) => s.exerciseId === exerciseId).length })));

  // What the week looks like with this session in it, before it is saved.
  const after: AppData = { ...data, body: { ...data.body, sessions: [...data.body.sessions, { id: '', date, completedAt: '', splitId: lift.splitId, type: 'lift', title, sets, durationMin, muscles: {}, intensity: 'moderate' }] } };
  const week = data.body.split.some((s) => s.workoutId) ? weekPlan(after, today) : [];
  const run = weeksInARow(after, today);
  const next = nextPlanned(after, today);
  const when = next && (next.day === today ? 'Today' : next.day === addDays(today, 1) ? 'Tomorrow' : `${daysBetween(today, next.day) === 7 ? 'Next ' : ''}${dayName(next.day)}`);

  const store = async () => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError('');
    const stop = (message: string) => {
      busy.current = false;
      setSaving(false);
      setError(message);
    };
    const result = await dispatch({ type: 'workout.complete', key: String(lift.startedAt), ...(inPlan ? { splitId: lift.splitId } : {}), ...(lift.workoutId ? { workoutId: lift.workoutId } : {}), sessionType: 'lift', title, sets, durationMin, ...(lift.effort ? { effort: lift.effort } : {}), ...(lift.note?.trim() ? { note: lift.note.trim() } : {}), date });
    if (!result.ok) return stop(result.error.message);
    if (free && keep) {
      const items = lift.items.flatMap((item, i) => {
        const did = item.sets.filter((s) => s.at !== undefined);
        const top = did.at(-1);
        return top ? [{ id: `done-${i + 1}`, exerciseId: item.exerciseId, sets: did.length, ...(top.seconds === undefined ? { reps: top.reps! } : { seconds: top.seconds }), ...(top.loadKg ? { loadKg: top.loadKg } : {}), restSec: item.restSec }] : [];
      });
      const kept = await dispatch({ type: 'routine.save', workout: { name: title, restSec: data.settings.restSeconds, items }, weekdays: [] });
      // The session is saved by now, and sending it again changes nothing.
      if (!kept.ok) return stop(kept.error.message);
    }
    onDone(`${title} saved.`);
    discard();
  };

  return (
    <div className="body-lift body-finish">
      <div>
        <h1 ref={heading} tabIndex={-1}>{title} is done</h1>
        {run > 0 && <p className="body-note">{counted(run, 'week')} in a row</p>}
      </div>
      <section className="card lift-done" aria-label="What you did">
        <div className="lift-body">
          {(['front', 'back'] as const).map((view) => <Figure key={view} view={view} lit={lit} alt={view === 'front' ? `Body figure, front. Worked: ${muscles.map((m) => MUSCLE_LABELS[m].toLowerCase()).join(', ') || 'nothing'}.` : 'Body figure, back.'} />)}
        </div>
        <dl className="lift-sum num">
          <div><dt>Time</dt><dd>{durationMin}<small>min</small></dd></div>
          <div><dt>Lifted</dt><dd>{kilos(volume(sets))}<small>kg</small></dd></div>
          <div><dt>Sets</dt><dd>{sets.length}</dd></div>
          <div><dt>Exercises</dt><dd>{exercises}</dd></div>
        </dl>
        {best.length > 0 && <ul className="lift-best" aria-label="Heaviest yet">{best.map(({ exerciseId, loadKg }) => <li key={exerciseId}><b>{nameOf(data, exerciseId)}</b><span className="num">{loadKg} kg, your heaviest yet</span></li>)}</ul>}
      </section>
      {free && (
        <div className="body-panel">
          <TextField label="Name" maxLength={60} value={lift.title} onChange={(e) => save({ ...lift, title: e.target.value })} />
          <Choices label="Do it again later?" options={[{ value: 'keep', label: 'Keep it in my workouts' }]} picked={keep ? ['keep'] : []} onPick={(now) => setKeep(now.length > 0)} many />
        </div>
      )}
      <div className="body-panel">
        <Choices label="How hard was it?" options={EFFORTS} picked={lift.effort ? [lift.effort] : []} onPick={([effort]) => save({ ...lift, effort })} />
        <TextField label="Note" placeholder="Optional" value={lift.note ?? ''} onChange={(e) => save({ ...lift, note: e.target.value })} />
      </div>
      <Button variant="primary" block className="body-main" disabled={saving} onClick={() => void store()}>Save workout</Button>
      <p className="body-error" role="alert">{error}</p>
      <Button variant="plain" onClick={() => save({ ...lift, endedAt: undefined })}>Back to the sets</Button>
      {week.length > 0 && <Arc value={week.filter((s) => s.state === 'done').length} max={week.length} />}
      {next && <p className="card body-rest-day">{when}: {next.split.title}<span className="body-sub">{detail(next.split)}</span></p>}
    </div>
  );
}
