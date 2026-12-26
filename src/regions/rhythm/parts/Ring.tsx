import type { CSSProperties, ReactNode } from 'react';
import './parts.css';

/** A share from 0 to 1 as a ring, with anything in the middle. The drawing is decoration: say the share in words beside it. */
export function Ring({ size, width, share, className = '', children }: { size: number; width: number; share: number; className?: string; children?: ReactNode }) {
  const r = (size - width) / 2;
  const around = 2 * Math.PI * r;
  const circle = { cx: size / 2, cy: size / 2, r, fill: 'none', strokeWidth: width };
  return (
    <span className={`ui-ring ${className}`} style={{ '--size': `${size}px` } as CSSProperties}>
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle className="ui-ring-track" {...circle} />
        {share > 0 && (
          <circle className="ui-ring-arc" {...circle} strokeLinecap={width > 8 && share < 1 ? 'round' : 'butt'}
            strokeDasharray={share < 1 ? `${around * share} ${around}` : undefined} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        )}
      </svg>
      {children !== undefined && <span className="ui-ring-mid">{children}</span>}
    </span>
  );
}
