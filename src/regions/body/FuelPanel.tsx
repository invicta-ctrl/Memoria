// The Fuel tab: the day's target and protein once the person has set them, one-tap usuals and today's meals.
import { PlusIcon, TrashIcon } from '../../components/icons';
import { useState } from 'react';
import { Button, GroupedList, GroupedRow, Meter, SegmentedControl } from '../../components';
import type { Command } from '../../core/commands';
import { useAppData } from '../../core/data-context';
import { fuelTarget, fuelTotals, hasTargets, kcalFor } from '../../core/rules';
import type { AppData, DayIntensity, DayKey } from '../../core/types';
import { Targets } from './Targets';

const DAYS: DayIntensity[] = ['rest', 'moderate', 'heavy'];
const NAMES: Record<DayIntensity, string> = { rest: 'Rest', moderate: 'Moderate', heavy: 'Heavy' };

export function FuelPanel({ data, today }: { data: AppData; today: DayKey }) {
  const { dispatch } = useAppData();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [setting, setSetting] = useState(false);
  const targets = hasTargets(data.settings);
  const intensity = data.body.fuelDays.find((f) => f.date === today)?.intensity ?? 'rest';
  const total = fuelTotals(data, today);
  const meals = data.body.meals.filter((m) => m.date === today);
  const kcal = (day: DayIntensity) => <span className="num">{kcalFor(data.settings, day)}</span>;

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
        {setting ? <Targets settings={data.settings} onDone={() => setSetting(false)} /> : targets ? (
          <section className="body-panel" aria-labelledby="body-target">
            <h2 className="body-heading" id="body-target">Today</h2>
            <SegmentedControl label="Kind of day" options={DAYS.map((d) => ({ value: d, label: NAMES[d] }))} value={intensity} onChange={(d) => void send({ type: 'fuel.setIntensity', intensity: d, date: today }, `${NAMES[d]} day, ${kcalFor(data.settings, d)} kcal.`)} />
            <Meter label="Calories" value={total.kcal} max={fuelTarget(data, today)} unit="kcal" />
            <Meter label="Protein" value={total.proteinG} max={data.settings.proteinTargetG} unit="g" />
            <p className="body-note">Rest {kcal('rest')}, moderate {kcal('moderate')}, heavy {kcal('heavy')} kcal. A logged workout can raise the day.</p>
            <Button variant="plain" onClick={() => setSetting(true)}>Change targets</Button>
          </section>
        ) : (
          <div className="body-column body-tight">
            <p className="card body-rest-day">{data.body.meals.length ? 'Set your targets to see what is left.' : 'What you eat shows here. Tap a usual to log it.'}</p>
            <Button block onClick={() => setSetting(true)}>Set food targets</Button>
          </div>
        )}
        <p className="body-note" role="status">{status}</p>
        <p className="body-error" role="alert">{error}</p>
        <GroupedList header="Usuals" footer="One tap logs it for today.">
          {data.body.usuals.map((usual) => (
            <GroupedRow
              key={usual.id}
              leading={<PlusIcon size={20} />}
              title={usual.name}
              subtitle={<span className="num">{usual.kcal} kcal, {usual.proteinG} g protein</span>}
              onClick={() => void send({ type: 'meal.log', name: usual.name, kcal: usual.kcal, proteinG: usual.proteinG, usualId: usual.id, date: today }, `${usual.name} logged.`)}
            />
          ))}
        </GroupedList>
      </div>
      <div className="body-column">
        {(meals.length > 0 || targets) && (
          <GroupedList header="Meals today">
            {meals.length === 0 && <GroupedRow title="Nothing logged yet." />}
            {meals.map((meal) => (
              <GroupedRow
                key={meal.id}
                title={meal.name}
                subtitle={<span className="num">{meal.kcal} kcal, {meal.proteinG} g protein</span>}
                trailing={
                  <button type="button" className="body-icon" aria-label={`Remove ${meal.name}`} onClick={() => void send({ type: 'meal.remove', mealId: meal.id }, `${meal.name} removed.`)}>
                    <TrashIcon size={20} />
                  </button>
                }
              />
            ))}
          </GroupedList>
        )}
      </div>
    </div>
  );
}
