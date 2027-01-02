import { useMemo, useRef, type PointerEvent } from 'react';
import { binName, history, within, type Period, type Unit } from '../data/months';

interface Props { months: Float32Array; unit: Unit; period: Period | null; beside: boolean; onPeriod: (period: Period | null) => void }

/** Notes per month (or week) along the bottom of every view. Drag across to choose a period; the rest of the map dims. */
export function TimeStrip({ months, unit, period, beside, onPeriod }: Props) {
  const named = (bin: number) => binName(bin, unit);
  const { first, counts, undated } = useMemo(() => history(months), [months]);
  const anchor = useRef<number | null>(null);
  if (!counts.length) return null;
  const last = first + counts.length - 1;
  const [from, to] = period ?? [first, last];
  const peak = counts.reduce((a, b) => Math.max(a, b), 1);
  const inside = counts.reduce((sum, count, i) => sum + (within(first + i, period) ? count : 0), 0);
  // the whole of time is no choice at all
  const choose = (a: number, b: number) => onPeriod(a <= first && b >= last ? null : [a, b]);
  const monthAt = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return first + Math.min(counts.length - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * counts.length)));
  };
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    const at = anchor.current;
    if (at === null) return;
    const now = monthAt(e);
    onPeriod([Math.min(at, now), Math.max(at, now)]);
  };
  return (
    <div className={`strip glass ${beside ? 'beside-panel' : ''}`} role="group" aria-label="Period">
      {period && (
        <p className="strip-chosen glass">
          <span role="status">{from === to ? named(from) : `${named(from)} to ${named(to)}`} · {inside.toLocaleString('en-US')} notes</span>
          <button className="retry" onClick={() => onPeriod(null)}>Clear period</button>
        </p>
      )}
      <span>{named(first)}</span>
      <div
        className="bars"
        aria-hidden="true"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          anchor.current = monthAt(e);
          drag(e);
        }}
        onPointerMove={drag}
        onPointerUp={() => (anchor.current = null)}
        onPointerCancel={() => (anchor.current = null)}
      >
        <svg viewBox={`0 0 ${counts.length} 1`} preserveAspectRatio="none">
          {counts.map((count, i) => {
            const height = count ? Math.max(0.06, count / peak) : 0;
            return <rect key={i} x={i + 0.08} width={0.84} y={1 - height} height={height} className={within(first + i, period) ? undefined : 'out'} />;
          })}
        </svg>
      </div>
      <span>{named(last)}</span>
      {undated > 0 && <span className="undated">{undated.toLocaleString('en-US')} undated</span>}
      {/* the same choice by keyboard: the two ends of the period, a month a press */}
      <input type="range" aria-label={`First ${unit}`} min={first} max={last} value={from} aria-valuetext={named(from)} onChange={(e) => choose(Math.min(+e.target.value, to), to)} />
      <input type="range" aria-label={`Last ${unit}`} min={first} max={last} value={to} aria-valuetext={named(to)} onChange={(e) => choose(from, Math.max(+e.target.value, from))} />
    </div>
  );
}
