// The Today tab: food and session totals, the day in time order, what the plan changed and why, and recovery.
import { useState } from 'react';
import { Button, buttonVariants, GroupedList, GroupedRow, SegmentedControl } from '../../components';
import { BarbellIcon, BrainIcon, CheckCircleIcon, MealIcon, PlusIcon, RepeatIcon, RunIcon, UsersIcon, type IconType } from '../../components/icons';
import { fuelTarget, fuelTotals } from '../../core/rules';
import { href } from '../../core/router';
import type { AppData, DayKey, RecoveryArea, SessionType } from '../../core/types';
import { ChangeSheet, slotKey } from './ChangeSheet';
import { detail, outcome, timeline, type TimelineItem } from './logic';
import { asksRestart, changeMark, dayName, ease, lastBreak, liftPlan, recovery, runPlan, suggestions, undoMark, weekPlan, type WeekSession } from './plan';
import { Outcome, useSend } from './send';
import { SetupForm } from './SetupForm';

export const ICONS: Record<SessionType, IconType> = { lift: BarbellIcon, run: RunIcon, bjj: UsersIcon };
export const AREA_LABELS: Record<RecoveryArea, string> = { legs: 'Legs', chest: 'Chest', back: 'Back', shoulders: 'Shoulders', arms: 'Arms', core: 'Core' };
const SHOWN = 3;

export function Today({ data, today }: { data: AppData; today: DayKey }) {
  const { send, status, error } = useSend();
  const [changing, setChanging] = useState<{ session: WeekSession; open: boolean } | null>(null);
  const [correcting, setCorrecting] = useState(false);
  if (!data.body.split.length) return <SetupForm today={today} />;

  const plan = weekPlan(data, today);
  const items = timeline(data, today);
  const food = fuelTotals(data, today);
  const left = fuelTarget(data, today) - food.kcal;
  const protein = data.settings.proteinTargetG - food.proteinG;
  const muscles = recovery(data, today, new Date());
  const waiting = suggestions(data, today);
  const easier = ease(data, today);
  const names = new Map(data.body.exercises.map((e) => [e.id, e.name]));

  const planned = items.flatMap((i) => (i.kind === 'planned' ? [i.plan.split] : []));
  const loads = planned.flatMap((split) => split.exercises.map((e) => liftPlan(data, split, e, today))).filter((l) => l.change?.key);
  const runs = planned.flatMap((split) => { const run = runPlan(data, split, today); return run?.reason ? [{ split, run }] : []; });

  const card = (item: TimelineItem) => {
    if (item.kind === 'done') {
      return <a className="body-event-link" href={href('body', 'session', item.session.id)}><CheckCircleIcon size={22} /><span><b>{item.session.title}</b><small className="num">Done · {outcome(item.session)}</small></span></a>;
    }
    if (item.kind === 'meals') {
      return <a className="body-event-link" href={href('body', 'fuel')}><MealIcon size={22} /><span><b>{item.names.length === 1 ? 'Meal logged' : `${item.names.length} meals logged`}</b><small className="num">{item.names.join(', ')} · {item.kcal.toLocaleString('en-US')} kcal</small></span></a>;
    }
    const { split, date, on } = item.plan;
    const Icon = ICONS[split.type];
    const run = runPlan(data, split, today);
    return (
      <>
        <p className="body-event-text"><Icon size={22} /><span><b>{split.title}</b><small className="num">{on !== date ? `Moved from ${dayName(date)} · ` : ''}{run ? `${run.distanceKm} km ${run.kind}` : detail(split)}</small></span></p>
        <div className="body-buttons">
          <a className={buttonVariants({ variant: item.next ? 'primary' : 'secondary' })} href={href('body', 'train', split.id)} aria-label={`Start ${split.title}`}>Start</a>
          <Button onClick={() => setChanging({ session: item.plan, open: true })} aria-label={`Change ${split.title}`}>Change</Button>
        </div>
      </>
    );
  };

  return (
    <div className="body-grid">
      <div className="body-column">
        <dl className="body-totals">
          <div className="card"><dd>{Math.abs(left).toLocaleString('en-US')}</dd><dt>{left < 0 ? 'kcal over' : 'kcal left'}</dt></div>
          <div className="card"><dd>{Math.max(0, protein)} g</dd><dt>protein left</dt></div>
          <div className="card"><dd>{plan.filter((s) => s.state === 'done').length} of {plan.length}</dd><dt>sessions</dt></div>
        </dl>

        <section aria-labelledby="body-day">
          <h2 className="visually-hidden" id="body-day">The day in time order</h2>
          {items.length ? (
            <ol className="body-day">
              {items.map((item) => (
                <li key={item.id} data-state={item.kind === 'planned' ? (item.next ? 'next' : 'planned') : 'done'}>
                  <time className="num">{item.time}</time>
                  <div className="card body-event">{card(item)}</div>
                </li>
              ))}
            </ol>
          ) : <p className="card body-rest-day">A rest day. Nothing is planned and nothing is logged yet.</p>}
          <div className="body-buttons body-add">
            <a className={buttonVariants()} href={href('body', 'fuel')}><PlusIcon size={18} />Log food</a>
            <a className={buttonVariants()} href={href('body', 'run')}><PlusIcon size={18} />Add a run</a>
          </div>
        </section>
        <Outcome status={status} error={error} />
      </div>

      <div className="body-column">
        {asksRestart(data, today) && (
          <section className="hero" aria-labelledby="body-restart">
            <h2 className="hero-title" id="body-restart">How do you want to pick this up?</h2>
            <p className="hero-note">{lastBreak(data, today)?.over === false ? `It has been ${lastBreak(data, today)!.days} days since the last session.` : `${plan.filter((s) => s.state === 'open').length} sessions are still open this week.`}</p>
            <div className="hero-actions">
              {([['ease', 'Ease back in'], ['repeat', 'Same as last time'], ['ahead', 'Carry on as planned']] as const).map(([mode, label]) => (
                <Button key={mode} onClick={() => void (async () => {
                  if (!(await send({ type: 'plan.mark', mark: { id: 'restart', kind: 'restart', date: today, mode } }))) return;
                  // Whatever was still open is let go, whichever way was picked.
                  for (const s of plan.filter((p) => p.state === 'open')) await send({ type: 'plan.mark', mark: changeMark(s, null) }, 'Picked up from today.');
                })()}>{label}</Button>
              ))}
            </div>
          </section>
        )}

        {(loads.length > 0 || runs.length > 0 || easier) && (
          <GroupedList header="Changed for you" footer={loads.length > SHOWN ? `${loads.length - SHOWN} more on Train.` : undefined}>
            {easier && <GroupedRow leading={<RepeatIcon size={20} />} title={easier.reason} subtitle="For your first week back" />}
            {runs.map(({ split, run }) => <GroupedRow key={split.id} leading={<RunIcon size={20} />} title={`${split.title}: ${run.distanceKm} km ${run.kind}`} subtitle={run.reason} />)}
            {loads.slice(0, SHOWN).map((l) => {
              const name = names.get(l.exerciseId) ?? l.exerciseId;
              return <GroupedRow key={l.change!.key} leading={<BarbellIcon size={20} />} title={`${name} goes ${l.loadKg > l.change!.from ? 'up' : 'down'} to ${l.loadKg} kg`} subtitle={l.change!.reason} action={<Button variant="plain" aria-label={`Undo ${name}`} onClick={() => void send({ type: 'plan.mark', mark: undoMark(l.change!.key, today) }, `${name} stays at ${l.change!.from} kg.`)}>Undo</Button>} />;
            })}
          </GroupedList>
        )}

        {waiting.length > 0 && (
          <GroupedList header="Waiting for your tap">
            {waiting.slice(0, SHOWN).map((s) => (
              <GroupedRow key={s.key} title={s.title} subtitle={s.reason} action={
                <>
                  <Button aria-label={`Yes: ${s.title}`} onClick={() => void send(s.yes, 'The plan is changed.')}>Yes</Button>
                  <Button variant="plain" aria-label={`Not now: ${s.title}`} onClick={() => void send({ type: 'plan.mark', mark: undoMark(s.key, today) }, 'Left as it is.')}>Not now</Button>
                </>
              } />
            ))}
          </GroupedList>
        )}

        <section className="body-panel" aria-labelledby="body-recovery">
          <div className="body-line">
            <h2 className="body-heading" id="body-recovery">Recovery</h2>
            <Button variant="plain" aria-expanded={correcting} onClick={() => setCorrecting(!correcting)}>{correcting ? 'Done' : 'Correct'}</Button>
          </div>
          <ul className="body-recovery">
            {muscles.map((m) => (
              <li key={m.area} data-ready={m.ready}>
                <p className="body-line"><b>{AREA_LABELS[m.area]}</b><span>{m.ready ? 'Ready' : 'Still recovering'}{m.own ? ', you said' : ''}</span></p>
                <span className="body-bar" aria-hidden><span style={{ transform: `scaleX(${Math.max(0.03, m.share)})` }} /></span>
                {correcting && (
                  <SegmentedControl label={AREA_LABELS[m.area]} value={m.own ? (m.ready ? 'ready' : 'sore') : 'guess'} options={[{ value: 'guess', label: 'Estimate' }, { value: 'ready', label: 'Ready' }, { value: 'sore', label: 'Sore' }]}
                    onChange={(v) => void send(v === 'guess' ? { type: 'plan.unmark', markId: `recovery:${m.area}` } : { type: 'plan.mark', mark: { id: `recovery:${m.area}`, kind: 'recovery', date: today, area: m.area, ready: v === 'ready' } })} />
                )}
              </li>
            ))}
          </ul>
          <p className="body-note">An estimate. Your word wins.</p>
        </section>

        <GroupedList><GroupedRow href={href('body', 'learned')} leading={<BrainIcon size={20} />} title="What I’ve learned" subtitle="Turn any of it off" /></GroupedList>
      </div>
      {changing && <ChangeSheet key={slotKey(changing.session)} data={data} today={today} session={changing.session} open={changing.open} onClose={() => setChanging({ ...changing, open: false })} />}
    </div>
  );
}
