import type { DayKey } from '../core/types';

export interface StripDay {
  day: DayKey;
  /** 0 to 1: how full the day's bar is. */
  share: number;
  /** What the bar says, read by screen readers: "Mon 9: 6 of 10 habits". */
  text: string;
}

/** A row of small bars, one per day, for the 7 and 14-day strips. */
export function DayStrip({ label, days }: { label: string; days: StripDay[] }) {
  return (
    <ul className="day-strip" aria-label={label}>
      {days.map(({ day, share, text }) => (
        <li key={day} title={text}>
          <span className="day-bar" style={{ height: `${Math.min(1, Math.max(0, share)) * 100}%` }} aria-hidden />
          <span className="visually-hidden">{text}</span>
        </li>
      ))}
    </ul>
  );
}
