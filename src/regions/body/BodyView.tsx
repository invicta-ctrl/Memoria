// The monthly shape on screen: the 3D figure where WebGL works, the still picture where it does not.
import { useEffect, useRef, useState } from 'react';
import { SegmentedControl } from '../../components';
import { useThemeName } from '../../core/theme';
import { hasWebGL } from '../../core/webgl';
import { Figure } from '../../figure/Figure';
import type { Rig, RigState } from './rig';

export function BodyView({ label, ...state }: RigState & { label: string }) {
  // Subscribing renders again on a theme change, and the effect below then re-reads the token colors.
  const theme = useThemeName();
  const host = useRef<HTMLDivElement>(null);
  const rig = useRef<Rig | null>(null);
  const drag = useRef<{ x: number; angle: number } | null>(null);
  const angle = useRef(0);
  const [flat, setFlat] = useState(() => !hasWebGL());
  // Nothing of the 3D is asked for until its place comes on screen.
  const [seen, setSeen] = useState(false);
  const [ready, setReady] = useState(false);
  const [side, setSide] = useState('front');

  useEffect(() => {
    if (flat || seen || !host.current) return;
    const watch = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) setSeen(true); });
    watch.observe(host.current);
    return () => watch.disconnect();
  }, [flat, seen]);

  useEffect(() => {
    if (flat || !seen) return;
    let live = true;
    import('./rig')
      .then(async ({ createRig }) => {
        if (!live || !host.current) return;
        const made = await createRig(host.current, () => setFlat(true));
        if (!live) return made.dispose();
        rig.current = made;
        made.turn(angle.current);
        setReady(true);
      })
      .catch(() => live && setFlat(true));
    return () => {
      live = false;
      rig.current?.dispose();
      rig.current = null;
      setReady(false);
    };
  }, [flat, seen]);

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
        <p className="body-note">3D is not available here, so this is a still picture.</p>
        <Figure view="front" alt="Still figure." />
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
        label="Turn"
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
