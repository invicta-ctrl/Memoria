// A lift, set by set with rest, then the finish screen. Everything but what is being announced is in the draft.
import { useEffect, useReducer, useRef, useState } from 'react';
import { Button, buttonVariants, GroupedList, GroupedRow, Sheet } from '../../components';
import { BackIcon, CheckIcon, PlayIcon } from '../../components/icons';
import { formatClock, secondsLeft } from '../../core/countdown';
import { useAppData } from '../../core/data-context';
import { addDays, dayKey, daysBetween } from '../../core/dates';
import { readDraft, useDraft, writeDraft } from '../../core/drafts';
import { href, navigate } from '../../core/router';
import type { AppData, DayKey } from '../../core/types';
import { Figure, Posed } from '../../figure/Figure';
import { bestView } from '../../figure/layers';
import { poseFor, poseWords } from '../../figure/poses';
import { MuscleThumb, spotOf } from './Card';
import { anyDone, badSet, doneLogs, doneTimes, finish, goTo, isLeft, markDone, minutes, nextPlace, openLift, parseLift, refresh, restsAfter, SESSION_DRAFT, shiftRest, skipSet, typeSet, undoSet, written, type Lift, type LiftItem } from './session';
import { amount, detail, lastLine, lastSession, MUSCLE_LABELS, SPOT, worked } from './logic';
import { dayName, nextPlanned, weekPlan, weeksInARow } from './plan';
import { Choices } from './send';
import { Stepper } from './Stepper';

const EFFORTS = [{ value: 3, label: 'Easy' }, { value: 5, label: 'Good' }, { value: 8, label: 'Hard' }, { value: 10, label: 'Too much' }];

const save = (lift: Lift) => writeDraft(SESSION_DRAFT, JSON.stringify(lift));
const discard = () => writeDraft(SESSION_DRAFT, '');
const nameOf = (data: AppData, exerciseId: string) => data.body.exercises.find((e) => e.id === exerciseId)?.name ?? exerciseId;
const counted = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The way back to the open session, from Today and Train. */
export function ContinueSession() {
  const [text] = useDraft(SESSION_DRAFT);
  const lift = parseLift(text);
  return lift && <a className={buttonVariants({ variant: 'primary', block: true })} href={href('body', 'train', lift.startId)}>Continue {lift.title}</a>;
}

/** Draws again a few times a second, so that what is counted from the time of day stays right. */
function useNow(): number {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, []);
  return Date.now();
}

/** Keeps the screen on while the session is showing. The browser lets go by itself when the page is hidden. */
function useAwake() {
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
function useTop() {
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
        <Button block onClick={() => save(openLift(source, Date.now()))}>Discard it and start {source.title}</Button>
        <a className={buttonVariants({ variant: 'plain' })} href={href('body', 'train')}>Back to Train</a>
      </div>
    );
  }
  if (!lift) return null;

  return (
    <>
      {lift.endedAt === undefined
        ? <Session data={data} lift={lift} edited={edited} onEnd={() => setEnding(true)} />
        : <Finish data={data} today={today} lift={lift} onDone={onDone} />}
      <Sheet open={ending} onOpenChange={setEnding} title={`End ${lift.title}?`}>
        {anyDone(lift) && <Button variant="primary" block onClick={() => { setEnding(false); save(finish(lift, Date.now())); }}>Finish</Button>}
        <Button variant="destructive" block onClick={() => { setEnding(false); discard(); }}>Discard</Button>
        <Button block onClick={() => setEnding(false)}>Keep going</Button>
      </Sheet>
    </>
  );
}

function Session({ data, lift, edited, onEnd }: { data: AppData; lift: Lift; edited: boolean; onEnd: () => void }) {
  const now = useNow();
  const heading = useTop();
  const main = useRef<HTMLButtonElement>(null);
  useAwake();
  // The end of a rest or of a timed set is shown and said. A set marked done is only said: the row of sets shows it.
  const [said, setSaid] = useState('');
  const [heard, setHeard] = useState('');
  const [error, setError] = useState('');
  const item = lift.items[lift.item]!;
  const set = item.sets[lift.set]!;
  const timed = set.seconds !== undefined;
  const name = nameOf(data, item.exerciseId);
  const last = lastLine(lastSession(data, item.exerciseId)?.sets.filter((s) => s.exerciseId === item.exerciseId) ?? []);
  const next = nextPlace(lift);
  const others = lift.items.map((_, k) => (lift.item + k) % lift.items.length).filter((i) => i !== lift.item && lift.items[i]!.sets.some(isLeft));
  const place = `${lift.item}:${lift.set}`;
  // The figure shows only what the exercise on screen works.
  const { muscles, primary, lit } = worked(data, [{ exerciseId: item.exerciseId, sets: 1 }]);
  const pose = poseFor(data.body.exercises.find((e) => e.id === item.exerciseId));
  const all = lift.items.flatMap((i) => i.sets);
  const sofar = all.filter((s) => s.at !== undefined).length;

  useEffect(() => setError(''), [place]);
  useEffect(() => {
    const over = (end: number) => now >= end;
    if (lift.rest !== undefined && over(lift.rest)) {
      // A buzz only when it has just ended: the browser drops it on a silent phone and before any tap.
      if (now - lift.rest < 2000 && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(200);
      setHeard('');
      setSaid('Rest over. Next set.');
      save({ ...lift, rest: undefined });
    } else if (lift.work !== undefined && over(lift.work)) {
      if (now - lift.work < 2000 && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(200);
      setHeard('');
      setSaid('Time is up.');
      save({ ...lift, work: undefined });
    }
  });

  const change = (to: Lift, message = '') => {
    setSaid('');
    setHeard(message);
    setError('');
    save(to);
  };
  const done = () => {
    if (badSet(set)) return setError('Check the numbers of this set.');
    change(markDone(lift, Date.now()), `${name}, set ${lift.set + 1} done.`);
  };
  const open = (i: number, s?: number) => change(goTo(lift, i, s));
  // A press that ends the rest takes its own button away, so the keyboard goes on to the main one.
  const rested = (to: Lift) => {
    change(to);
    if (to.rest === undefined) main.current?.focus();
  };

  return (
    <div className="body-lift">
      {/* Back leaves the session open: Train and Today then say Continue. */}
      <header className="page-bar">
        <a className="round" href={href('body', 'train')} aria-label="Back to Train"><BackIcon size={22} /></a>
        <h1 ref={heading} tabIndex={-1} className="page-bar-title">{lift.title}</h1>
        <span className="page-bar-end"><Button onClick={onEnd}>End</Button></span>
      </header>
      <p className="body-note" role="status">{edited ? 'The workout changed. Done sets are kept.' : ''}</p>

      {pose ? (
        <div className="body-stage posed-place">
          <Posed pose={pose} alt={poseWords(pose, primary)} />
        </div>
      ) : (
        <div className="body-stage" data-legs={(SPOT[primary[0] ?? 'chest'] > 0.45) || undefined} style={spotOf(primary)}>
          <Figure view={bestView(primary)} lit={lit} alt={muscles.length ? `Body figure. ${name} works ${muscles.map((m) => MUSCLE_LABELS[m].toLowerCase()).join(', ')}.` : 'Body figure.'} />
        </div>
      )}

      <section className="body-frost body-deck" aria-label="This exercise">
      <nav className="body-thumbs" aria-label="Exercises">
        {lift.items.map((other, i) => {
          const over = !other.sets.some(isLeft);
          return (
            <button key={other.key} type="button" aria-current={i === lift.item ? 'step' : undefined} aria-label={`${i + 1}, ${nameOf(data, other.exerciseId)}${over ? ', no sets left' : ''}`} onClick={() => open(i)}>
              <MuscleThumb exercise={data.body.exercises.find((e) => e.id === other.exerciseId)} />
              {over && <CheckIcon size={16} className="body-over" />}
            </button>
          );
        })}
      </nav>

      <div className="body-progress">
        <div role="progressbar" aria-label="Sets done" aria-valuemin={0} aria-valuemax={all.length} aria-valuenow={sofar} aria-valuetext={`${sofar} of ${all.length} sets`}>
          <i style={{ width: `${(sofar / all.length) * 100}%` }} />
        </div>
        <p className="num">
          <span><span className="visually-hidden">Time </span>{formatClock(secondsLeft(now, lift.startedAt))}</span>
          <span aria-hidden>{sofar} of {all.length} sets</span>
        </p>
      </div>

      <section className="body-resting" aria-label="Rest">
        {lift.rest !== undefined && (
          <>
            <p className="body-count num" role="timer" aria-label="Rest left">{formatClock(secondsLeft(lift.rest, now))}</p>
            <div className="body-transport">
              <button type="button" aria-label="−15 s" onClick={() => rested(shiftRest(lift, -15, Date.now()))}>−15</button>
              <button type="button" className="body-go" aria-label="Skip rest" onClick={() => rested({ ...lift, rest: undefined })}><PlayIcon size={24} filled /></button>
              <button type="button" aria-label="+15 s" onClick={() => change(shiftRest(lift, 15, Date.now()))}>+15</button>
            </div>
          </>
        )}
        <p className="body-note" role="status">{said}</p>
        <p className="visually-hidden" role="status">{heard}</p>
      </section>

      <div className="body-exercise">
        <div>
          <h2 className="body-title">{name}</h2>
          <p className="body-note num">Exercise {lift.item + 1} of {lift.items.length}</p>
        </div>
        {last && <p className="body-note num">{last}</p>}
      </div>

      <ol className="body-strip" aria-label="Sets">
        {item.sets.map((s, i) => {
          const text = s.at !== undefined ? (s.seconds === undefined ? `${s.reps} reps` : amount(s)) : s.skipped ? 'Skipped' : `Set ${i + 1}`;
          return (
            <li key={i}>
              <button type="button" className="body-chip num" aria-current={i === lift.set ? 'step' : undefined} aria-label={s.at !== undefined ? `Set ${i + 1}, ${text}, done` : s.skipped ? `Set ${i + 1}, Skipped` : undefined} onClick={() => open(lift.item, i)}>
                {s.at !== undefined && <CheckIcon size={16} />}{text}
              </button>
            </li>
          );
        })}
      </ol>

      <Numbers key={`${item.key}:${lift.set}`} item={item} index={lift.set} onChange={(patch) => change(typeSet(lift, patch))} />

      {timed && set.at === undefined && (
        <>
          {lift.work !== undefined && <p className="body-count num" role="timer" aria-label="Set time left">{formatClock(secondsLeft(lift.work, now))}</p>}
          {/* One button for Start and Stop, so that the keyboard stays on it. */}
          <Button block disabled={lift.work === undefined && badSet(set)} onClick={() => change(lift.work === undefined ? { ...lift, rest: undefined, work: Date.now() + set.seconds! * 1000 } : { ...lift, work: undefined })}>{lift.work === undefined ? 'Start' : 'Stop'}</Button>
        </>
      )}

      {/* During a rest, Skip rest is the one orange. */}
      {set.at === undefined
        ? <Button ref={main} variant={lift.rest === undefined ? 'primary' : 'secondary'} block className="body-main" onClick={done}>{restsAfter(lift) ? `Done, rest ${formatClock(item.restSec)}` : 'Done'}</Button>
        : <Button ref={main} variant="primary" block className="body-main" onClick={() => (next ? open(next.item, next.set) : change(finish(lift, Date.now())))}>{next ? 'Next set' : 'Finish'}</Button>}
      {set.at === undefined
        ? <Button variant="plain" onClick={() => change(skipSet(lift, Date.now()))}>Skip this set</Button>
        : <Button variant="plain" onClick={() => change(undoSet(lift))}>Undo this set</Button>}
      <p className="body-error" role="alert">{error || (badSet(set) && set.at !== undefined ? 'Check the numbers of this set.' : '')}</p>
      </section>

      {others.length > 0 && (
        <GroupedList header="Next">
          {others.map((i) => {
            const other = lift.items[i]!;
            const left = other.sets.filter(isLeft);
            const first = left[0]!;
            return <GroupedRow key={other.key} title={nameOf(data, other.exerciseId)} subtitle={<span className="num">{[`${left.length} × ${amount(first)}`, first.loadKg ? `${first.loadKg} kg` : ''].filter(Boolean).join(', ')}</span>} onClick={() => open(i)} />;
          })}
        </GroupedList>
      )}
    </div>
  );
}

/** Weight, and reps or seconds, of the set on screen. */
function Numbers({ item, index, onChange }: { item: LiftItem; index: number; onChange: (patch: { reps?: number; seconds?: number; loadKg?: number }) => void }) {
  const set = item.sets[index]!;
  const timed = set.seconds !== undefined;
  return (
    <div className="body-steppers">
      <Stepper label="Weight" what="Weight in kg" limit="loadKg" value={set.loadKg} onChange={(loadKg) => onChange({ loadKg })} />
      {timed
        ? <Stepper label="Seconds" what="Seconds" limit="seconds" value={set.seconds} onChange={(seconds) => onChange({ seconds })} />
        : <Stepper label="Reps" what="Reps" limit="reps" value={set.reps} onChange={(reps) => onChange({ reps })} />}
    </div>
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
  const busy = useRef(false);
  const sets = doneLogs(lift);
  const times = doneTimes(lift);
  const durationMin = minutes(lift.startedAt, lift.endedAt!, times.length ? Math.max(...times) : lift.endedAt!);
  // The day of the first set, so that a session over midnight stays on the day it was planned for.
  const date = dayKey(new Date(times.length ? Math.min(...times) : lift.endedAt!));
  const inPlan = data.body.split.some((s) => s.id === lift.splitId);
  const exercises = new Set(sets.map((s) => s.exerciseId)).size;

  // What the week looks like with this session in it, before it is saved.
  const after: AppData = { ...data, body: { ...data.body, sessions: [...data.body.sessions, { id: '', date, completedAt: '', splitId: lift.splitId, type: 'lift', title: lift.title, sets, durationMin, muscles: {}, intensity: 'moderate' }] } };
  const week = data.body.split.some((s) => s.workoutId) ? weekPlan(after, today) : [];
  const run = weeksInARow(after, today);
  const next = nextPlanned(after, today);
  const when = next && (next.day === today ? 'Today' : next.day === addDays(today, 1) ? 'Tomorrow' : `${daysBetween(today, next.day) === 7 ? 'Next ' : ''}${dayName(next.day)}`);

  const store = async () => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError('');
    const result = await dispatch({ type: 'workout.complete', key: String(lift.startedAt), ...(inPlan ? { splitId: lift.splitId } : {}), ...(lift.workoutId ? { workoutId: lift.workoutId } : {}), sessionType: 'lift', title: lift.title, sets, durationMin, ...(lift.effort ? { effort: lift.effort } : {}), date });
    if (result.ok) {
      onDone(`${lift.title} saved.`);
      return discard();
    }
    busy.current = false;
    setSaving(false);
    setError(result.error.message);
  };

  return (
    <div className="body-lift body-finish">
      <div>
        <h1 ref={heading} tabIndex={-1}>{lift.title} is done</h1>
        <p className="body-note num">{durationMin} min, {counted(sets.length, 'set')}, {counted(exercises, 'exercise')}</p>
      </div>
      {week.length > 0 && <Arc value={week.filter((s) => s.state === 'done').length} max={week.length} />}
      {run > 0 && <p className="card body-rest-day">{counted(run, 'week')} in a row</p>}
      <div className="body-panel">
        <Choices label="How hard was it?" options={EFFORTS} picked={lift.effort ? [lift.effort] : []} onPick={([effort]) => save({ ...lift, effort })} />
      </div>
      {next && <p className="card body-rest-day">{when}: {next.split.title}<span className="body-sub">{detail(next.split)}</span></p>}
      <Button variant="primary" block className="body-main" disabled={saving} onClick={() => void store()}>Finish</Button>
      <Button variant="plain" onClick={() => save({ ...lift, endedAt: undefined })}>Back</Button>
      <p className="body-error" role="alert">{error}</p>
    </div>
  );
}
