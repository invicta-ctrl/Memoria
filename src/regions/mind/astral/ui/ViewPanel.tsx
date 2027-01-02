import { useEffect, useRef } from 'react';
import { LIMITS, USUAL, type ViewSettings } from '../data/settings';
import { Icon } from './icons';

const SWITCHES: { key: 'names' | 'links' | 'preview' | 'turn'; name: string }[] = [
  { key: 'names', name: 'Names on the map' },
  { key: 'links', name: 'Links' },
  { key: 'preview', name: 'Title when pointing' },
  { key: 'turn', name: 'Slow turning' },
];
const SLIDERS: { key: keyof typeof LIMITS; name: string }[] = [
  { key: 'speed', name: 'Speed' },
  { key: 'glow', name: 'Glow' },
  { key: 'dust', name: 'Dust' },
];

/** Everything about how the map is shown, in one place. Kept for the next time. */
export function ViewPanel({ settings, onChange, onClose }: { settings: ViewSettings; onChange: (settings: ViewSettings) => void; onClose: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    title.current?.focus({ preventScroll: true });
    return () => {
      if (opener instanceof HTMLElement && opener !== document.body) setTimeout(() => document.activeElement === document.body && opener.focus({ preventScroll: true }));
    };
  }, []);
  return (
    <aside className="panel glass" aria-labelledby="view-title">
      <div className="panel-head">
        <h2 id="view-title" ref={title} tabIndex={-1}>View</h2>
        <button className="icon-button" onClick={onClose} aria-label="Close view settings">
          <Icon name="close" />
        </button>
      </div>
      {SWITCHES.map((s) => (
        <label key={s.key} className="toggle">
          {s.name}
          <input type="checkbox" role="switch" checked={settings[s.key]} onChange={(e) => onChange({ ...settings, [s.key]: e.target.checked })} />
        </label>
      ))}
      <div className="sliders">
        {SLIDERS.map((s) => (
          <label key={s.key} className="slider">
            <span>{s.name}<output>{settings[s.key].toFixed(2)}</output></span>
            <input type="range" min={LIMITS[s.key][0]} max={LIMITS[s.key][1]} step={0.05} value={settings[s.key]} aria-label={s.name} disabled={s.key === 'speed' && !settings.turn} onChange={(e) => onChange({ ...settings, [s.key]: Number(e.target.value) })} />
          </label>
        ))}
      </div>
      <button className="retry" onClick={() => onChange(USUAL)}>Back to the usual</button>
    </aside>
  );
}
