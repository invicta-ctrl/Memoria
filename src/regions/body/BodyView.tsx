// The figure on screen: the 3D rig where WebGL works, the flat front and back drawing where it does not.
import { useEffect, useRef, useState } from 'react';
import { SegmentedControl } from '../../components';
import { useThemeName } from '../../core/theme';
import { hasWebGL } from '../../core/webgl';
import { morphPart, PARTS, REFERENCE_HEIGHT_CM } from './figure';
import type { Rig, RigState } from './rig';

function Flat({ levels, morph, heightCm, label }: RigState & { label: string }) {
  const stretch = heightCm / REFERENCE_HEIGHT_CM;
  return (
    <div className="body-flat">
      {(['Front', 'Back'] as const).map((side) => {
        const facing = side === 'Front' ? 1 : -1;
        return (
          <figure key={side}>
            <svg viewBox="-42 -200 84 204" role="img" aria-label={`${side} view. ${label}`}>
              {[...PARTS].sort((a, b) => facing * (a.z - b.z)).map((part, i) => {
                const shape = morphPart(part, morph);
                return <ellipse key={i} className={part.muscle ? `body-heat-${levels[part.muscle]}` : 'body-neutral'} cx={facing * shape.x * 100} cy={-part.y * stretch * 100} rx={shape.rx * 100} ry={part.ry * stretch * 100} />;
              })}
            </svg>
            <figcaption>{side}</figcaption>
          </figure>
        );
      })}
    </div>
  );
}

export function BodyView({ label, ...state }: RigState & { label: string }) {
  // Subscribing renders again on a theme change, and the effect below then re-reads the token colors.
  const theme = useThemeName();
  const host = useRef<HTMLDivElement>(null);
  const rig = useRef<Rig | null>(null);
  const drag = useRef<{ x: number; angle: number } | null>(null);
  const angle = useRef(0);
  const [flat, setFlat] = useState(() => !hasWebGL());
  const [ready, setReady] = useState(false);
  const [side, setSide] = useState('front');

  useEffect(() => {
    if (flat) return;
    let live = true;
    import('./rig')
      .then(({ createRig }) => {
        if (!live || !host.current) return;
        rig.current = createRig(host.current, () => setFlat(true));
        rig.current.turn(angle.current);
        setReady(true);
      })
      .catch(() => live && setFlat(true));
    return () => {
      live = false;
      rig.current?.dispose();
      rig.current = null;
      setReady(false);
    };
  }, [flat]);

  useEffect(() => {
    if (ready) rig.current?.update(state);
  });

  const turn = (next: number) => {
    angle.current = next;
    rig.current?.turn(next);
  };

  if (flat) {
    return (
      <div className="body-view">
        <p className="body-note">3D is not available here, so this is the flat view.</p>
        <Flat {...state} label={label} />
      </div>
    );
  }
  return (
    <div className="body-view" data-theme-name={theme}>
      <div
        ref={host}
        className="body-canvas"
        role="img"
        aria-label={`3D body. ${label}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, angle: angle.current };
          // A turned figure is neither side, so both choices work again.
          setSide('');
        }}
        onPointerMove={(e) => drag.current && turn(drag.current.angle + (e.clientX - drag.current.x) / 80)}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      />
      {!ready && <p className="body-note">Loading the 3D view.</p>}
      <SegmentedControl
        label="Facing"
        options={[{ value: 'front', label: 'Front' }, { value: 'back', label: 'Back' }]}
        value={side}
        onChange={(next) => {
          setSide(next);
          turn(next === 'back' ? Math.PI : 0);
        }}
      />
    </div>
  );
}
