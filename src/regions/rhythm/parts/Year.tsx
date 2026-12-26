import { dayKey } from '../../../core/dates';
import type { DayKey } from '../../../core/types';
import './parts.css';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WIDTH = 330;
const COLUMN = WIDTH / 12;
const SQUARE = 8;
const PITCH = SQUARE + 2.4;

/** A year in days, two columns a month. `value` is a share from 0 to 1, or null for a day that does not count; today is orange. */
export function Year({ year, today, value, summary, legend }: { year: number; today: DayKey; value: (day: DayKey) => number | null; summary: string; legend: string }) {
  return (
    <div className="ui-card ui-year">
      <div className="ui-year-months" aria-hidden>
        {MONTHS.map((name, i) => <span key={name} data-now={today.startsWith(`${year}-${String(i + 1).padStart(2, '0')}`) || undefined}>{name[0]}</span>)}
      </div>
      <svg viewBox={`0 0 ${WIDTH} 166`} role="img" aria-label={summary}>
        {MONTHS.flatMap((_, month) =>
          Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, d) => {
            const day = dayKey(new Date(year, month, d + 1, 12));
            const share = day === today ? null : value(day);
            return (
              <rect key={day} x={month * COLUMN + (COLUMN - SQUARE - PITCH) / 2 + (d % 2) * PITCH} y={Math.floor(d / 2) * PITCH} width={SQUARE} height={SQUARE} rx={2}
                className={day === today ? 'ui-year-today' : share === null ? 'ui-year-off' : 'ui-year-on'} style={share === null ? undefined : { fillOpacity: 0.22 + 0.78 * share }} />
            );
          }),
        )}
      </svg>
      <p>{legend}</p>
    </div>
  );
}
