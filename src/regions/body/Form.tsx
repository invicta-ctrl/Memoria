// How training is going, at the top of Train: the 3D body lit by the last seven days with the sets and the lifts beside
// it, or, for runs, the body running over the last run's numbers with every run's pace and the weeks' distance.
import { useState } from 'react';
import { MUSCLE_GROUPS, type AppData, type DayKey, type MuscleGroup } from '../../core/types';
import { Bodies } from '../../figure/Bodies';
import { Button } from '../../components';
import { heatLevel } from '../../core/rules';
import { Bars, Line, Top } from './charts';
import { formatPace, formatTime, MUSCLE_LABELS, shortDate } from './logic';
import { kmWeeks, lastWeekSets, lifts, paceOf, runsOf } from './progress';

const setsText = (n: number) => `${n} ${n === 1 ? 'set' : 'sets'}`;
/** How strongly a muscle shows, by the same steps as Progress. Only what was worked most is the full orange. */
const HEAT = [0, 0.1, 0.32, 0.6, 1];

export function Strength({ data, today }: { data: AppData; today: DayKey }) {
  const [picked, setPicked] = useState<MuscleGroup | null>(null);
  const sets = lastWeekSets(data, today);
  const worked = MUSCLE_GROUPS.filter((m) => sets[m]).sort((a, b) => sets[b] - sets[a]);
  const rows = [...worked, ...MUSCLE_GROUPS.filter((m) => !sets[m])];
  const most = sets[worked[0] ?? 'chest'];
  const shown = picked ?? worked[0];
  const lit = Object.fromEntries((picked ? [picked] : worked).map((m) => [m, picked ? 1 : HEAT[heatLevel(sets[m])]!]));
  const going = lifts(data);
  return (
    <div className="body-form">
      <section className="card body-pair3d" aria-labelledby="body-worked">
        <Top id="body-worked" title="Last 7 days" aside={worked.length ? `${worked.length} of ${MUSCLE_GROUPS.length} muscles` : undefined} />
        <Bodies motion="pair" lit={lit} chip={shown && { muscle: shown, text: `${MUSCLE_LABELS[shown]}, ${setsText(sets[shown])}` }}
          alt={worked.length ? `Body figure, front and back. Worked in the last 7 days: ${worked.join(', ')}.` : 'Body figure, front and back. No training in the last 7 days.'} />
        <p className="body-sides" aria-hidden><span>Front</span><span>Back</span></p>
      </section>
      <section className="card body-setsc" aria-labelledby="body-sets">
        <Top id="body-sets" title="Sets by muscle" aside="Last 7 days" />
        <ul className="body-hbars">
          {rows.map((m) => (
            <li key={m}>
              <button type="button" aria-pressed={picked === m} onClick={() => setPicked(picked === m ? null : m)}>
                <span>{MUSCLE_LABELS[m]}</span>
                <span className="body-hbar" aria-hidden><i className="grow-x" style={{ width: `${most ? (sets[m] / most) * 100 : 0}%` }} /></span>
                <span className="num">{sets[m]}<span className="visually-hidden"> {sets[m] === 1 ? 'set' : 'sets'}, show on the body</span></span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      {going.length > 0 && (
        <section className="card body-liftsc" aria-labelledby="body-lifts">
          <Top id="body-lifts" title="Your lifts" aside={`Since ${shortDate(going.map((l) => l.since).sort()[0]!)}`} />
          <ul className="body-going">
            {going.map(({ id, name, reps, loads }) => {
              const change = Math.round((loads.at(-1)! - loads[0]!) * 10) / 10;
              return (
                <li key={id}>
                  <span><b>{name}</b><span className="num">{loads.at(-1)} kg × {reps}, {change > 0 ? `up ${change}` : change < 0 ? `down ${-change}` : 'the same'}</span></span>
                  <Line values={loads} />
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

export function Running({ data, today }: { data: AppData; today: DayKey }) {
  const [paused, setPaused] = useState(false);
  const runs = runsOf(data);
  const last = runs[0];
  if (!last) return null;
  const recent = runs.slice(0, 6).reverse();
  const paces = recent.map(paceOf);
  // The quickest run fills its row; the others are as long as they were slow, never less than a third.
  const [quick, slow] = [Math.min(...paces), Math.max(...paces)];
  const share = (p: number) => (slow === quick ? 0.85 : 0.5 + 0.5 * ((slow - p) / (slow - quick)));
  const weeks = kmWeeks(data, today);
  const pace = (s: number) => formatPace(s).replace(' /km', '');
  return (
    <div className="body-form" data-runs>
      <section className="card body-runner" aria-labelledby="body-lastrun">
        <Top id="body-lastrun" title="Last run" aside={last.date === today ? 'Today' : shortDate(last.date)} />
        <Bodies motion="run" paused={paused} alt="Running figure." />
        <dl className="body-tiles num">
          <div><dt>Distance</dt><dd>{last.run.distanceKm}<small>km</small></dd></div>
          <div><dt>Time</dt><dd>{formatTime(last.run.durationSec)}</dd></div>
          <div><dt>Pace</dt><dd>{pace(paceOf(last))}<small>/km</small></dd></div>
        </dl>
        <Button className="body-pause" aria-pressed={paused} onClick={() => setPaused(!paused)}>Hold still</Button>
      </section>
      <section className="card" aria-labelledby="body-paces">
        <Top id="body-paces" title="Pace" aside="Minutes per km" />
        <ol className="body-paces num">
          {recent.map((r, i) => (
            <li key={r.id} data-now={i === recent.length - 1 || undefined}>
              <span>{shortDate(r.date)}</span>
              <span className="body-pace"><i className="grow-x" style={{ width: `${share(paces[i]!) * 100}%` }} aria-hidden /><b style={{ width: `${share(paces[i]!) * 100}%` }}>{pace(paces[i]!)}</b></span>
            </li>
          ))}
        </ol>
      </section>
      <section className="card body-km" aria-labelledby="body-km">
        <Top id="body-km" title="Each week" aside={`${weeks.at(-1)!.value} km so far`} />
        <Bars label="Distance in each of the last eight weeks" max={Math.max(1, ...weeks.map((w) => w.value))} bars={weeks.map(({ day, value }, i) => ({ key: day, label: i % 2 ? '' : shortDate(day), value, said: `Week of ${shortDate(day)}, ${value} km` }))} />
      </section>
    </div>
  );
}
