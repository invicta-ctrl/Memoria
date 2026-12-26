import type { IconType } from '../../../components/icons';
import './parts.css';

export interface Tile {
  value: string | number;
  unit?: string;
  label: string;
  icon: IconType;
}

/** Four numbers, two by two in one card. */
export const Tiles = ({ label, tiles }: { label: string; tiles: Tile[] }) => (
  <ul className="ui-card ui-tiles" aria-label={label}>
    {tiles.map(({ value, unit, label: words, icon: Icon }) => (
      <li key={words}>
        <p><b className="num">{value}</b>{unit && <> <span>{unit}</span></>}</p>
        <p>{words}</p>
        <Icon size={20} />
      </li>
    ))}
  </ul>
);
