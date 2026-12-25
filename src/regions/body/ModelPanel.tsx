// The 3D Body tab: a week's muscle heatmap, neglected muscles and XP, and the monthly shape sliders.
import { useState } from 'react';
import { Button, GroupedList, GroupedRow, SegmentedControl, TextField } from '../../components';
import { useAppData } from '../../core/data-context';
import { monthKey, weekStart } from '../../core/dates';
import { heatLevel, muscleXp, NEGLECTED_SETS, neglectedMuscles, weekSets } from '../../core/rules';
import { MUSCLE_GROUPS, type AppData, type BodyMorph, type BodySnapshot, type DayKey, type MuscleGroup } from '../../core/types';
import { BodyView } from './BodyView';
import { MUSCLE_LABELS, shortDate, typed, weekOptions } from './logic';

const SLIDERS: [keyof BodyMorph, string][] = [['bodyFat', 'Body fat'], ['shoulders', 'Shoulders'], ['waist', 'Waist'], ['muscle', 'Muscle']];
const NEUTRAL: BodyMorph = { bodyFat: 0.5, shoulders: 0.5, waist: 0.5, muscle: 0.5 };
const monthName = (month: string, style: 'short' | 'long' = 'long') => new Date(`${month}-15T12:00`).toLocaleDateString('en-US', { month: style, ...(style === 'long' ? { year: 'numeric' as const } : {}) });

interface Draft {
  month: string;
  heightCm: string;
  weightKg: string;
  morph: BodyMorph;
}

const draftOf = (month: string, snapshot?: BodySnapshot): Draft => ({ month, heightCm: String(snapshot?.heightCm ?? 170), weightKg: String(snapshot?.weightKg ?? 70), morph: snapshot?.morph ?? NEUTRAL });

export function ModelPanel({ data, today }: { data: AppData; today: DayKey }) {
  const { dispatch } = useAppData();
  const weeks = weekOptions(data, today);
  const [picked, setPicked] = useState<DayKey | null>(null);
  const week = picked && weeks.includes(picked) ? picked : weekStart(today);
  const sets = weekSets(data, week);
  const xp = muscleXp(data);
  const neglected = neglectedMuscles(sets);
  const isThisWeek = week === weekStart(today);
  const weekName = `Week of ${shortDate(week)}`;

  const monthly = data.body.monthly;
  const thisMonth = monthKey(today);
  // The last three saved months and this one.
  const months = [...new Set([...monthly.slice(-3).map((m) => m.month), thisMonth])];
  const at = (month: string) => draftOf(month, monthly.find((m) => m.month === month) ?? monthly.filter((m) => m.month < month).at(-1));
  const [month, setMonth] = useState(() => monthly.at(-1)?.month ?? thisMonth);
  // Edits count only while what they started from is still what is saved, so a reset drops them.
  const [edited, setEdited] = useState<{ from: string; draft: Draft } | null>(null);
  const saved = at(month);
  const from = JSON.stringify(saved);
  const draft = edited?.from === from ? edited.draft : saved;
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  const edit = (next: Draft) => {
    setStatus('');
    setError('');
    setEdited({ from, draft: next });
  };

  const save = async () => {
    setStatus('');
    setError('');
    const result = await dispatch({ type: 'body.saveSnapshot', snapshot: { month: draft.month, heightCm: typed(draft.heightCm), weightKg: typed(draft.weightKg), morph: draft.morph } });
    if (result.ok) {
      setEdited(null);
      setStatus(`${monthName(draft.month)} saved.`);
    }
    else setError(result.error.message);
  };

  const pick = (next: string) => {
    setStatus('');
    setError('');
    setMonth(next);
    setEdited(null);
  };

  const levels = Object.fromEntries(MUSCLE_GROUPS.map((m) => [m, heatLevel(sets[m])])) as Record<MuscleGroup, number>;
  const worked = MUSCLE_GROUPS.length - neglected.length;
  const height = typed(draft.heightCm);

  return (
    <div className="body-grid">
      <div className="body-column">
        <BodyView levels={levels} morph={draft.morph} heightCm={height >= 50 && height <= 272 ? height : 170} label={`${weekName}: ${worked} of ${MUSCLE_GROUPS.length} muscles at ${NEGLECTED_SETS} sets or more. Figures are in the muscle list.`} />
        <p className="group-footer">A segmented placeholder figure. No anatomy model files are included yet.</p>

        <div className="body-panel">
          <label className="body-slider">
            <span className="body-line"><span>Week</span><span className="num">{weekName}{isThisWeek ? ' (so far)' : ''}</span></span>
            <input type="range" min={0} max={weeks.length - 1} step={1} value={weeks.indexOf(week)} aria-valuetext={weekName} onChange={(e) => setPicked(weeks[Number(e.target.value)] ?? null)} />
          </label>
          <ol className="body-legend" aria-label="Heat scale, weekly sets">
            {['None', `Under ${NEGLECTED_SETS}`, `${NEGLECTED_SETS} to 8`, '9 to 14', '15 or more'].map((text, level) => (
              <li key={text}><span className={`body-swatch body-fill-${level}`} aria-hidden />{text}</li>
            ))}
          </ol>
        </div>

        <section className="body-panel" aria-labelledby="body-morph">
          <h2 className="body-heading" id="body-morph">Monthly shape</h2>
          <SegmentedControl label="Month" options={months.map((m) => ({ value: m, label: monthName(m, 'short') }))} value={draft.month} onChange={pick} />
          {!monthly.some((m) => m.month === draft.month) && <p className="body-note">Nothing saved for this month yet. These start from the month before.</p>}
          {SLIDERS.map(([key, label]) => (
            <label className="body-slider" key={key}>
              <span className="body-line"><span>{label}</span><span className="num">{Math.round(draft.morph[key] * 100)}%</span></span>
              <input type="range" min={0} max={1} step={0.01} value={draft.morph[key]} aria-label={label} aria-valuetext={`${Math.round(draft.morph[key] * 100)}%`} onChange={(e) => edit({ ...draft, morph: { ...draft.morph, [key]: Number(e.target.value) } })} />
            </label>
          ))}
          <div className="body-pair">
            <TextField label="Height (cm)" inputMode="decimal" value={draft.heightCm} onChange={(e) => edit({ ...draft, heightCm: e.target.value })} />
            <TextField label="Weight (kg)" inputMode="decimal" value={draft.weightKg} onChange={(e) => edit({ ...draft, weightKg: e.target.value })} />
          </div>
          <Button variant="primary" block onClick={() => void save()}>Save {monthName(draft.month)}</Button>
          <p className="body-note" role="status">{status}</p>
          <p className="body-error" role="alert">{error}</p>
        </section>
      </div>

      <div className="body-column">
        <GroupedList header="Neglected muscles" footer={`Under ${NEGLECTED_SETS} weighted sets in the week of ${shortDate(week)}.${isThisWeek ? ' The week is still open.' : ''}`}>
          <GroupedRow title={neglected.length ? neglected.map((m) => MUSCLE_LABELS[m]).join(', ') : 'None. Every muscle got its sets.'} />
        </GroupedList>
        <GroupedList header="Muscles" footer="A secondary muscle counts half a set. XP is ten points for each set on record.">
          {MUSCLE_GROUPS.map((muscle) => (
            <GroupedRow
              key={muscle}
              leading={<span className={`body-swatch body-fill-${levels[muscle]}`} aria-hidden />}
              title={MUSCLE_LABELS[muscle]}
              subtitle={<span className="num">{xp[muscle]} XP</span>}
              trailing={<span className="num">{sets[muscle]} {sets[muscle] === 1 ? 'set' : 'sets'}</span>}
            />
          ))}
        </GroupedList>
      </div>
    </div>
  );
}
