import type { CSSProperties } from 'react';

/** A measured amount against a target, such as calories or habits done. The bar or ring stops at full; the text does not. */
export function Meter({ label, value, max, unit = '', ring }: { label: string; value: number; max: number; unit?: string; ring?: boolean }) {
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const shown = value.toLocaleString('en-US');
  const target = max.toLocaleString('en-US');
  const text = `${shown} of ${target}${unit && ` ${unit}`}`;
  const meter = { role: 'meter', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': max, 'aria-valuenow': share * max, 'aria-valuetext': text } as const;
  if (ring) {
    return (
      <div className="meter meter-ring">
        <div className="meter-track" {...meter} style={{ '--meter-share': `${share * 100}%` } as CSSProperties}>
          <span className="meter-value num" aria-hidden><b>{shown}</b> of {target}{unit && ` ${unit}`}</span>
        </div>
        <span className="meter-label" aria-hidden>{label}</span>
      </div>
    );
  }
  return (
    <div className="meter">
      <div className="meter-text" aria-hidden>
        <span className="meter-label">{label}</span>
        <span className="meter-value num">{text}</span>
      </div>
      <div className="meter-track" {...meter}>
        <div className="meter-fill" style={{ '--meter-scale': Math.max(share, 0.01), transform: `scaleX(${share})` } as CSSProperties} />
      </div>
    </div>
  );
}
