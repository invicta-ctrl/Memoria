import { fromDayKey } from '../../../core/dates';
import type { DayKey } from '../../../core/types';
import { Ring } from './Ring';

export interface WeekDay {
  day: DayKey;
  /** Share done, or null when nothing was planned or the day is still to come. */
  share: number | null;
  /** Something is due on a day ahead. */
  due?: boolean;
  /** What a screen reader hears: "Tuesday 22, 9 of 9 done". */
  name: string;
}

const short = new Intl.DateTimeFormat('en-US', { weekday: 'short' });

/** Seven days: a ring for each, full days solid and joined by a line, the picked day in an orange pill. */
export function Week({ label, days, today, selected, onSelect }: { label: string; days: WeekDay[]; today: DayKey; selected: DayKey; onSelect: (day: DayKey) => void }) {
  return (
    <ol className="ui-week" aria-label={label}>
      {days.map((d, i) => {
        const next = days[i + 1];
        const full = (d.share ?? 0) >= 1;
        const picked = d.day === selected;
        // The line runs on into today while today is still open.
        const joined = full && next && ((next.share ?? 0) >= 1 || (next.day === today && selected === today && next.share !== null));
        const face = (
          <span className="ui-week-face" aria-hidden>
            <span className="ui-week-label">{short.format(fromDayKey(d.day))}</span>
            {full ? <span className="ui-day ui-day-full num">{fromDayKey(d.day).getDate()}</span>
              : d.share !== null ? <Ring size={36} width={4} share={d.share} className="ui-day num">{fromDayKey(d.day).getDate()}</Ring>
                : <span className={`ui-day num ${d.due ? 'ui-day-due' : d.day > today ? 'ui-day-quiet' : ''}`}>{fromDayKey(d.day).getDate()}</span>}
          </span>
        );
        return (
          <li key={d.day} data-on={picked || undefined} data-today={(d.day === today && !picked) || undefined} data-joined={joined ? (next.day === selected ? 'pill' : 'day') : undefined}>
            {/* Named by hidden words, not aria-label: the short words on the face are not part of the name. */}
            {d.day <= today
              ? <button type="button" aria-pressed={picked} onClick={() => onSelect(d.day)}><span className="visually-hidden">{d.name}</span>{face}</button>
              : <div><span className="visually-hidden">{d.name}</span>{face}</div>}
          </li>
        );
      })}
    </ol>
  );
}
