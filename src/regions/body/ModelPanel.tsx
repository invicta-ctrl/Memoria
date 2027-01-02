// The Progress tab: the year so far, how the lifts or the runs are going, a week's muscles on the figure, the neglected ones, and the monthly shape sliders with the 3D figure.
import { useState } from 'react';
import { Button, buttonVariants, GroupedList, GroupedRow, SegmentedControl, TextField } from '../../components';
import { BarbellIcon } from '../../components/icons';
import { href } from '../../core/router';
import { useAppData } from '../../core/data-context';
import { monthKey, weekStart } from '../../core/dates';
import { heatLevel, NEGLECTED_SETS, neglectedMuscles, weekSets } from '../../core/rules';
import { MUSCLE_GROUPS, type AppData, type BodyMorph, type DayKey } from '../../core/types';
import { Figure } from '../../figure/Figure';
import type { View } from '../../figure/layers';
import { BodyView } from './BodyView';
import { Top, YearGrid } from './charts';
import { Running, Strength } from './Form';
import { runsOf, yearSoFar } from './progress';
import { FREE } from './session';
import { Ring } from '../rhythm/parts/Ring';
import { MUSCLE_LABELS, REFERENCE_HEIGHT_CM, shapeDraft, shortDate, typed, weekOptions, type ShapeDraft } from './logic';

const SLIDERS: [keyof BodyMorph, string][] = [['bodyFat', 'Body fat'], ['shoulders', 'Shoulders'], ['waist', 'Waist'], ['muscle', 'Muscle']];
/** How strongly each heat level shows on the figure. body.css gives the swatches the same. */
const OPACITY = [0, 0.35, 0.55, 0.8, 1];
const monthName = (month: string, style: 'short' | 'long' = 'long') => new Date(`${month}-15T12:00`).toLocaleDateString('en-US', { month: style, ...(style === 'long' ? { year: 'numeric' as const } : {}) });

export function ModelPanel({ data, today }: { data: AppData; today: DayKey }) {
  const { dispatch } = useAppData();
  const weeks = weekOptions(data, today);
  const [picked, setPicked] = useState<DayKey | null>(null);
  const week = picked && weeks.includes(picked) ? picked : weekStart(today);
  const sets = weekSets(data, week);
  const neglected = neglectedMuscles(sets);
  const isThisWeek = week === weekStart(today);
  const weekName = `Week of ${shortDate(week)}`;

  const monthly = data.body.monthly;
  const thisMonth = monthKey(today);
  // The last three saved months and this one.
  const months = [...new Set([...monthly.slice(-3).map((m) => m.month), thisMonth])];
  const at = (month: string) => shapeDraft(month, monthly.find((m) => m.month === month) ?? monthly.filter((m) => m.month < month).at(-1));
  const [month, setMonth] = useState(() => monthly.at(-1)?.month ?? thisMonth);
  // Edits count only while what they started from is still what is saved, so a reset drops them.
  const [edited, setEdited] = useState<{ from: string; draft: ShapeDraft } | null>(null);
  const [view, setView] = useState<View>('front');
  const [kind, setKind] = useState<'lifts' | 'runs'>('lifts');
  /** The person asked to start with their shape before any workout. */
  const [asked, setAsked] = useState(false);
  const saved = at(month);
  const from = JSON.stringify(saved);
  const draft = edited?.from === from ? edited.draft : saved;
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  const edit = (next: ShapeDraft) => {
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

  const year = yearSoFar(data, today);
  const ran = runsOf(data).length > 0;
  const lit = Object.fromEntries(MUSCLE_GROUPS.map((m) => [m, OPACITY[heatLevel(sets[m])]!]));
  const worked = MUSCLE_GROUPS.length - neglected.length;
  const height = typed(draft.heightCm);
  const summary = `${weekName}: ${worked} of ${MUSCLE_GROUPS.length} muscles at ${NEGLECTED_SETS} sets or more. Sets are in the muscle list.`;

  // Nothing logged and no shape saved: no unlit figure, rows of zeros or untouched sliders.
  if (!data.body.sessions.length && !monthly.length && !asked) {
    return (
      <div className="body-column body-narrow">
        <p className="card body-rest-day">Your muscles light up here as you log workouts.</p>
        <a className={buttonVariants({ variant: 'primary', block: true })} href={href('body', 'train', FREE)}><BarbellIcon size={18} />Start a lift</a>
        <Button variant="plain" block onClick={() => setAsked(true)}>Log height and weight instead</Button>
      </div>
    );
  }

  return (
    <div className="body-column">
      <section className="body-panel body-yearcard" aria-labelledby="body-year">
        <Top id="body-year" title={today.slice(0, 4)} aside={`${year.passed} days so far`} />
        <Ring size={168} width={13} share={year.trained / year.passed} className="is-mark">
          <span className="body-ring"><b className="num">{year.trained}</b><span>{year.trained === 1 ? 'day' : 'days'} trained</span></span>
        </Ring>
        <div className="body-yearwrap" tabIndex={0} role="group" aria-label="The year, day by day"><YearGrid today={today} days={year.days} label={`${year.trained} days trained of ${year.passed} in ${today.slice(0, 4)} so far.`} /></div>
        <dl className="body-tiles num">
          <div><dt>Sessions</dt><dd>{year.sessions}</dd></div>
          <div><dt>Run</dt><dd>{year.km}<small>km</small></dd></div>
          <div><dt>Lifted</dt><dd>{year.tonnes}<small>t</small></dd></div>
        </dl>
      </section>
      {ran && <SegmentedControl label="Show" options={[{ value: 'lifts', label: 'Lifting' }, { value: 'runs', label: 'Running' }]} value={kind} onChange={setKind} />}
      {/* One of them at a time: the moving body is one drawing. */}
      {ran && kind === 'runs' ? <Running data={data} today={today} /> : <Strength data={data} today={today} />}
    <div className="body-grid">
      <div className="body-column">
        <section className="body-panel" aria-label="Muscles this week">
          <div className="body-still"><Figure view={view} lit={lit} alt={`${view === 'front' ? 'Front' : 'Back'} view. ${summary}`} /></div>
          <SegmentedControl label="Side" options={[{ value: 'front', label: 'Front' }, { value: 'back', label: 'Back' }]} value={view} onChange={setView} />
          <label className="body-slider">
            <span className="body-line"><span>Week</span><span className="num">{weekName}{isThisWeek ? ' (so far)' : ''}</span></span>
            <input type="range" min={0} max={weeks.length - 1} step={1} value={weeks.indexOf(week)} aria-valuetext={weekName} onChange={(e) => setPicked(weeks[Number(e.target.value)] ?? null)} />
          </label>
          <ol className="body-legend" aria-label="Heat scale, weekly sets">
            {['None', `Under ${NEGLECTED_SETS}`, `${NEGLECTED_SETS} to 8`, '9 to 14', '15 or more'].map((text, level) => (
              <li key={text}><span className={`body-swatch body-fill-${level}`} aria-hidden />{text}</li>
            ))}
          </ol>
        </section>

        <section className="body-panel" aria-labelledby="body-morph">
          <h2 className="body-heading" id="body-morph">Monthly shape</h2>
          <SegmentedControl label="Month" options={months.map((m) => ({ value: m, label: monthName(m, 'short') }))} value={draft.month} onChange={pick} />
          {!monthly.some((m) => m.month === draft.month) && monthly.some((m) => m.month < draft.month) && <p className="body-note">Nothing saved for this month yet. These start from the month before.</p>}
          <BodyView morph={draft.morph} heightCm={height >= 50 && height <= 272 ? height : REFERENCE_HEIGHT_CM} label={`Monthly shape, ${monthName(draft.month)}.`} />
          {SLIDERS.map(([key, label]) => (
            <label className="body-slider" key={key}>
              <span>{label}</span>
              <input type="range" min={0} max={1} step={0.01} value={draft.morph[key]} aria-label={label} aria-valuetext={`${Math.round(draft.morph[key] * 100)} of 100`} onChange={(e) => edit({ ...draft, morph: { ...draft.morph, [key]: Number(e.target.value) } })} />
              <span className="body-ends" aria-hidden><span>Less</span><span>More</span></span>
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
        <GroupedList header="Muscles" footer="A secondary muscle counts half a set.">
          {MUSCLE_GROUPS.map((muscle) => (
            <GroupedRow
              key={muscle}
              leading={<span className={`body-swatch body-fill-${heatLevel(sets[muscle])}`} aria-hidden />}
              title={MUSCLE_LABELS[muscle]}
              trailing={<span className="num">{sets[muscle]} {sets[muscle] === 1 ? 'set' : 'sets'}</span>}
            />
          ))}
        </GroupedList>
      </div>
    </div>
    </div>
  );
}
