// The object of the journey: a small brain of nodes linked to a PC and a cloud, or the PC, the cloud and this device.
// It leans towards a pointer, gives under a drag, springs back, and sends a ring out when tapped. Screen readers skip
// it, and with reduced motion it stands still.
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import './constellation.css';

type Point = [number, number];
interface Props {
  /** 'brain' is the welcome. 'pair' waits for the PC, 'linked' has this device in step. */
  show: 'brain' | 'pair' | 'linked';
  device?: 'pc' | 'phone' | 'tablet';
}

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** How far the object is pushed, eased towards where it is wanted a frame at a time, and idle once there. */
function useSpring() {
  const [at, setAt] = useState<Point>([0, 0]);
  const state = useRef({ at: [0, 0] as Point, speed: [0, 0] as Point, to: [0, 0] as Point, frame: 0 });
  useEffect(() => () => cancelAnimationFrame(state.current.frame), []);
  const tick = () => {
    const s = state.current;
    s.speed = s.speed.map((v, i) => v * 0.6 + (s.to[i]! - s.at[i]!) * 0.1) as Point;
    s.at = s.at.map((p, i) => p + s.speed[i]!) as Point;
    const settled = s.at.every((p, i) => Math.abs(p - s.to[i]!) < 0.05 && Math.abs(s.speed[i]!) < 0.05);
    if (settled) s.at = [...s.to];
    setAt(s.at);
    s.frame = settled ? 0 : requestAnimationFrame(tick);
  };
  const push = (to: Point) => {
    state.current.to = to;
    if (!state.current.frame) state.current.frame = requestAnimationFrame(tick);
  };
  return [at, push] as const;
}

/** A side view of a brain as nodes: where each sits from the middle, and which are joined. */
const NODES: Point[] = [[-50, 2], [-40, -24], [-14, -38], [18, -36], [42, -20], [52, 6], [34, 24], [8, 22], [-4, 40], [-28, 20], [-18, -10], [16, -8]];
const EDGES: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [7, 9], [9, 0], [1, 10], [2, 10], [10, 11], [3, 11], [4, 11], [5, 11], [7, 11], [9, 10], [0, 10], [6, 11]];
/** The outline around them, with its stem, from the same middle. */
const FOLDS = 'M-60 0C-62-20-48-34-34-36C-30-48-10-52 2-46C14-54 36-48 40-38C56-36 66-20 60-6C68 8 58 26 44 28C40 36 26 38 18 33Q10 36 6 37L8 52H-9L-11 34C-24 38-40 34-42 24C-56 22-64 12-60 0Z';
/** The one orange node, and the middle of the ring. */
const CORE = 11;

const d = (from: Point, to: Point, bend: number) => `M${from[0]} ${from[1]}Q${(from[0] + to[0]) / 2} ${(from[1] + to[1]) / 2 + bend} ${to[0]} ${to[1]}`;

const Monitor = () => <path d="M-17 -13h34a2 2 0 0 1 2 2v19a2 2 0 0 1-2 2h-34a2 2 0 0 1-2-2v-19a2 2 0 0 1 2-2zM-5 10v5M5 10v5M-10 15h20" />;
const Cloud = () => <path d="M-13 11a9 9 0 0 1-1-18a13 13 0 0 1 25-3a10.5 10.5 0 0 1 2 21z" />;
const Handheld = ({ tablet }: { tablet: boolean }) => (tablet
  ? <path d="M-13 -18h26a3 3 0 0 1 3 3v30a3 3 0 0 1-3 3h-26a3 3 0 0 1-3-3v-30a3 3 0 0 1 3-3zM-3 13h6" />
  : <path d="M-8 -18h16a3 3 0 0 1 3 3v30a3 3 0 0 1-3 3h-16a3 3 0 0 1-3-3v-30a3 3 0 0 1 3-3zM-3 13h6" />);

export function Constellation({ show, device = 'phone' }: Props) {
  const [[x, y], push] = useSpring();
  const [taps, setTaps] = useState(0);
  const drag = useRef<{ from: Point; moved: boolean } | null>(null);
  const shift = ([px, py]: Point, depth: number): Point => [px + x * depth, py + y * depth];

  const move = (event: PointerEvent<SVGSVGElement>) => {
    if (still()) return;
    const held = drag.current;
    if (held) {
      const [dx, dy] = [event.clientX - held.from[0], event.clientY - held.from[1]];
      if (Math.hypot(dx, dy) > 6) held.moved = true;
      // The further it is pulled, the less it gives.
      const give = 1 / (1 + Math.hypot(dx, dy) / 90);
      push([dx * give, dy * give]);
    } else if (event.pointerType === 'mouse') {
      const box = event.currentTarget.getBoundingClientRect();
      push([(event.clientX - box.x - box.width / 2) / 16, (event.clientY - box.y - box.height / 2) / 16]);
    }
  };
  const release = (tapped: boolean) => {
    if (tapped && drag.current && !drag.current.moved) setTaps((n) => n + 1);
    drag.current = null;
    push([0, 0]);
  };

  const brain = show === 'brain';
  const middle = shift([160, brain ? 132 : 62], brain ? 0.55 : 0.8);
  const pc = shift(brain ? [46, 196] : [50, 152], brain ? 0.25 : 0.4);
  const cloud = brain ? shift([272, 46], 0.3) : middle;
  const here = shift([270, 152], 1);
  const nodes = NODES.map(([nx, ny], i): Point => [middle[0] + nx + x * (i % 3) * 0.18, middle[1] + ny + y * (i % 3) * 0.18]);
  const links = brain
    ? [{ path: d(nodes[9]!, pc, 26), live: true }, { path: d(nodes[4]!, cloud, -26), live: true }]
    : [{ path: d(pc, cloud, -34), live: true }, { path: d(cloud, here, -34), live: show === 'linked' }];
  const tile = (at: Point, icon: ReactNode, { on = true, accent = false } = {}) => (
    <g className="cn-tile" data-on={on ? '' : undefined} data-accent={accent ? '' : undefined} transform={`translate(${at[0]} ${at[1]})`}>
      <circle r={30} />
      <g className="cn-icon">{icon}</g>
    </g>
  );

  return (
    <svg
      className="constellation"
      data-show={show}
      viewBox="0 0 320 232"
      aria-hidden="true"
      focusable="false"
      onPointerDown={(event) => { drag.current = { from: [event.clientX, event.clientY], moved: false }; event.currentTarget.setPointerCapture(event.pointerId); }}
      onPointerMove={move}
      onPointerUp={() => release(true)}
      onPointerCancel={() => release(false)}
      onPointerLeave={() => { if (!drag.current) push([0, 0]); }}
    >
      <circle className="cn-halo" cx={middle[0]} cy={middle[1]} r={brain ? 74 : 46} />
      <circle className="cn-ring" key={taps} data-tapped={taps ? '' : undefined} cx={middle[0]} cy={middle[1]} r={brain ? 74 : 46} />
      {links.map((link, i) => (
        <g key={i}>
          <path className="cn-link" data-off={link.live ? undefined : ''} d={link.path} />
          {link.live && <path className="cn-run" d={link.path} pathLength={100} />}
        </g>
      ))}
      {brain && (
        <g className="cn-brain">
          <path d={FOLDS} transform={`translate(${middle[0]} ${middle[1]})`} />
          {EDGES.map(([a, b]) => <line key={`${a}-${b}`} x1={nodes[a]![0]} y1={nodes[a]![1]} x2={nodes[b]![0]} y2={nodes[b]![1]} />)}
          {nodes.map(([nx, ny], i) => <circle key={i} className={i === CORE ? 'cn-core' : undefined} cx={nx} cy={ny} r={i === CORE ? 7 : 4} />)}
        </g>
      )}
      {tile(pc, <Monitor />)}
      {tile(cloud, <Cloud />, { accent: !brain })}
      {!brain && tile(here, device === 'pc' ? <Monitor /> : <Handheld tablet={device === 'tablet'} />, { on: show === 'linked' })}
    </svg>
  );
}
