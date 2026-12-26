// The figure that moves. The still picture shows at once, framed like the 3D body that takes its place, and stays
// when that cannot be drawn: no WebGL, no file, a lost context, or a browser asked to save data.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { SegmentedControl } from '../components';
import { PauseIcon, PlayIcon, TurnLeftIcon, TurnRightIcon } from '../components/icons';
import { useThemeName } from '../core/theme';
import { hasWebGL } from '../core/webgl';
import { layers, SIZE, type Lit, type View } from './layers';
import type { Live } from './live';
import { MOTIONS, stillFrame, type MotionId, type Prop } from './motions';
import './figure.css';

interface Props {
  motion: MotionId;
  props: Prop[];
  lit: Lit;
  /** The side asked for; null after it has been turned elsewhere. */
  view: View | null;
  onView: (view: View | null) => void;
  /** The one description of the whole picture. */
  alt: string;
  /** A row that stands under the figure. */
  children?: ReactNode;
}

const savesData = () => (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;

export function LiveFigure({ motion, props, lit, view, onView, alt, children }: Props) {
  const theme = useThemeName();
  const canvas = useRef<HTMLDivElement>(null);
  const safe = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState<Live | null>(null);
  // Nothing moves by itself for a person who asked for less motion.
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [moves, setMoves] = useState(false);
  const told = useRef(onView);
  told.current = onView;

  useEffect(() => {
    if (savesData() || !hasWebGL()) return;
    let made: Live | undefined;
    let gone = false;
    const end = () => {
      gone = true;
      made?.dispose();
      made = undefined;
    };
    import('./live')
      .then(({ createLive }) => createLive(canvas.current!, safe.current!, {
        onLost: () => {
          end();
          setLive(null);
        },
        onSide: (side) => told.current(side),
      }))
      .then((next) => {
        if (gone) return next.dispose();
        made = next;
        setLive(next);
      })
      // Offline with nothing saved, or a file that cannot be read: the still picture stays.
      .catch(() => undefined);
    return end;
  }, []);

  // Before paint, so the picture gives way to a drawn body. The order matters: the side and whether it plays first.
  useLayoutEffect(() => live?.play(playing), [live, playing]);
  useLayoutEffect(() => { if (view) live?.face(view); }, [live, view]);
  const state = JSON.stringify({ motion, props, lit });
  useLayoutEffect(() => { if (live) setMoves(live.show(JSON.parse(state) as Parameters<Live['show']>[0])); }, [live, state]);
  useEffect(() => live?.recolour(), [live, theme]);

  const { rows, cols, mid } = stillFrame(MOTIONS[motion].frame);

  return (
    <div className="live" data-live={live ? motion : undefined} data-playing={live && moves && playing ? true : undefined} data-under={children ? true : undefined}>
      <div className="live-picture" role="img" aria-label={alt}>
        <div className="live-safe" ref={safe} style={{ '--rows': rows, '--cols': cols, '--mid': mid } as CSSProperties}>
          {!live && layers(theme, view ?? 'front', lit).map(({ part, src, opacity }) => (
            <img key={part} src={src} alt="" width={SIZE.width} height={SIZE.height} decoding="async" data-part={part} style={{ opacity }} />
          ))}
        </div>
        <div className="live-canvas" ref={canvas} />
      </div>
      <div className="live-controls">
        {/* Their places are kept before the body is there, so that nothing moves when it arrives. */}
        <div className="live-buttons" style={live ? undefined : { visibility: 'hidden' }}>
          <button type="button" className="round" aria-label="Turn left" onClick={() => live?.turnBy(-Math.PI / 4)}><TurnLeftIcon size={20} /></button>
          {(!live || moves) && <button type="button" className="round" aria-label={playing ? 'Pause the motion' : 'Play the motion'} onClick={() => setPlaying(!playing)}>{playing ? <PauseIcon size={20} /> : <PlayIcon size={20} filled />}</button>}
          <button type="button" className="round" aria-label="Turn right" onClick={() => live?.turnBy(Math.PI / 4)}><TurnRightIcon size={20} /></button>
        </div>
        {/* Neither side is marked once it has been turned elsewhere, so that either can be asked for. */}
        <SegmentedControl label="Side" options={[{ value: 'front', label: 'Front' }, { value: 'back', label: 'Back' }]} value={view ?? ''} onChange={(side) => side && onView(side)} />
      </div>
      {children && <div className="live-under">{children}</div>}
    </div>
  );
}
