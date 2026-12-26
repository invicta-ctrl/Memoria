// The Today tab: food and session totals, then the day in time order.
import { useState } from 'react';
import { Button, buttonVariants } from '../../components';
import { BarbellIcon, CheckCircleIcon, MealIcon, PlusIcon, RunIcon, UsersIcon, type IconType } from '../../components/icons';
import { fuelTarget, fuelTotals } from '../../core/rules';
import { href } from '../../core/router';
import type { AppData, DayKey, SessionType } from '../../core/types';
import { ChangeSheet, slotKey } from './ChangeSheet';
import { ContinueSession } from './Lift';
import { detail, outcome, timeline, type TimelineItem } from './logic';
import { dayName, weekPlan, type WeekSession } from './plan';

export const ICONS: Record<SessionType, IconType> = { lift: BarbellIcon, run: RunIcon, bjj: UsersIcon };

export function Today({ data, today }: { data: AppData; today: DayKey }) {
  const [changing, setChanging] = useState<{ session: WeekSession; open: boolean } | null>(null);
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

  const plan = weekPlan(data, today);
  const food = fuelTotals(data, today);
  const left = fuelTarget(data, today) - food.kcal;
  const protein = data.settings.proteinTargetG - food.proteinG;

  const card = (item: TimelineItem) => {
    if (item.kind === 'done') {
      return <a className="body-event-link" href={href('body', 'session', item.session.id)}><CheckCircleIcon size={22} /><span><b>{item.session.title}</b><small className="num">Done · {outcome(item.session)}</small></span></a>;
    }
    if (item.kind === 'meals') {
      return <a className="body-event-link" href={href('body', 'fuel')}><MealIcon size={22} /><span><b>{item.names.length === 1 ? 'Meal logged' : `${item.names.length} meals logged`}</b><small className="num">{item.names.join(', ')} · {item.kcal.toLocaleString('en-US')} kcal</small></span></a>;
    }
    const { split, date, on } = item.plan;
    const Icon = ICONS[split.type];
    return (
      <>
        <p className="body-event-text"><Icon size={22} /><span><b>{split.title}</b><small className="num">{on !== date ? `Moved from ${dayName(date)} · ` : ''}{detail(split)}</small></span></p>
        <div className="body-buttons">
          <a className={buttonVariants({ variant: item.next ? 'primary' : 'secondary' })} href={href('body', 'train', split.id)} aria-label={`Start ${split.title}`}>Start</a>
          <Button onClick={() => setChanging({ session: item.plan, open: true })} aria-label={`Change ${split.title}`}>Change</Button>
        </div>
      </>
    );
  };

  return (
    <div className="body-column body-narrow">
      <ContinueSession />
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
      {changing && <ChangeSheet key={slotKey(changing.session)} data={data} today={today} session={changing.session} open={changing.open} onClose={() => setChanging({ ...changing, open: false })} />}
    </div>
  );
}
