// Eat's hero: the calories still to eat, or what was eaten while no target is set. Nothing before the first meal.
import { fuelTarget, fuelTotals, hasTargets } from '../../core/rules';
import type { AppData, DayKey } from '../../core/types';

export function FuelHero({ data, today }: { data: AppData; today: DayKey }) {
  const targets = hasTargets(data.settings);
  const eaten = fuelTotals(data, today).kcal;
  if (!targets && !eaten) return null;
  const target = fuelTarget(data, today);
  const left = target - eaten;
  return (
    <section className="hero" aria-label={targets ? 'Fuel left today' : 'Fuel today'}>
      <p className="hero-label">Fuel today</p>
      <p className="hero-number">{(targets ? Math.abs(left) : eaten).toLocaleString('en-US')}<small>{!targets ? ' kcal eaten' : left < 0 ? ' kcal over' : ' kcal left'}</small></p>
      {targets && <p className="hero-note num">Target {target.toLocaleString('en-US')} kcal</p>}
    </section>
  );
}
