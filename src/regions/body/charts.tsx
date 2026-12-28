// The marks Body draws: seven days as bars, a line, a year of days. Black or white, with orange for the newest one or
// today only. Every number is also said in words for a screen reader.
import type { CSSProperties, ReactNode } from 'react';
import { addDays, fromDayKey, weekday } from '../../core/dates';
import type { DayKey } from '../../core/types';

const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
export const letter = (day: DayKey): string => LETTERS[weekday(day)]!;

/** A card's title row: what it is, and one quiet fact at its end. */
export const Top = ({ id, title, aside }: { id?: string; title: string; aside?: ReactNode }) => (
  <div className="body-top"><h2 id={id}>{title}</h2>{aside && <span className="body-aside num">{aside}</span>}</div>
);

export interface Bar { key: string; label: string; value: number | null; said: string }
/** Upright bars. The last is the present one. A missing value is a dot on the floor, not a zero. */
export function Bars({ label, bars, max, goal }: { label: string; bars: Bar[]; max: number; goal?: number }) {
  return (
    <ol className="body-bars" aria-label={label} style={goal ? { '--goal': `${(goal / max) * 100}%` } as CSSProperties : undefined} data-goal={goal ? '' : undefined}>
      {bars.map((bar, i) => (
        <li key={bar.key} data-now={i === bars.length - 1 || undefined} title={bar.said}>
          <span className="visually-hidden">{bar.said}</span>
          <span className="body-bar" data-none={bar.value === null || undefined} aria-hidden><i className="grow-y" style={{ height: `${Math.min(1, (bar.value ?? 0) / max) * 100}%` }} /></span>
          <span aria-hidden>{bar.label}</span>
        </li>
      ))}
    </ol>
  );
}

/** A line through a few numbers, with the last one marked. Only its shape: say the numbers beside it. */
export function Line({ values }: { values: number[] }) {
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const y = (v: number) => (high === low ? 22 : 37 - ((v - low) / (high - low)) * 30);
  return (
    <span className="body-spark" style={{ '--end': `${y(values.at(-1)!)}px` } as CSSProperties} aria-hidden>
      <svg viewBox="0 0 100 44" preserveAspectRatio="none"><path d={`M${values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 100} ${y(v)}`).join('L')}`} /></svg>
    </span>
  );
}

const CELL = 10;
const GAP = 2.5;
/** A year of days, a column for each week from Monday. A day trained is grey, twice is black, today is ringed in orange. */
export function YearGrid({ today, days, label }: { today: DayKey; days: Map<DayKey, number>; label: string }) {
  const year = today.slice(0, 4);
  const first = `${year}-01-01`;
  const lead = (weekday(first) + 6) % 7;
  const total = fromDayKey(`${year}-02-29`).getMonth() === 1 ? 366 : 365;
  const at = (i: number) => ({ x: Math.floor((i + lead) / 7) * (CELL + GAP), y: ((i + lead) % 7) * (CELL + GAP) });
  const weeks = Math.ceil((total + lead) / 7);
  const cells = Array.from({ length: total }, (_, i) => ({ day: addDays(first, i), ...at(i) }));
  return (
    <svg className="body-year" viewBox={`-1 -14 ${weeks * (CELL + GAP)} ${7 * (CELL + GAP) + 14}`} role="img" aria-label={label}>
      {cells.filter((c) => c.day.endsWith('-01')).map((c) => <text key={c.day} x={c.x} y={-5} aria-hidden>{fromDayKey(c.day).toLocaleDateString('en-US', { month: 'short' })}</text>)}
      {cells.map((c) => {
        const n = days.get(c.day) ?? 0;
        return <rect key={c.day} x={c.x} y={c.y} width={CELL} height={CELL} rx={3} data-n={Math.min(2, n) || undefined} data-off={c.day > today || undefined} data-today={c.day === today || undefined} />;
      })}
    </svg>
  );
}
