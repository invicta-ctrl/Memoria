// The Today tab: the week, today's sessions with Start first, food left and last night's sleep, then the day in time order. On a PC the next session stands tall beside the rest.
import { useState } from 'react';
import { Button, buttonVariants, GroupedList, GroupedRow } from '../../components';
import { BarbellIcon, CheckCircleIcon, CheckIcon, PlusIcon, RunIcon, UsersIcon, type IconType } from '../../components/icons';
import { fromDayKey } from '../../core/dates';
import { useDraft } from '../../core/drafts';
import { fuelTarget, fuelTotals, hasTargets, latestSleep } from '../../core/rules';
import { href } from '../../core/router';
import type { AppData, DayKey, SessionType } from '../../core/types';
import { planFace, WorkoutCard, workoutFace } from './Card';
import { ChangeSheet, slotKey } from './ChangeSheet';
import { Bars, letter, Top } from './charts';
import { ContinueSession } from './Lift';
import { outcome, plannedLine, timeline, weekStrip, type TimelineItem } from './logic';
import { dayName, type WeekSession } from './plan';
import { sleepWeek } from './progress';
import { Ring } from '../rhythm/parts/Ring';
import { parseLift, SESSION_DRAFT } from './session';

export const ICONS: Record<SessionType, IconType> = { lift: BarbellIcon, run: RunIcon, bjj: UsersIcon };

/** One row of "Your day": a name and one fact. */
const dayRow = (item: TimelineItem) =>
  item.kind === 'done' ? { title: item.session.title, subtitle: 'Done' }
    : item.kind === 'meals' ? { title: item.names.join(', '), subtitle: `${item.kcal.toLocaleString('en-US')} kcal` }
      : { title: item.plan.split.title, subtitle: 'Planned' };

export function Today({ data, today }: { data: AppData; today: DayKey }) {
  const [changing, setChanging] = useState<{ session: WeekSession; open: boolean } | null>(null);
  const [draft] = useDraft(SESSION_DRAFT);
  const items = timeline(data, today);

  if (!data.body.split.length && !data.body.workouts.length && !items.length) {
    return (
      <div className="body-column body-narrow">
        <ContinueSession />
        <p className="card body-rest-day">Write your first workout and it shows here.</p>
        <a className={buttonVariants({ variant: 'primary', block: true })} href={href('body', 'workout', 'new')}><PlusIcon size={18} />New workout</a>
      </div>
    );
  }

  const food = fuelTotals(data, today);
  const target = fuelTarget(data, today);
  const left = target - food.kcal;
  /** No target is made up for anyone who set none. */
  const aimed = hasTargets(data.settings);
  const nights = sleepWeek(data, today);
  const slept = nights.at(-1)!.value;
  const protein = Math.max(0, data.settings.proteinTargetG - food.proteinG);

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
    const count = split.exercises.length ? `${split.exercises.length} ${split.exercises.length === 1 ? 'exercise' : 'exercises'}` : '';
    const note = [moved(next!), count || face.note, count ? '' : split.time].filter(Boolean).join(', ');
    const start = href('body', 'train', split.id);
    const lifts = split.exercises.flatMap(({ exerciseId }) => data.body.exercises.find((e) => e.id === exerciseId)?.name ?? []);
    return (
      // While a session is open, Continue above is the one main action.
      <WorkoutCard face={{ ...face, note }} title={split.title} href={workout ? href('body', 'workout', workout.id, 'details') : start} start={start} lifts={lifts} main quiet={parseLift(draft) !== null}>
        <Button variant="plain" className="wcard-change" onClick={() => setChanging({ session: next!, open: true })} aria-label={`Change ${split.title}`}>Change</Button>
      </WorkoutCard>
    );
  };

  return (
    <div className="body-column body-day">
      <ContinueSession />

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
            <p className="card body-rest-day">A rest day.</p>
            <a className={buttonVariants({ variant: 'plain' })} href={data.body.workouts.length ? href('body', 'train') : href('body', 'workout', 'new')}>{data.body.workouts.length ? 'Start a workout' : 'New workout'}</a>
          </>
        )}
      </section>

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

      <div className="body-column body-rest">
        {items.length > 0 && (
          <GroupedList header="Your day">
            {items.map((item) => <GroupedRow key={item.id} leading={<time className="num">{item.time}</time>} {...dayRow(item)} />)}
          </GroupedList>
        )}
        <div className="body-buttons body-add">
          <a className={buttonVariants()} href={href('body', 'fuel', 'log')}><PlusIcon size={18} />Log food</a>
          <a className={buttonVariants()} href={href('body', 'run')}><PlusIcon size={18} />Add a run</a>
        </div>
      </div>
      {changing && <ChangeSheet key={slotKey(changing.session)} data={data} today={today} session={changing.session} open={changing.open} onClose={() => setChanging({ ...changing, open: false })} />}
    </div>
  );
}
