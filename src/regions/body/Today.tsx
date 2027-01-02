// The Today tab: the week, the next session with Start on it, how much of the week is done, the two ways to start, then
// food left and last night's sleep. On a PC the next session stands tall beside the rest.
import { useState } from 'react';
import { Button, buttonVariants, GroupedList, GroupedRow } from '../../components';
import { CheckCircleIcon, CheckIcon } from '../../components/icons';
import { fromDayKey, weekStart } from '../../core/dates';
import { useDraft } from '../../core/drafts';
import { fuelTarget, fuelTotals, hasTargets, latestSleep } from '../../core/rules';
import { href } from '../../core/router';
import type { AppData, DayKey } from '../../core/types';
import { planFace, WorkoutCard, workoutFace } from './Card';
import { ChangeSheet, slotKey } from './ChangeSheet';
import { Bars, letter, Top } from './charts';
import { MUSCLE_LABELS, outcome, plannedLine, timeline, weekStrip, worked } from './logic';
import { dayName, weekPlan, type WeekSession } from './plan';
import { sleepWeek } from './progress';
import { Beginning, ICONS, nothingYet, Starts } from './Starts';
import { Ring } from '../rhythm/parts/Ring';
import { parseLift, SESSION_DRAFT } from './session';

export function Today({ data, today }: { data: AppData; today: DayKey }) {
  const [changing, setChanging] = useState<{ session: WeekSession; open: boolean } | null>(null);
  const [draft] = useDraft(SESSION_DRAFT);
  const items = timeline(data, today);

  if (nothingYet(data) && !items.length) return <Beginning />;

  const food = fuelTotals(data, today);
  const target = fuelTarget(data, today);
  const left = target - food.kcal;
  /** No target is made up for anyone who set none. */
  const aimed = hasTargets(data.settings);
  const nights = sleepWeek(data, today);
  const slept = nights.at(-1)!.value;
  const protein = Math.max(0, data.settings.proteinTargetG - food.proteinG);

  // The week's own plan is the goal. Without one, only what was done is counted.
  const week = weekPlan(data, today).filter((s) => s.state !== 'skipped');
  const finished = week.length ? week.filter((s) => s.state === 'done').length : data.body.sessions.filter((s) => s.date >= weekStart(today) && s.date <= today).length;
  const done = items.filter((i) => i.kind === 'done').length;
  const planned = items.flatMap((i) => (i.kind === 'planned' ? [i.plan] : []));
  const next = planned[0];
  const moved = ({ date, on }: WeekSession) => (on !== date ? `Moved from ${dayName(date)}` : '');
  const line = (plan: WeekSession) => [moved(plan), plannedLine(data, plan.split)].filter(Boolean).join(', ');
  const others = items.flatMap((item) => {
    if (item.kind === 'done') {
      return [<GroupedRow key={item.id} href={href('body', 'session', item.session.id)} leading={<CheckCircleIcon size={22} />} title={item.session.title} subtitle={<span className="num">Done, {outcome(item.session)}</span>} />];
    }
    if (item.kind !== 'planned' || item.plan === next) return [];
    const Icon = ICONS[item.plan.split.type];
    return [<GroupedRow key={item.id} href={href('body', 'train', item.plan.split.id)} leading={<Icon size={22} />} title={item.plan.split.title} subtitle={<span className="num">{line(item.plan)}</span>} />];
  });

  const card = () => {
    const { split } = next!;
    const workout = data.body.workouts.find((w) => w.id === split.workoutId);
    const face = workout ? workoutFace(data, workout) : planFace(split);
    // "Chest, shoulders, triceps", or what a run is.
    const about = workout ? worked(data, workout.items).primary.slice(0, 3).map((m, i) => (i ? MUSCLE_LABELS[m].toLowerCase() : MUSCLE_LABELS[m])).join(', ') : split.exercises.length ? '' : face.note;
    const note = [moved(next!), about, workout ? '' : split.time].filter(Boolean).join(', ');
    const start = href('body', 'train', split.id);
    return (
      // While a session is open, Continue is the one main action.
      <WorkoutCard face={{ ...face, note }} title={split.title} href={workout ? href('body', 'workout', workout.id, 'details') : start} start={start} quiet={parseLift(draft) !== null}>
        <Button variant="plain" className="wcard-change" onClick={() => setChanging({ session: next!, open: true })} aria-label={`Change ${split.title}`}>Change</Button>
      </WorkoutCard>
    );
  };

  return (
    <div className="body-column body-day">
      <ol className="body-week" aria-label="This week">
        {weekStrip(data, today).map(({ day, marks }) => {
          const date = fromDayKey(day).getDate();
          const said = marks.length ? marks.map((m) => `${m.title}, ${m.done ? 'done' : 'to do'}`).join(', ') : 'rest';
          return (
            <li key={day} aria-current={day === today ? 'date' : undefined}>
              <span className="visually-hidden">{`${dayName(day)} ${date}, ${day === today ? 'today, ' : ''}${said}`}</span>
              <span aria-hidden>{dayName(day).slice(0, 3)}</span>
              <b className="num" aria-hidden>{date}</b>
              {/* A tick for done and a ring for still to do, so that colour is not what tells them apart. */}
              <span className="body-marks" aria-hidden>{marks.length ? marks.map((m, i) => <i key={i} data-done={m.done || undefined}>{m.done && <CheckIcon size={12} />}</i>) : 'rest'}</span>
            </li>
          );
        })}
      </ol>

      <section className="body-today" aria-labelledby="body-today">
        <div className="head">
          <h2 id="body-today">Today</h2>
          {done + planned.length > 0 && <span className="aside num">{done} of {done + planned.length} done</span>}
        </div>
        {next && card()}
        {others.length > 0 && <GroupedList>{others}</GroupedList>}
        {!done && !next && (
          <>
            <p className="card body-rest-day">{data.body.split.length ? 'A rest day.' : 'Nothing planned. Start anything you like, or pick a ready-made workout.'}</p>
            {!data.body.workouts.length && <a className={buttonVariants({ block: true })} href={href('body', 'plans')}>Ready-made workouts</a>}
          </>
        )}
      </section>

      {(week.length > 0 || finished > 0) && <section className="body-goal" aria-labelledby="body-goal">
        <div className="head"><h2 id="body-goal">Your progress</h2><a href={href('body', '3d')}>See all</a></div>
        <div className="card">
          <p><span>This week</span><span className="num"><b>{week.length ? `${finished} / ${week.length}` : finished}</b> {finished === 1 && !week.length ? 'workout' : 'workouts'}</span></p>
          {week.length > 0 && <Ring size={84} width={9} share={finished / week.length} className="is-goal"><b className="num">{Math.round((finished / week.length) * 100)}%</b></Ring>}
        </div>
      </section>}

      <Starts />

      <div className="body-two">
        <a className="card body-food" href={href('body', 'fuel')}>
          <Top title="Food" />
          <Ring size={132} width={11} share={aimed ? food.kcal / target : 0} className="is-mark">
            <span className="body-ring"><b className="num">{(aimed ? Math.abs(left) : food.kcal).toLocaleString('en-US')}</b><span>kcal {!aimed ? 'eaten' : left < 0 ? 'over' : 'left'}</span></span>
          </Ring>
          <span className="body-note num">{aimed ? `${protein} g protein left` : food.kcal ? `${food.proteinG} g protein` : 'Log food'}</span>
        </a>
        {latestSleep(data) && (
          <a className="card body-sleep" href={href('pulse')}>
            <Top title="Sleep" />
            <p className="body-big num">{slept ?? '–'}<small>{slept === null ? 'not logged' : 'h last night'}</small></p>
            <Bars label="Sleep, last seven nights" max={9} bars={nights.map(({ day, value }) => ({ key: day, label: letter(day), value, said: `${dayName(day)}, ${value === null ? 'not logged' : `${value} hours`}` }))} />
          </a>
        )}
      </div>

      {changing && <ChangeSheet key={slotKey(changing.session)} data={data} today={today} session={changing.session} open={changing.open} onClose={() => setChanging({ ...changing, open: false })} />}
    </div>
  );
}
