import type { ReactNode } from 'react';
import type { IconType } from '../../../components/icons';
import { fromDayKey } from '../../../core/dates';
import type { DayKey } from '../../../core/types';
import './parts.css';

export interface GridRow {
  id: string;
  name: string;
  icon: IconType;
  /** One for each day. `text` says what the mark shows. */
  cells: { mark: ReactNode; text: string }[];
}

const long = new Intl.DateTimeFormat('en-US', { weekday: 'long' });

/** Rows against the seven days of a week. */
export const WeekGrid = ({ label, days, today, rows }: { label: string; days: DayKey[]; today: DayKey; rows: GridRow[] }) => (
  <div className="ui-card ui-grid">
    <table aria-label={label}>
      <thead>
        <tr>
          <td />
          {days.map((day) => {
            const name = long.format(fromDayKey(day));
            return <th key={day} scope="col" aria-label={name} data-now={day === today || undefined}>{name[0]}</th>;
          })}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ id, name, icon: Icon, cells }) => (
          <tr key={id}>
            <th scope="row"><span><Icon size={18} />{name}</span></th>
            {cells.map((cell, i) => (
              <td key={days[i]}>
                <span className="ui-grid-mark" aria-hidden>{cell.mark}</span>
                <span className="visually-hidden">{cell.text}</span>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
