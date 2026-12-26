// Not on screen while the thesis is set aside (core/visible.ts). Focus's Projects drew it under the academic projects.
// The 48-cylinder RCA thesis matrix: 4 mixes by 3 curing ages, 4 specimens each.
import { useState, type FormEvent } from 'react';
import { Button, Meter, SelectField, TextField } from '../../components';
import { useAppData } from '../../core/data-context';
import type { MatrixCell } from '../../core/types';
import { FocusSheet, useSheet } from './FocusSheet';
import { cylinderSummary, parseStrength, STATUS_LABELS } from './logic';

const unique = <T,>(values: T[]) => [...new Set(values)].sort((a, b) => Number(a) - Number(b));

function Specimens({ cells, onDone }: { cells: MatrixCell[]; onDone: () => void }) {
  const { dispatch } = useAppData();
  const [drafts, setDrafts] = useState(() => cells.map((c) => ({ status: c.status, strength: c.strengthMpa === undefined ? '' : String(c.strengthMpa) })));
  const [errors, setErrors] = useState<string[]>([]);
  const [error, setError] = useState('');

  const change = (i: number, patch: Partial<(typeof drafts)[number]>) => {
    setDrafts((all) => all.map((d, n) => (n === i ? { ...d, ...patch } : d)));
    setErrors([]);
    setError('');
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    // Every row is checked before any is saved.
    const problems = drafts.map((d, i) => {
      if (d.status !== 'tested') return '';
      const value = parseStrength(d.strength);
      if (value === null) return 'Give the strength in MPa, from 0 to 200.';
      return value === undefined && cells[i]?.strengthMpa !== undefined ? 'A recorded strength can be changed, not cleared.' : '';
    });
    if (problems.some(Boolean)) return setErrors(problems);
    for (const [i, cell] of cells.entries()) {
      const draft = drafts[i];
      if (!draft) continue;
      const strength = draft.status === 'tested' ? (parseStrength(draft.strength) ?? undefined) : undefined;
      if (draft.status === cell.status && (strength === undefined || strength === cell.strengthMpa)) continue;
      const result = await dispatch({ type: 'matrix.update', cellId: cell.id, status: draft.status, ...(strength === undefined ? {} : { strengthMpa: strength }) });
      if (!result.ok) return setError(result.error.message);
    }
    onDone();
  };

  return (
    <form className="focus-form" onSubmit={(e) => void save(e)} noValidate>
      {cells.map((cell, i) => (
        <fieldset key={cell.id} className="focus-specimen">
          <legend>Specimen {cell.specimen}</legend>
          <SelectField label="Status" value={drafts[i]?.status} onChange={(e) => change(i, { status: e.target.value as MatrixCell['status'] })}>
            {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </SelectField>
          <TextField label="Strength, MPa" inputMode="decimal" disabled={drafts[i]?.status !== 'tested'} value={drafts[i]?.strength} onChange={(e) => change(i, { strength: e.target.value })} error={errors[i]} />
        </fieldset>
      ))}
      <p className="focus-error" role="alert">{error}</p>
      <Button type="submit" variant="primary" block>Save cylinders</Button>
    </form>
  );
}

export function Matrix({ cells }: { cells: MatrixCell[] }) {
  const { sheet, show, close } = useSheet<{ rcaPercent: number; ageDays: number }>();
  const at = (rcaPercent: number, ageDays: number) => cells.filter((c) => c.rcaPercent === rcaPercent && c.ageDays === ageDays).sort((a, b) => a.specimen - b.specimen);
  const ages = unique(cells.map((c) => c.ageDays));

  return (
    <section aria-labelledby="focus-matrix">
      <h3 className="group-header" id="focus-matrix">Thesis matrix, {cells.length} cylinders</h3>
      <div className="focus-panel">
        <Meter label="Cylinders tested" value={cells.filter((c) => c.status === 'tested').length} max={cells.length} />
        <table className="focus-matrix num">
          <caption className="visually-hidden">Cylinders tested and mean strength, by recycled aggregate share and curing age</caption>
          <thead>
            <tr>
              <th scope="col">RCA</th>
              {ages.map((age) => <th key={age} scope="col">{age} days</th>)}
            </tr>
          </thead>
          <tbody>
            {unique(cells.map((c) => c.rcaPercent)).map((mix) => (
              <tr key={mix}>
                <th scope="row">{mix}%</th>
                {ages.map((age) => {
                  const { tested, total, detail } = cylinderSummary(at(mix, age));
                  return (
                    <td key={age}>
                      <button type="button" className="focus-cell" data-done={tested === total ? '' : undefined} aria-haspopup="dialog" onClick={() => show({ rcaPercent: mix, ageDays: age })}>
                        <span className="visually-hidden">{mix}% RCA at {age} days: </span>
                        <span className="focus-cell-count">{tested}/{total}<span className="visually-hidden"> tested, </span></span>
                        <span className="focus-cell-detail">{detail}</span>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="focus-note">Each cell: cylinders tested, then mean strength.</p>
      </div>
      {sheet && (
        <FocusSheet key={sheet.key} open={sheet.open} onClose={close} title={`${sheet.value.rcaPercent}% RCA, ${sheet.value.ageDays} days`} description="Four specimens">
          <Specimens cells={at(sheet.value.rcaPercent, sheet.value.ageDays)} onDone={close} />
        </FocusSheet>
      )}
    </section>
  );
}
