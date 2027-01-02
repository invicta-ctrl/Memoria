// The Train tab: start a lift or a run, the week's plan, the saved workouts, and everything that was done.
import { useState } from 'react';
import { Button, buttonVariants, GroupedList, GroupedRow } from '../../components';
import { PlayIcon, PlusIcon } from '../../components/icons';
import { href } from '../../core/router';
import type { AppData, DayKey, Workout } from '../../core/types';
import { WEEK_ORDER } from './Builder';
import { MuscleThumb } from './Card';
import { ChangeSheet, slotKey } from './ChangeSheet';
import { minutesLabel, outcome, shortDate, startOf } from './logic';
import { DAY_NAMES, dayName, weekPlan, type WeekSession } from './plan';
import { Beginning, ICONS, nothingYet, Starts } from './Starts';

const EARLIER = 6;

/** When a session of the week is for, and how it stands when it is not simply still to come. */
const when = (s: WeekSession, today: DayKey) => (s.state === 'skipped' ? 'Let go this week' : `${s.on === today ? 'Today' : dayName(s.on!).slice(0, 3)} ${s.split.time}${s.state === 'open' ? ', still open' : s.state === 'moved' ? ', moved' : ''}`);

export function Train({ data, today }: { data: AppData; today: DayKey }) {
  const [changing, setChanging] = useState<{ session: WeekSession; open: boolean } | null>(null);
  const [all, setAll] = useState(false);
  const left = weekPlan(data, today).filter((s) => s.state !== 'done');
  const newest = [...data.body.sessions].sort((a, b) => b.date.localeCompare(a.date) || b.completedAt.localeCompare(a.completedAt));
  const days = (workout: Workout) => WEEK_ORDER.filter((day) => data.body.split.some((s) => s.workoutId === workout.id && s.weekday === day)).map((day) => DAY_NAMES[day]!.slice(0, 3)).join(', ');
  const openOf = ({ split }: WeekSession) => (data.body.workouts.some((w) => w.id === split.workoutId) ? href('body', 'workout', split.workoutId!, 'details') : href('body', 'train', split.id));

  if (nothingYet(data)) return <Beginning />;

  return (
    <div className="body-column">
      <Starts />
      <div className="body-grid">
        <div className="body-column">
          <section className="body-column body-tight" aria-labelledby="body-workouts">
            <h2 className="body-heading" id="body-workouts">My workouts</h2>
            {data.body.workouts.length > 0 && (
              <ul className="body-routines">
                {data.body.workouts.map((workout) => (
                  <li key={workout.id} className="card">
                    <span className="ex-pic"><MuscleThumb exercise={data.body.exercises.find((e) => e.id === workout.items[0]?.exerciseId)} /></span>
                    <a href={href('body', 'workout', workout.id, 'details')}><b>{workout.name}</b><span className="num">{[days(workout), minutesLabel(workout)].filter(Boolean).join(', ')}</span></a>
                    <a className="body-play" href={href('body', 'train', startOf(data, workout, today))} aria-label={`Start ${workout.name}`}><PlayIcon size={18} filled /></a>
                  </li>
                ))}
              </ul>
            )}
            <div className="body-pair">
              <a className={buttonVariants()} href={href('body', 'workout', 'new')}><PlusIcon size={18} />New workout</a>
              <a className={buttonVariants()} href={href('body', 'plans')}>Ready-made</a>
            </div>
          </section>

          {left.length > 0 && (
            <GroupedList header="Left this week">
              {left.map((s) => {
                const Icon = ICONS[s.split.type];
                return (
                  <GroupedRow key={s.split.id} href={openOf(s)} leading={<Icon size={22} />} title={s.split.title} subtitle={<span className="num">{when(s, today)}</span>}
                    action={<Button variant="plain" aria-label={`Change ${s.split.title}`} onClick={() => setChanging({ session: s, open: true })}>Change</Button>} />
                );
              })}
            </GroupedList>
          )}
        </div>

        <div className="body-column">
          <GroupedList>
            <GroupedRow href={href('body', 'exercises')} title="All exercises" subtitle="How to do each one, and how yours are going" />
          </GroupedList>
          <div className="body-column body-tight">
            <GroupedList header="Done">
              {!newest.length && <GroupedRow title="Your lifts and runs show here." />}
              {newest.slice(0, all ? undefined : EARLIER).map((s) => { const Icon = ICONS[s.type]; return <GroupedRow key={s.id} href={href('body', 'session', s.id)} leading={<Icon size={22} />} title={s.title} subtitle={<span className="num">{s.date === today ? 'Today' : shortDate(s.date)}{s.run?.start ? ` ${s.run.start}` : ''}, {outcome(s)}</span>} />; })}
            </GroupedList>
            {!all && newest.length > EARLIER && <Button block onClick={() => setAll(true)}>Show all {newest.length}</Button>}
            <a className={buttonVariants({ variant: 'plain' })} href={href('body', 'run')}><PlusIcon size={18} />Type in a run</a>
          </div>
        </div>
      </div>
      {changing && <ChangeSheet key={slotKey(changing.session)} data={data} today={today} session={changing.session} open={changing.open} onClose={() => setChanging({ ...changing, open: false })} />}
    </div>
  );
}
