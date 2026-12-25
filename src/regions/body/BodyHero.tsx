// Body's hero: on Train the next session of the day by its time, on Fuel the calories still to eat.
import { buttonVariants } from '../../components';
import { fuelTarget, fuelTotals, splitFor } from '../../core/rules';
import { href } from '../../core/router';
import type { AppData, DayKey } from '../../core/types';

export function TrainHero({ data, today }: { data: AppData; today: DayKey }) {
  const planned = splitFor(data, today);
  const next = planned.find((s) => !data.body.sessions.some((w) => w.date === today && w.splitId === s.id));
  return (
    <section className="hero" aria-label="Today’s training">
      <p className="hero-label">Today’s training</p>
      <p className="hero-number">{next ? next.time : planned.length ? 'Done' : 'Rest'}</p>
      {next ? (
        <>
          <p className="hero-title">{next.title}</p>
          <div className="hero-actions">
            <a className={buttonVariants({ variant: 'primary' })} href={href('body', 'train', next.id)}>Start session</a>
          </div>
        </>
      ) : <p className="hero-note">{planned.length ? 'Every session set for today is logged.' : 'Nothing is planned today.'}</p>}
    </section>
  );
}

export function FuelHero({ data, today }: { data: AppData; today: DayKey }) {
  const target = fuelTarget(data, today);
  const left = target - fuelTotals(data, today).kcal;
  return (
    <section className="hero" aria-label="Fuel left today">
      <p className="hero-label">Fuel today</p>
      <p className="hero-number">{Math.abs(left).toLocaleString('en-US')}<small>{left < 0 ? ' kcal over' : ' kcal left'}</small></p>
      <p className="hero-note num">Target {target.toLocaleString('en-US')} kcal</p>
    </section>
  );
}
