import { useState } from 'react';
import { buttonVariants } from '../../components';
import { PlusIcon } from '../../components/icons';
import { useAppData } from '../../core/data-context';
import { fuelTarget, fuelTotals, hasTargets } from '../../core/rules';
import { href } from '../../core/router';
import type { AppData, DayKey, MealUsual } from '../../core/types';
import { Panel } from './Panel';

/** `of` is left out while no target is set, and then there is no bar. */
function Amount({ value, of, unit }: { value: number; of?: number; unit: string }) {
  return (
    <div>
      <p><span className="pulse-figure num">{value.toLocaleString('en-US')}</span> <span className="pulse-quiet num">{of === undefined ? unit : `of ${of.toLocaleString('en-US')} ${unit}`}</span></p>
      {of !== undefined && <span className="pulse-bar" aria-hidden><b style={{ width: `${of ? Math.min(value / of, 1) * 100 : 0}%` }} /></span>}
    </div>
  );
}

export function Fuel({ data, today, narrow }: { data: AppData; today: DayKey; narrow: boolean }) {
  const { dispatch } = useAppData();
  const [message, setMessage] = useState('');
  const totals = fuelTotals(data, today);
  const targets = hasTargets(data.settings);
  // What is already eaten today is not offered again here; Body keeps the whole list.
  const usuals = data.body.usuals.filter((u) => !data.body.meals.some((m) => m.date === today && m.usualId === u.id)).slice(0, 3);
  const log = async (usual: MealUsual) => {
    const result = await dispatch({ type: 'meal.log', name: usual.name, kcal: usual.kcal, proteinG: usual.proteinG, usualId: usual.id, date: today });
    setMessage(result.ok ? `${usual.name} logged.` : result.error.message);
  };

  return (
    <Panel header="Fuel today" className="pulse-fuel">
      <div className="card pulse-fuel-card" data-area="body">
        <div className="pulse-pair">
          <Amount value={totals.kcal} of={targets ? fuelTarget(data, today) : undefined} unit="kcal" />
          <Amount value={totals.proteinG} of={targets ? data.settings.proteinTargetG : undefined} unit="g protein" />
        </div>
        {!narrow && usuals.length > 0 && (
          <div role="group" aria-labelledby="pulse-usuals" className="pulse-chips">
            <p id="pulse-usuals" className="pulse-chips-label">Log a usual in one tap</p>
            {usuals.map((usual) => (
              <button key={usual.id} type="button" className={buttonVariants({ className: 'pulse-chip' })} onClick={() => void log(usual)} aria-label={`Log ${usual.name}, ${usual.kcal} kcal`}>
                <PlusIcon size={18} />{usual.name} <span className="num">{usual.kcal}</span>
              </button>
            ))}
          </div>
        )}
        <p className="visually-hidden" role="status">{message}</p>
        <a className="pulse-link" href={href('body', 'fuel')}>Log food in Body</a>
      </div>
    </Panel>
  );
}
