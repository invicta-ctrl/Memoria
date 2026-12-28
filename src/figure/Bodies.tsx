// The body in motion on a card: the still pictures first, then the 3D body in their place once it has loaded. Without
// 3D, or before it comes, the pictures say the same.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useThemeName } from '../core/theme';
import type { MuscleGroup } from '../core/types';
import { hasQuickWebGL } from '../core/webgl';
import { Figure } from './Figure';
import type { Lit } from './layers';
import type { Moving } from './moving';
import runDark from './still/run-dark.webp?no-inline';
import runLight from './still/run-light.webp?no-inline';
import './figure.css';

interface Props {
  /** Front and back side by side, or one body running. */
  motion: 'pair' | 'run';
  lit?: Lit;
  /** The one description of the whole picture. */
  alt: string;
  /** A tag that stands beside a muscle and stays with it. */
  chip?: { muscle: MuscleGroup; text: string } | undefined;
  paused?: boolean;
}

export function Bodies({ motion, lit = {}, alt, chip, paused = false }: Props) {
  const theme = useThemeName();
  const host = useRef<HTMLDivElement>(null);
  const tag = useRef<HTMLSpanElement>(null);
  const pointed = useRef<MuscleGroup | undefined>(undefined);
  const [body, setBody] = useState<Moving | null>(null);
  pointed.current = chip?.muscle;

  useEffect(() => {
    const box = host.current;
    if (!box || !hasQuickWebGL()) return;
    let live = true;
    let shown: Moving | null = null;
    // Nothing of the 3D is asked for until its card comes on screen.
    const watch = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      watch.disconnect();
      import('./moving').then(({ moving }) => moving()).then((made) => {
        if (!live) return;
        shown = made;
        made.show(box, motion, (find) => {
          const spot = pointed.current && find(pointed.current);
          const label = tag.current;
          if (!spot || !label) return;
          // Beside the muscle, on the side with room for the words, and never past the card's edge.
          const wide = label.offsetWidth;
          const left = Math.min(Math.max(spot.x + 18, 8), box.clientWidth - wide - 8);
          const top = spot.y - label.offsetHeight - 14;
          label.style.transform = `translate(${left}px, ${top}px)`;
          label.style.setProperty('--dot-x', `${spot.x - left}px`);
          label.style.setProperty('--dot-y', `${spot.y - top}px`);
        });
        setBody(made);
      }).catch(() => { /* The pictures stay. */ });
    });
    watch.observe(box);
    return () => {
      live = false;
      watch.disconnect();
      shown?.show(null, motion);
      setBody(null);
    };
  }, [motion]);

  const strengths = JSON.stringify(lit);
  useEffect(() => { body?.light(JSON.parse(strengths) as Lit); }, [body, strengths]);
  useEffect(() => { body?.recolour(); }, [body, theme]);
  useEffect(() => { body?.play(!paused); }, [body, paused]);

  return (
    <div ref={host} className="bodies" data-motion={motion} role="img" aria-label={alt}>
      <div className="bodies-still" aria-hidden>
        {motion === 'run'
          ? <img src={theme === 'light' ? runLight : runDark} alt="" width={760} height={980} decoding="async" />
          : <><Figure view="front" lit={lit} alt="" /><Figure view="back" lit={lit} alt="" /></>}
      </div>
      {motion === 'pair' && <span ref={tag} className="bodies-chip" data-on={chip ? '' : undefined} style={{ '--dot-x': '50%' } as CSSProperties} aria-hidden>{chip?.text}</span>}
    </div>
  );
}
