// The Train tab: the saved workouts, what is still open, runs, earlier workouts and the rest of the week's plan.
import { useState } from 'react';
import { Button, buttonVariants, GroupedList, GroupedRow, Pill } from '../../components';
import { PlusIcon, RunIcon } from '../../components/icons';
import { weekday } from '../../core/dates';
import { splitFor } from '../../core/rules';
import { href } from '../../core/router';
import type { AppData, DayKey, Workout } from '../../core/types';
import { timeLabel } from '../../core/workouts';
import { WEEK_ORDER } from './Builder';
import { ChangeSheet, slotKey } from './ChangeSheet';
import { ContinueSession } from './Lift';
import { detail, formatTime, outcome, shortDate } from './logic';
import { changeMark, DAY_NAMES, dayName, freeDay, weekPlan, type WeekSession } from './plan';
import { Outcome, useSend } from './send';
import { ICONS } from './Today';

const EARLIER = 6;

/** How this week's session of a workout or of the plan stands, when it is not simply still to come. */
const mark = (s?: WeekSession) => (s?.state === 'done' ? <Pill tone="success">Done</Pill> : s?.state === 'moved' ? <Pill>{dayName(s.on!)}</Pill> : s?.state === 'skipped' ? <Pill>Let go</Pill> : null);

export function Train({ data, today }: { data: AppData; today: DayKey }) {
  const { send, status, error } = useSend();
  const [changing, setChanging] = useState<{ session: WeekSession; open: boolean } | null>(null);
  const [all, setAll] = useState(false);
  const plan = weekPlan(data, today);
  const missed = plan.filter((s) => s.state === 'open');
  const newest = [...data.body.sessions].sort((a, b) => b.date.localeCompare(a.date) || b.completedAt.localeCompare(a.completedAt));
  const runs = newest.filter((s) => s.run).slice(0, all ? undefined : 3);
  const others = newest.filter((s) => !s.run);
  const change = (session: WeekSession) => setChanging({ session, open: true });
  // The rows of the split that no saved workout speaks for: runs and BJJ.
  const also = data.body.split
    .filter((s) => !data.body.workouts.some((w) => w.id === s.workoutId))
    .sort((a, b) => WEEK_ORDER.indexOf(a.weekday) - WEEK_ORDER.indexOf(b.weekday) || a.time.localeCompare(b.time));

  const row = (workout: Workout) => {
    const rows = data.body.split.filter((s) => s.workoutId === workout.id);
    const days = WEEK_ORDER.filter((day) => rows.some((s) => s.weekday === day)).map((day) => DAY_NAMES[day]!.slice(0, 3));
    const week = plan.filter((s) => s.split.workoutId === workout.id);
    const left = week.filter((s) => s.state !== 'done');
    // The next one still ahead, or else what was missed.
    const own = left.find((s) => (s.on ?? s.date) >= today) ?? left[0];
    // Logged against today's row, or the next one, so that the week counts it.
    const start = splitFor(data, today).find((s) => s.workoutId === workout.id)?.id ?? own?.split.id ?? rows[0]?.id ?? workout.id;
    const n = workout.items.length;
    return (
      <li className="row-item body-workout" key={workout.id}>
        <div className="body-workout-text">
          <h3>{workout.name}</h3>
          <p className="row-subtitle num">{[timeLabel(workout), `${n} ${n === 1 ? 'exercise' : 'exercises'}`, days.join(', ')].filter(Boolean).join(' · ')}</p>
        </div>
        {mark(own ?? week[0])}
        <div className="body-workout-actions">
          <a className={buttonVariants()} href={href('body', 'train', start)} aria-label={`Start ${workout.name}`}>Start</a>
          <a className={buttonVariants()} href={href('body', 'workout', workout.id)} aria-label={`Edit ${workout.name}`}>Edit</a>
          {own && <Button variant="plain" onClick={() => change(own)} aria-label={`Change ${workout.name}`}>Change</Button>}
        </div>
      </li>
    );
  };

  return (
    <div className="body-grid">
      <div className="body-column">
        <ContinueSession />
        <section className="body-column body-tight" aria-labelledby="body-workouts">
          <h2 className="body-heading" id="body-workouts">Workouts</h2>
          {data.body.workouts.length ? <ul className="group-list">{data.body.workouts.map(row)}</ul> : <p className="card body-rest-day">No workouts yet.</p>}
          <a className={buttonVariants({ variant: 'primary', block: true })} href={href('body', 'workout', 'new')}><PlusIcon size={18} />New workout</a>
        </section>

        {missed.length > 0 && (
          <GroupedList header={missed.length === 1 ? 'One thing still open' : `${missed.length} still open`}>
            {missed.map((s) => {
              const day = freeDay(data, s, today);
              return (
                <GroupedRow key={s.split.id} title={s.split.title} subtitle={`${dayName(s.on!)}, ${detail(s.split)}`} action={
                  <>
                    {day && <Button aria-label={`Do ${s.split.title} ${day === today ? 'today' : `on ${dayName(day)}`}`} onClick={() => void send({ type: 'plan.mark', mark: changeMark(s, day) }, `${s.split.title} moved to ${day === today ? 'today' : dayName(day)}.`)}>{day === today ? 'Today' : dayName(day)}</Button>}
                    <Button variant="plain" aria-label={`Let go: ${s.split.title}`} onClick={() => void send({ type: 'plan.mark', mark: changeMark(s, null) }, `${s.split.title} let go this week.`)}>Let go</Button>
                  </>
                } />
              );
            })}
          </GroupedList>
        )}
        <Outcome status={status} error={error} />

        <div className="body-column body-tight">
          <GroupedList header="Runs">
            {!runs.length && <GroupedRow title="No runs yet." />}
            {runs.map((s) => <GroupedRow key={s.id} href={href('body', 'session', s.id)} leading={<RunIcon size={20} />} title={<span className="num">{s.title} · {s.run!.distanceKm} km</span>} subtitle={<span className="num">{s.date === today ? 'Today' : shortDate(s.date)}{s.run!.start ? ` ${s.run!.start}` : ''} · {formatTime(s.run!.durationSec)}</span>} />)}
          </GroupedList>
          <a className={buttonVariants({ block: true })} href={href('body', 'run')}><PlusIcon size={18} />Add a run</a>
        </div>
      </div>

      <div className="body-column">
        <GroupedList header="Earlier">
          {!others.length && <GroupedRow title="Nothing logged yet." />}
          {others.slice(0, all ? undefined : EARLIER).map((s) => { const Icon = ICONS[s.type]; return <GroupedRow key={s.id} href={href('body', 'session', s.id)} leading={<Icon size={20} />} title={s.title} subtitle={<span className="num">{s.date === today ? 'Today' : shortDate(s.date)} · {outcome(s)}</span>} />; })}
        </GroupedList>
        {!all && newest.length > runs.length + EARLIER && <Button onClick={() => setAll(true)}>Show all {newest.length} workouts</Button>}

        {also.length > 0 && (
          <GroupedList header="Also every week">
            {also.map((s) => {
              const own = plan.find((p) => p.split.id === s.id);
              const Icon = ICONS[s.type];
              return (
                <GroupedRow key={s.id} href={href('body', 'train', s.id)} leading={<Icon size={22} />} title={s.title} subtitle={<span className="num">{s.weekday === weekday(today) ? 'Today' : DAY_NAMES[s.weekday]} {s.time}, {detail(s)}</span>}
                  trailing={mark(own) ?? undefined}
                  action={own && own.state !== 'done' ? <Button variant="plain" aria-label={`Change ${s.title}`} onClick={() => change(own)}>Change</Button> : undefined} />
              );
            })}
          </GroupedList>
        )}
      </div>
      {changing && <ChangeSheet key={slotKey(changing.session)} data={data} today={today} session={changing.session} open={changing.open} onClose={() => setChanging({ ...changing, open: false })} />}
    </div>
  );
}
