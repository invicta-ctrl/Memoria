// The Train tab: the week, the next lift with last time's numbers, runs, earlier workouts and the plan itself.
import { useState } from 'react';
import { Button, buttonVariants, GroupedList, GroupedRow, Pill } from '../../components';
import { CheckIcon, PlusIcon, RunIcon } from '../../components/icons';
import { weekday } from '../../core/dates';
import { href } from '../../core/router';
import type { AppData, DayKey } from '../../core/types';
import { ChangeSheet, slotKey } from './ChangeSheet';
import { detail, formatTime, outcome, shortDate } from './logic';
import { changeMark, DAY_NAMES, dayName, freeDay, liftPlan, runPlan, weekDays, weekPlan, weekSummary, type SessionState, type WeekSession } from './plan';
import { Outcome, useSend } from './send';
import { ICONS } from './Today';

// Monday first, as the weekly snapshots are.
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const WORDS: Record<SessionState | 'rest', string> = { done: 'done', moved: 'moved', skipped: 'let go', open: 'open', today: 'today', planned: 'planned', rest: 'rest' };
const EARLIER = 6;

export function Train({ data, today }: { data: AppData; today: DayKey }) {
  const { send, status, error } = useSend();
  const [changing, setChanging] = useState<{ session: WeekSession; open: boolean } | null>(null);
  const [all, setAll] = useState(false);
  const plan = weekPlan(data, today);
  const missed = plan.filter((s) => s.state === 'open');
  const next = [...plan].filter((s) => s.on !== null && s.on >= today && s.state !== 'done').sort((a, b) => a.on!.localeCompare(b.on!) || a.split.time.localeCompare(b.split.time))[0];
  const names = new Map(data.body.exercises.map((e) => [e.id, e.name]));
  const newest = [...data.body.sessions].sort((a, b) => b.date.localeCompare(a.date) || b.completedAt.localeCompare(a.completedAt));
  const runs = newest.filter((s) => s.run).slice(0, all ? undefined : 3);
  const others = newest.filter((s) => !s.run);
  const change = (session: WeekSession) => setChanging({ session, open: true });
  const run = next && runPlan(data, next.split, today);

  return (
    <div className="body-grid">
      <div className="body-column">
        <section className="body-panel" aria-labelledby="body-week">
          <h2 className="visually-hidden" id="body-week">This week</h2>
          <ol className="body-days">
            {weekDays(data, today).map(({ day, state }) => (
              <li key={day} data-state={state}>
                <span aria-hidden>{dayName(day).slice(0, 3)}</span>
                <i aria-hidden>{state === 'done' ? <CheckIcon size={18} /> : state === 'moved' ? '→' : state === 'skipped' || state === 'rest' ? '–' : Number(day.slice(8))}</i>
                <small><span className="visually-hidden">{dayName(day)}: </span>{WORDS[state]}</small>
              </li>
            ))}
          </ol>
          <p className="body-note num">{weekSummary(plan)}</p>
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

        {next ? (
          <section className="hero" aria-labelledby="body-next">
            <h2 className="hero-label" id="body-next">{next.split.title} · {next.on === today ? 'today' : dayName(next.on!)} {next.split.time}</h2>
            {next.split.type === 'lift' ? (
              <ul className="body-lifts">
                {next.split.exercises.map((e) => {
                  const lift = liftPlan(data, next.split, e, today);
                  const loads = new Set(lift.last.map((s) => s.loadKg));
                  return (
                    <li key={e.exerciseId}>
                      <span><b>{names.get(e.exerciseId) ?? e.exerciseId}</b><small className="num">{lift.sets} × {lift.low === lift.top ? lift.top : `${lift.low} to ${lift.top}`}{lift.last.length ? ` · last ${loads.size === 1 && lift.last[0]!.loadKg ? `${lift.last[0]!.loadKg} kg × ` : ''}${lift.last.map((s) => (loads.size === 1 ? s.reps : `${s.loadKg} kg × ${s.reps}`)).join(', ')}` : ''}</small></span>
                      <b className="num">{lift.loadKg ? `${lift.loadKg} kg` : lift.last.length ? 'body' : 'pick'}</b>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="hero-title">{run ? `${run.distanceKm} km, ${run.kind}` : detail(next.split)}</p>}
            {run?.reason && <p className="hero-note">{run.reason}.</p>}
            <div className="hero-actions">
              <a className={buttonVariants({ variant: 'primary' })} href={href('body', 'train', next.split.id)}>Start session</a>
              <Button onClick={() => change(next)} aria-label={`Change ${next.split.title}`}>Change</Button>
            </div>
          </section>
        ) : (
          <section className="hero" aria-labelledby="body-next">
            <h2 className="hero-title" id="body-next">{data.body.split.length ? 'Nothing left this week' : 'Your first week starts on Today'}</h2>
            <p className="hero-note">{data.body.split.length ? 'Every session is done, moved on or let go.' : 'Three quick questions, or just add a run.'}</p>
            {!data.body.split.length && <div className="hero-actions"><a className={buttonVariants({ variant: 'primary' })} href={href('body')}>Set up my week</a></div>}
          </section>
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

        {data.body.split.length > 0 && (
          <section className="body-column body-tight" aria-labelledby="body-plan">
            <h2 className="body-heading" id="body-plan">The weekly plan</h2>
            {ORDER.map((day) => {
              const sessions = data.body.split.filter((s) => s.weekday === day).sort((a, b) => a.time.localeCompare(b.time));
              if (!sessions.length) return null;
              return (
                <GroupedList key={day} header={day === weekday(today) ? `${DAY_NAMES[day]}, today` : DAY_NAMES[day]}>
                  {sessions.map((s) => {
                    const own = plan.find((p) => p.split.id === s.id);
                    const Icon = ICONS[s.type];
                    return (
                      <GroupedRow key={s.id} href={href('body', 'train', s.id)} leading={<Icon size={22} />} title={s.title} subtitle={<span className="num">{s.time}, {detail(s)}</span>}
                        trailing={own?.state === 'done' ? <Pill tone="success">Done</Pill> : own?.state === 'moved' ? <Pill>{dayName(own.on!)}</Pill> : own?.state === 'skipped' ? <Pill>Let go</Pill> : undefined}
                        action={own && own.state !== 'done' ? <Button variant="plain" aria-label={`Change ${s.title}`} onClick={() => change(own)}>Change</Button> : undefined} />
                    );
                  })}
                </GroupedList>
              );
            })}
          </section>
        )}
      </div>
      {changing && <ChangeSheet key={slotKey(changing.session)} data={data} today={today} session={changing.session} open={changing.open} onClose={() => setChanging({ ...changing, open: false })} />}
    </div>
  );
}
