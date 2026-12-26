import { addDays, fromDayKey, weekStart } from '../../../core/dates';
import type { DayKey } from '../../../core/types';
import { Arrows } from './Head';
import { Ring } from './Ring';
import './parts.css';

export interface MonthDay {
  /** Share done, or null when nothing was planned or the day is still to come. */
  share: number | null;
  due?: boolean;
  /** What a screen reader hears for the day, after its number. */
  text: string;
}

const title = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' });
const LETTERS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** A month, Monday first, with a ring for each day. Full days in a row of a week are joined. */
export function Month({ month, today, day, onStep }: { month: string; today: DayKey; day: (day: DayKey) => MonthDay; onStep: (by: -1 | 1) => void }) {
  const first = `${month}-01`;
  const weeks: DayKey[][] = [];
  for (let start = weekStart(first); start.slice(0, 7) <= month; start = addDays(start, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(start, i)));
  return (
    <section className="ui-card ui-month">
      <div className="ui-month-top">
        <h2>{title.format(fromDayKey(first))}</h2>
        <Arrows unit="month" onStep={onStep} noLater={month >= today.slice(0, 7)} />
      </div>
      <table>
        <thead>
          <tr>{LETTERS.map((name) => <th key={name} scope="col" aria-label={name}>{name[0]}</th>)}</tr>
        </thead>
        <tbody>
          {weeks.map((week) => {
            const states = week.map((d) => (d.startsWith(month) ? day(d) : null));
            return (
              <tr key={week[0]}>
                {week.map((d, i) => {
                  const state = states[i];
                  if (!state) return <td key={d} />;
                  const number = fromDayKey(d).getDate();
                  const full = (state.share ?? 0) >= 1;
                  const now = d === today;
                  return (
                    <td key={d} data-joined={(full && (states[i + 1]?.share ?? 0) >= 1) || undefined}>
                      <span aria-hidden className="ui-month-day num" data-now={now || undefined}>
                        {full ? <span className="ui-day ui-day-full">{number}</span>
                          : state.share !== null ? <Ring size={34} width={4} share={state.share} className="ui-day">{number}</Ring>
                            : <span className={state.due ? 'ui-day ui-day-due' : 'ui-day ui-day-quiet'}>{number}</span>}
                      </span>
                      <span className="visually-hidden">{number}: {state.text}</span>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
