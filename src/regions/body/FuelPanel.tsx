// The Fuel tab: today's carb-cycled target, protein, one-tap usuals and today's meals.
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { GroupedList, GroupedRow, Meter, SegmentedControl } from '../../components';
import type { Command } from '../../core/commands';
import { useAppData } from '../../core/data-context';
import { FUEL_TARGETS, fuelTarget, fuelTotals } from '../../core/rules';
import type { AppData, DayIntensity, DayKey } from '../../core/types';

const DAYS: DayIntensity[] = ['rest', 'moderate', 'heavy'];
const NAMES: Record<DayIntensity, string> = { rest: 'Rest', moderate: 'Moderate', heavy: 'Heavy' };

export function FuelPanel({ data, today }: { data: AppData; today: DayKey }) {
  const { dispatch } = useAppData();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const target = fuelTarget(data, today);
  const intensity = data.body.fuelDays.find((f) => f.date === today)?.intensity ?? 'rest';
  const total = fuelTotals(data, today);
  const meals = data.body.meals.filter((m) => m.date === today);

  const send = async (command: Command, done: string) => {
    setStatus('');
    setError('');
    const result = await dispatch(command);
    if (result.ok) setStatus(done);
    else setError(result.error.message);
  };

  return (
    <div className="body-grid">
      <div className="body-column">
        <section className="body-panel" aria-labelledby="body-target">
          <h2 className="body-heading" id="body-target">Today</h2>
          <SegmentedControl label="Kind of day" options={DAYS.map((d) => ({ value: d, label: NAMES[d] }))} value={intensity} onChange={(d) => void send({ type: 'fuel.setIntensity', intensity: d, date: today }, `${NAMES[d]} day, ${FUEL_TARGETS[d]} kcal.`)} />
          <Meter label="Calories" value={total.kcal} max={target} unit="kcal" />
          <Meter label="Protein" value={total.proteinG} max={data.settings.proteinTargetG} unit="g" />
          <p className="body-note">Rest <span className="num">1500</span>, moderate <span className="num">1750</span>, heavy <span className="num">2000</span> kcal. A logged workout can raise the day.</p>
          <p className="body-note" role="status">{status}</p>
          <p className="body-error" role="alert">{error}</p>
        </section>
        <GroupedList header="Usuals" footer="One tap logs it for today.">
          {data.body.usuals.map((usual) => (
            <GroupedRow
              key={usual.id}
              leading={<Plus aria-hidden size={20} strokeWidth={1.5} />}
              title={usual.name}
              subtitle={<span className="num">{usual.kcal} kcal, {usual.proteinG} g protein</span>}
              onClick={() => void send({ type: 'meal.log', name: usual.name, kcal: usual.kcal, proteinG: usual.proteinG, usualId: usual.id, date: today }, `${usual.name} logged.`)}
            />
          ))}
        </GroupedList>
      </div>
      <div className="body-column">
        <GroupedList header="Meals today">
          {meals.length === 0 && <GroupedRow title="Nothing logged yet." />}
          {meals.map((meal) => (
            <GroupedRow
              key={meal.id}
              title={meal.name}
              subtitle={<span className="num">{meal.kcal} kcal, {meal.proteinG} g protein</span>}
              trailing={
                <button type="button" className="body-icon" aria-label={`Remove ${meal.name}`} onClick={() => void send({ type: 'meal.remove', mealId: meal.id }, `${meal.name} removed.`)}>
                  <Trash2 aria-hidden size={20} strokeWidth={1.5} />
                </button>
              }
            />
          ))}
        </GroupedList>
      </div>
    </div>
  );
}
