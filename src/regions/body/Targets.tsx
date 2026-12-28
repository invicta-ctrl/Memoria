// The person's own food targets. A new app has none, and none is suggested.
import { useState, type FormEvent } from 'react';
import { Button, TextField } from '../../components';
import { useAppData } from '../../core/data-context';
import { hasTargets, kcalFor } from '../../core/rules';
import type { Settings } from '../../core/types';
import { typed } from './logic';

const FIELDS = [['rest', 'Rest day (kcal)'], ['moderate', 'Moderate day (kcal)'], ['heavy', 'Heavy day (kcal)'], ['protein', 'Protein (g a day)']] as const;

export function Targets({ settings, onDone }: { settings: Settings; onDone: () => void }) {
  const { dispatch } = useAppData();
  const [values, setValues] = useState(() => {
    const set = hasTargets(settings);
    const of = (day: 'rest' | 'moderate' | 'heavy') => (set ? String(kcalFor(settings, day)) : '');
    return { rest: of('rest'), moderate: of('moderate'), heavy: of('heavy'), protein: set ? String(settings.proteinTargetG) : '' };
  });
  const [error, setError] = useState('');

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const [rest, moderate, heavy, protein] = FIELDS.map(([key]) => typed(values[key])) as [number, number, number, number];
    const kcalOk = [rest, moderate, heavy].every((n) => Number.isInteger(n) && n >= 500 && n <= 10000);
    if (!kcalOk || !(protein >= 1 && protein <= 500)) return setError('Calories go from 500 to 10,000, and protein from 1 to 500 g.');
    const result = await dispatch({ type: 'settings.update', patch: { kcalTargets: { rest, moderate, heavy }, proteinTargetG: protein } });
    if (result.ok) onDone();
    else setError(result.error.message);
  };

  return (
    <form className="body-panel" aria-label="Food targets" onSubmit={(e) => void save(e)} noValidate>
      <div className="body-pair">
        {FIELDS.map(([key, label], i) => (
          <TextField key={key} label={label} inputMode="numeric" autoFocus={i === 0} value={values[key]} onChange={(e) => { setValues({ ...values, [key]: e.target.value }); setError(''); }} />
        ))}
      </div>
      <p className="body-error" role="alert">{error}</p>
      <div className="body-buttons">
        <Button type="submit" variant="primary">Save targets</Button>
        <Button variant="plain" onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}
