/** A measured amount against a target, such as calories or habits done. The bar stops at full; the text does not. */
export function Meter({ label, value, max, unit = '' }: { label: string; value: number; max: number; unit?: string }) {
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const text = `${value} of ${max}${unit && ` ${unit}`}`;
  return (
    <div className="meter">
      <div className="meter-text" aria-hidden>
        <span className="meter-label">{label}</span>
        <span className="meter-value num">{text}</span>
      </div>
      <div className="meter-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={share * max} aria-valuetext={text}>
        <div className="meter-fill" style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}
