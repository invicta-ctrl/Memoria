// Where the avatar stands. A still picture is there at once; the 3D scene takes its place when it has loaded, and never
// does without WebGL.
import { useEffect, useRef, useState } from 'react';
import { DEFAULT_LOOK } from '../core/me';
import { href, navigate } from '../core/router';
import type { Look } from '../core/types';
import { hasWebGL } from '../core/webgl';
import poster from './art/avatar.webp';
import type { Stage } from './scene';
import './stage.css';

export function AvatarStage({ look = DEFAULT_LOOK, pieces = false }: { look?: Look; pieces?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const latest = useRef(look);
  latest.current = look;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let closed = false;
    const open = () => void import('./scene').then(({ createStage }) => {
      if (closed || !host.current || !hasWebGL()) return;
      stage.current = createStage(host.current, {
        look: latest.current,
        pieces,
        motion: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        onReady: () => setReady(true),
        onLost: () => { stage.current?.dispose(); stage.current = null; setReady(false); },
        onPick: (area) => navigate(href(area)),
      });
    }).catch(() => undefined);
    // After the words and cards are on screen.
    const timer = window.setTimeout(open, 60);
    return () => {
      closed = true;
      window.clearTimeout(timer);
      stage.current?.dispose();
      stage.current = null;
    };
  }, [pieces]);

  const { outfit, skin, hair, cloth } = look;
  useEffect(() => stage.current?.dress({ outfit, skin, hair, cloth }), [outfit, skin, hair, cloth]);

  // The picture shows the first look, so any other one waits for the scene.
  const usual = JSON.stringify([outfit, skin, hair, cloth]) === JSON.stringify([DEFAULT_LOOK.outfit, DEFAULT_LOOK.skin, DEFAULT_LOOK.hair, DEFAULT_LOOK.cloth]);
  return (
    <div className="avatar-stage" ref={host} data-ready={ready ? '' : undefined}>
      {(usual || !hasWebGL()) && <img src={poster} alt="" />}
    </div>
  );
}
