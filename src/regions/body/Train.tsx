// The Train tab: what the last seven days worked on the 3D body, or how the runs are going, then the saved workouts and
// the weekly runs as cards, what is still open, runs, earlier workouts and the rest of the week's plan.
import { useState, type ReactNode } from 'react';
import { Button, buttonVariants, GroupedList, GroupedRow, Pill } from '../../components';
import walk from '@phosphor-icons/core/assets/regular/person-simple-walk.svg?raw';
import { BarbellIcon, CircleIcon, PlusIcon, RunIcon, UserIcon } from '../../components/icons';
import { weekday } from '../../core/dates';
import { useDraft } from '../../core/drafts';
import { href } from '../../core/router';
import type { AppData, DayKey } from '../../core/types';
import { WEEK_ORDER } from './Builder';
import { planFace, WorkoutCard, workoutFace } from './Card';
import { ChangeSheet, slotKey } from './ChangeSheet';
import { ContinueSession } from './Lift';
import { detail, formatTime, groupOf, outcome, shortDate, startOf, worked, type Group } from './logic';
import { changeMark, DAY_NAMES, dayName, freeDay, weekPlan, type WeekSession } from './plan';
import { Choices, Outcome, useSend } from './send';
import { parseLift, SESSION_DRAFT } from './session';
import { ICONS } from './Today';
import { Running, Strength } from './Form';

const EARLIER = 6;
const GROUPS: (Group | 'Runs')[] = ['Upper body', 'Lower body', 'Full body', 'Core', 'Runs'];
// The legs have no icon among the shared ones; the file is our own dependency, bundled at build time.
const PILL_ICONS: Record<Group | 'Runs', ReactNode> = {
  'Upper body': <UserIcon size={18} />,
  'Lower body': <i aria-hidden dangerouslySetInnerHTML={{ __html: walk }} />,
  'Full body': <BarbellIcon size={18} />,
  Core: <CircleIcon size={18} />,
  Runs: <RunIcon size={18} />,
};

/** How this week's session of a workout or of the plan stands, when it is not simply still to come. */
const mark = (s?: WeekSession) => (s?.state === 'done' ? <Pill tone="success">Done</Pill> : s?.state === 'moved' ? <Pill>{dayName(s.on!)}</Pill> : s?.state === 'skipped' ? <Pill>Let go</Pill> : null);

export function Train({ data, today }: { data: AppData; today: DayKey }) {
  const { send, status, error } = useSend();
  const [changing, setChanging] = useState<{ session: WeekSession; open: boolean } | null>(null);
  const [all, setAll] = useState(false);
  const [filter, setFilter] = useState<Group | 'Runs' | 'All'>('All');
  const [draft] = useDraft(SESSION_DRAFT);
  const quiet = parseLift(draft) !== null;
  const plan = weekPlan(data, today);
  const missed = plan.filter((s) => s.state === 'open');
  const newest = [...data.body.sessions].sort((a, b) => b.date.localeCompare(a.date) || b.completedAt.localeCompare(a.completedAt));
  const runs = newest.filter((s) => s.run).slice(0, all ? undefined : 3);
  const others = newest.filter((s) => !s.run);
  const change = (session: WeekSession) => setChanging({ session, open: true });
  // The rows of the split that no saved workout speaks for: runs, which are cards, and BJJ.
  const also = data.body.split
    .filter((s) => !data.body.workouts.some((w) => w.id === s.workoutId))
    .sort((a, b) => WEEK_ORDER.indexOf(a.weekday) - WEEK_ORDER.indexOf(b.weekday) || a.time.localeCompare(b.time));
  const classes = also.filter((s) => !s.run);
  const changeButton = (session: WeekSession | undefined, title: string) =>
    session && session.state !== 'done' && <Button variant="plain" className="wcard-change" onClick={() => change(session)} aria-label={`Change ${title}`}>Change</Button>;

  const cards = [
    ...data.body.workouts.map((workout) => {
      const rows = data.body.split.filter((s) => s.workoutId === workout.id);
      const days = WEEK_ORDER.filter((day) => rows.some((s) => s.weekday === day)).map((day) => DAY_NAMES[day]!.slice(0, 3)).join(', ');
      const week = plan.filter((s) => s.split.workoutId === workout.id);
      const left = week.filter((s) => s.state !== 'done');
      // The next one still ahead, or else what was missed.
      const own = left.find((s) => (s.on ?? s.date) >= today) ?? left[0];
      return {
        key: workout.id,
        group: groupOf(worked(data, workout.items).sets),
        card: (
          <WorkoutCard face={{ ...workoutFace(data, workout), note: days }} title={workout.name} href={href('body', 'workout', workout.id, 'details')} start={href('body', 'train', startOf(data, workout, today))} quiet={quiet} mark={mark(own ?? week[0])}>
            {changeButton(own, workout.name)}
          </WorkoutCard>
        ),
      };
    }),
    ...also.filter((s) => s.run).map((s) => {
      const own = plan.find((p) => p.split.id === s.id);
      const face = planFace(s);
      return {
        key: s.id,
        group: 'Runs' as const,
        card: (
          <WorkoutCard face={{ ...face, note: `${face.note}, ${s.weekday === weekday(today) ? 'today' : DAY_NAMES[s.weekday]!.slice(0, 3)} ${s.time}` }} title={s.title} href={href('body', 'train', s.id)} start={href('body', 'train', s.id)} quiet={quiet} mark={mark(own)}>
            {changeButton(own, s.title)}
          </WorkoutCard>
        ),
      };
    }),
  ];
  const groups = GROUPS.filter((g) => cards.some((c) => c.group === g));
  const picked = filter !== 'All' && groups.includes(filter) ? filter : 'All';

  // Nothing written or logged: one line and the way to start, not three empty lists.
  if (!data.body.workouts.length && !data.body.split.length && !data.body.sessions.length) {
    return (
      <div className="body-column body-narrow">
        <ContinueSession />
        <p className="card body-rest-day">The workouts you write and the runs you log show here.</p>
        <a className={buttonVariants({ variant: 'primary', block: true })} href={href('body', 'workout', 'new')}><PlusIcon size={18} />New workout</a>
        <a className={buttonVariants({ variant: 'plain', block: true })} href={href('body', 'run')}>Add a run instead</a>
      </div>
    );
  }

  return (
    <div className="body-column">
      <ContinueSession />
      {groups.length > 1 && (
        <div className="body-filters">
          <Choices label="Show" options={[{ value: 'All', label: 'All workouts' }, ...groups.map((g) => ({ value: g, label: <><span className="body-pill-icon">{PILL_ICONS[g]}</span>{g}</> }))]} picked={[picked]} onPick={([next]) => setFilter(next as typeof filter)} />
        </div>
      )}
      {picked === 'Runs' ? <Running data={data} today={today} /> : <Strength data={data} today={today} />}
      <section className="body-column body-tight" aria-labelledby="body-workouts">
        <h2 className="visually-hidden" id="body-workouts">Workouts</h2>
        {cards.length > 0 && <ul className="wcards">{cards.filter((c) => picked === 'All' || c.group === picked).map((c) => <li key={c.key}>{c.card}</li>)}</ul>}
        {!data.body.workouts.length && <p className="card body-rest-day">No workouts yet.</p>}
        <a className={buttonVariants({ block: true, className: 'body-new' })} href={href('body', 'workout', 'new')}><PlusIcon size={18} />New workout</a>
      </section>

      <div className="body-grid">
        <div className="body-column">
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
              {runs.map((s) => <GroupedRow key={s.id} href={href('body', 'session', s.id)} leading={<RunIcon size={20} />} title={<span className="num">{s.title}, {s.run!.distanceKm} km</span>} subtitle={<span className="num">{s.date === today ? 'Today' : shortDate(s.date)}{s.run!.start ? ` ${s.run!.start}` : ''}, {formatTime(s.run!.durationSec)}</span>} />)}
            </GroupedList>
            <a className={buttonVariants({ block: true })} href={href('body', 'run')}><PlusIcon size={18} />Add a run</a>
          </div>
        </div>

        <div className="body-column">
          {classes.length > 0 && (
            <GroupedList header="Also every week">
              {classes.map((s) => {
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

          <GroupedList header="Earlier">
            {!others.length && <GroupedRow title="Nothing logged yet." />}
            {others.slice(0, all ? undefined : EARLIER).map((s) => { const Icon = ICONS[s.type]; return <GroupedRow key={s.id} href={href('body', 'session', s.id)} leading={<Icon size={20} />} title={s.title} subtitle={<span className="num">{s.date === today ? 'Today' : shortDate(s.date)}, {outcome(s)}</span>} />; })}
          </GroupedList>
          {!all && newest.length > runs.length + Math.min(others.length, EARLIER) && <Button onClick={() => setAll(true)}>Show all {newest.length} workouts</Button>}
        </div>
      </div>
      {changing && <ChangeSheet key={slotKey(changing.session)} data={data} today={today} session={changing.session} open={changing.open} onClose={() => setChanging({ ...changing, open: false })} />}
    </div>
  );
}
