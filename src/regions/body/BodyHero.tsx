// Eat's hero: the calories still to eat.
import { fuelTarget, fuelTotals } from '../../core/rules';
import type { AppData, DayKey } from '../../core/types';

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
