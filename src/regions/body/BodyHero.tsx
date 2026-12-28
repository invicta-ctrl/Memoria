// Eat's hero while no target is set: what was eaten. With a target, Eat shows what is left as a ring.
import { fuelTotals, hasTargets } from '../../core/rules';
import type { AppData, DayKey } from '../../core/types';

export function FuelHero({ data, today }: { data: AppData; today: DayKey }) {
  const eaten = fuelTotals(data, today).kcal;
  if (hasTargets(data.settings) || !eaten) return null;
  return (
    <section className="hero" aria-label="Fuel today">
      <p className="hero-label">Fuel today</p>
      <p className="hero-number">{eaten.toLocaleString('en-US')}<small> kcal eaten</small></p>
    </section>
  );
}
