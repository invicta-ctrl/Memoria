// Picking the avatar's look. Each choice shows at once and is saved.
import type { CSSProperties } from 'react';
import { SegmentedControl } from '../components';
import { CLOTHS, HAIRS, OUTFITS, SKINS, type Look } from '../core/types';

const OUTFIT_NAMES: Record<Look['outfit'], string> = { hoodie: 'Hoodie', tee: 'T-shirt', suit: 'Suit' };
const SKIN_NAMES: Record<Look['skin'], string> = { 1: 'Lightest', 2: 'Light', 3: 'Medium', 4: 'Dark', 5: 'Darkest' };
const title = (word: string) => word[0]!.toUpperCase() + word.slice(1);

function Swatches<T extends string>({ label, values, value, token, name = title, onPick }: { label: string; values: readonly T[]; value: T; token: string; name?: (value: T) => string; onPick: (value: T) => void }) {
  return (
    <fieldset className="swatches">
      <legend>{label}</legend>
      {values.map((v) => (
        <label key={v}>
          <input type="radio" name={label} checked={v === value} onChange={() => onPick(v)} />
          <span style={{ '--swatch': `var(--${token}-${v})` } as CSSProperties} aria-hidden />
          <span className="visually-hidden">{name(v)}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function Looks({ look, onChange }: { look: Look; onChange: (look: Look) => void }) {
  return (
    <div className="looks">
      <SegmentedControl label="Outfit" options={OUTFITS.map((value) => ({ value, label: OUTFIT_NAMES[value] }))} value={look.outfit} onChange={(outfit) => onChange({ ...look, outfit })} />
      <Swatches label="Color" values={CLOTHS} value={look.cloth} token="look" onPick={(cloth) => onChange({ ...look, cloth })} />
      <Swatches label="Hair" values={HAIRS} value={look.hair} token="look-hair" onPick={(hair) => onChange({ ...look, hair })} />
      <Swatches label="Skin" values={SKINS} value={look.skin} token="look-skin" name={(v) => SKIN_NAMES[v]} onPick={(skin) => onChange({ ...look, skin })} />
    </div>
  );
}
