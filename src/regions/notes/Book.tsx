// The open diary: one page with a fold across its middle, lying on the pages under it. The leaf follows the finger and
// is drawn by hand on every frame, outside React, so that a turn stays smooth on a phone.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type Ref } from 'react';
import { CaretDownIcon, CaretUpIcon } from '../../components/icons';
import { fromDayKey } from '../../core/dates';
import { href } from '../../core/router';
import type { Diary, Row, Spread } from './diary';
import { angleAt, curl, held, landsOver, movedAt, settle } from './turn';

/** The page's measures in pixels. They come from the text's size, so a person's larger text makes larger lines. */
export interface Paper { width: number; half: number; line: number; lines: number; edge: number; fold: number }

/** How much narrower the page is at its fold, where it bows away. */
const WAIST = 7;
const DAY = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const dayWords = (day: string): string => DAY.format(fromDayKey(day));
const CORNER = 16;

/** How far the page's side stands in, `at` pixels from the fold: it bows away at the fold, and its corners are round. */
function inset(at: number, half: number): number {
  const round = Math.max(0, at - (half - CORNER));
  return WAIST * (1 - at / half) ** 1.7 + CORNER - Math.sqrt(Math.max(0, CORNER ** 2 - round ** 2));
}

/** A half page's outline, or that of one strip of it. `from` and `to` are measured from the fold. */
function outline({ half, width }: Paper, from: number, to: number, up: boolean): string {
  const points = [from];
  while (points.at(-1)! < to) points.push(Math.min(to, points.at(-1)! + (points.at(-1)! < half - CORNER ? 12 : 1.5)));
  const at = (side: (x: number) => number) => points.map((p) => `${side(inset(Math.min(p, half), half)).toFixed(2)}px ${(up ? to - p : p - from).toFixed(2)}px`);
  return `polygon(${[...at((x) => x), ...at((x) => width - x).reverse()].join(',')})`;
}

function Line({ row }: { row: Row | undefined }) {
  if (!row || row.kind === 'gap') return null;
  if (row.kind === 'label') return <span className="diary-when num">{row.text}</span>;
  return <span className={row.aside ? 'diary-aside' : undefined}>{row.parts.map((part, i) => (part.mark ? <b key={i}>{part.text}</b> : part.text))}</span>;
}

/** What a half page is made of, from the fold outward: the fold's margin, its lines, and the edge with its words. */
function pieces(spread: Spread | null, up: boolean, paper: Paper): { height: number; what: ReactNode; kind: string }[] {
  const rows = spread ? (up ? spread.top : spread.bottom) : [];
  const lines = Array.from({ length: paper.lines }, (_, i) => ({ height: paper.line, kind: 'line', what: <Line row={rows[up ? paper.lines - 1 - i : i]} /> }));
  const edge = !spread ? null : up ? <strong>{dayWords(spread.day)}</strong> : <><span>{spread.blank ? 'Tap to write' : 'Tap to add more'}</span><span className="num">{spread.page + 1} / {spread.pages}</span></>;
  return [{ height: paper.fold, kind: 'fold', what: null }, ...lines, { height: paper.edge, kind: 'edge', what: edge }];
}

/** A half page lying still. */
function Half({ spread, up, paper, shade }: { spread: Spread | null; up: boolean; paper: Paper; shade: Ref<HTMLDivElement> }) {
  const all = pieces(spread, up, paper);
  return (
    <div className="diary-half" data-up={up || undefined} style={{ height: paper.half, clipPath: outline(paper, 0, paper.half, up) }}>
      {(up ? [...all].reverse() : all).map((piece, i) => <div key={i} className="diary-piece" data-kind={piece.kind} style={{ height: piece.height }}>{piece.what}</div>)}
      <div ref={shade} className="diary-shade" />
    </div>
  );
}

/** The leaf in the air: the earlier page's lower half on its front, the later page's upper half on its back. */
function Leaf({ earlier, later, paper, leaf }: { earlier: Spread | null; later: Spread | null; paper: Paper; leaf: Ref<HTMLDivElement> }) {
  const front = pieces(earlier, false, paper);
  const back = pieces(later, true, paper);
  let at = 0;
  return (
    <div ref={leaf} className="diary-leaf" style={{ top: paper.half }}>
      {front.map((piece, i) => {
        const from = at;
        at += piece.height;
        // Half a pixel of overlap, so that no light shows between two strips.
        const height = piece.height + (i < front.length - 1 ? 0.6 : 0);
        const side = (what: ReactNode, up: boolean) => (
          <div className="diary-side" data-up={up || undefined} style={{ clipPath: outline(paper, from, from + height, up), backgroundSize: `100% ${paper.half}px`, backgroundPosition: `0 ${up ? -(paper.half - from - height) : -from}px` }}>
            <div className="diary-piece" data-kind={piece.kind} style={{ height: piece.height, marginTop: up ? height - piece.height : undefined }}>{what}</div>
            <div className="diary-shade" /><div className="diary-shade" data-slope="" />
          </div>
        );
        return <div key={i} className="diary-strip" style={{ height }}>{side(piece.what, false)}{side(back[i]!.what, true)}</div>;
      })}
    </div>
  );
}

/** Where each note is on the page, each a link over its own lines. A single line is a part of what is before it. */
function Links({ spread, paper, onOpen }: { spread: Spread; paper: Paper; onOpen: (noteId: string) => void }) {
  const found: { noteId: string; top: number; height: number; label: string }[] = [];
  for (const up of [true, false]) {
    const base = up ? paper.edge : paper.half + paper.fold;
    let open: (typeof found)[number] | null = null;
    (up ? spread.top : spread.bottom).forEach((row, i) => {
      if (row.kind === 'gap') return;
      if (!open || open.noteId !== row.noteId) found.push((open = { noteId: row.noteId, top: base + i * paper.line, height: 0, label: '' }));
      open.height = base + (i + 1) * paper.line - open.top;
      if (!open.label) open.label = row.kind === 'label' ? row.text : 'earlier on';
    });
  }
  return (
    <>
      {found.map((one, i) => {
        const main = one.height >= 44 && found.findIndex((other) => other.noteId === one.noteId && other.height >= 44) === i;
        return <a key={`${one.noteId}-${i}`} className="diary-open" draggable={false} href={href('notes', one.noteId)} onClick={() => onOpen(one.noteId)} style={{ top: one.top, height: one.height }} {...(main ? { 'aria-label': `Open the note of ${one.label}` } : { tabIndex: -1, 'aria-hidden': true })} />;
      })}
    </>
  );
}

const wordsOf = (spread: Spread) => [...spread.top, ...spread.bottom].map((row) => (row.kind === 'gap' ? '\n' : row.kind === 'label' ? `${row.text}. ` : row.parts.map((p) => p.text).join(''))).join(' ');

interface Props {
  diary: Diary;
  spread: Spread;
  paper: Paper;
  /** The page that now lies open. */
  onTurned: (to: Spread) => void;
  onOpen: (noteId: string) => void;
  onWrite: () => void;
  /** A page to turn to, set from outside: a day picked in the week. */
  goTo: Spread | null;
}

interface Turn { earlier: Spread | null; later: Spread | null }
interface Hand { id: number; x: number; y: number; reach: number; base: number; sign: 1 | -1 | 0; sideways: boolean; trail: { at: number; angle: number }[] }

export function Book({ diary, spread, paper, onTurned, onOpen, onWrite, goTo }: Props) {
  const [turn, setTurn] = useState<Turn | null>(null);
  const book = useRef<HTMLDivElement>(null);
  const leaf = useRef<HTMLDivElement>(null);
  const upper = useRef<HTMLDivElement>(null);
  const lower = useRef<HTMLDivElement>(null);
  const now = useRef({ angle: 0, speed: 0, to: 0, frame: 0, last: 0, turn: null as Turn | null, drop: false });
  const hand = useRef<Hand | null>(null);
  const dragged = useRef(false);
  const shown = useRef(spread);
  shown.current = spread;
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const heights = useMemo(() => [paper.fold, ...Array<number>(paper.lines).fill(paper.line), paper.edge], [paper]);

  const draw = useCallback(() => {
    const { angle } = now.current;
    const strips = leaf.current?.children;
    if (!strips) return;
    const lies = curl(angle, heights);
    // How dark the paper is where two strips meet: both take the same there, so no step shows between them.
    const dim = (i: number) => (Math.sin(lies[Math.max(0, i - 1)]!.angle) + Math.sin(lies[Math.min(i, lies.length - 1)]!.angle)) / 2;
    lies.forEach((at, i) => {
      const strip = strips[i] as HTMLElement | undefined;
      if (!strip) return;
      strip.style.transform = `translate3d(0,${at.y.toFixed(2)}px,${at.z.toFixed(2)}px) rotateX(${at.angle.toFixed(4)}rad)`;
      // Only the side that faces the reader is drawn.
      const over = at.angle > Math.PI / 2;
      const front = strip.children[0] as HTMLElement;
      const back = strip.children[1] as HTMLElement;
      front.style.visibility = over ? 'hidden' : 'visible';
      back.style.visibility = over ? 'visible' : 'hidden';
      const side = over ? back : front;
      // One even shade, and over it the slope from the lighter end to the darker.
      const depth = over ? 0.3 : 0.5;
      const near = dim(i) * depth;
      const far = dim(i + 1) * depth;
      const even = Math.min(near, far);
      const slope = side.children[2] as HTMLElement;
      (side.children[1] as HTMLElement).style.opacity = even.toFixed(3);
      slope.style.opacity = ((Math.max(near, far) - even) / (1 - even)).toFixed(3);
      slope.style.transform = near > far === over ? 'scaleY(-1)' : 'none';
    });
    if (lower.current) lower.current.style.opacity = (Math.cos(angle / 2) ** 2).toFixed(3);
    if (upper.current) upper.current.style.opacity = (Math.max(0, -Math.cos(angle)) * Math.sin(angle) * 1.7).toFixed(3);
  }, [heights]);

  const stop = () => {
    cancelAnimationFrame(now.current.frame);
    now.current.frame = 0;
  };
  const rest = useCallback(() => {
    const { turn: t, angle } = now.current;
    stop();
    now.current.turn = null;
    now.current.speed = 0;
    setTurn(null);
    const lies = angle > Math.PI / 2 ? t?.later : t?.earlier;
    if (lies && lies.key !== shown.current.key) onTurned(lies);
  }, [onTurned]);
  const run = useCallback(() => {
    stop();
    now.current.last = 0;
    const tick = (time: number) => {
      const n = now.current;
      const next = settle(n.angle, n.speed, n.to, n.last ? (time - n.last) / 1000 : 1 / 60);
      n.last = time;
      n.angle = next.angle;
      n.speed = next.speed;
      draw();
      if (next.done) rest();
      else n.frame = requestAnimationFrame(tick);
    };
    now.current.frame = requestAnimationFrame(tick);
  }, [draw, rest]);

  const lift = (t: Turn, angle: number) => {
    now.current.turn = t;
    now.current.angle = angle;
    now.current.speed = 0;
    setTurn(t);
  };
  // The leaf is placed before it is first seen.
  useLayoutEffect(() => {
    if (turn) draw();
    for (const shade of [upper.current, lower.current]) if (!turn && shade) shade.style.opacity = '0';
  }, [turn, draw]);
  useEffect(() => stop, []);

  /** Turns one page over by itself, or lays it there at once for who wants less movement. */
  const turnTo = useCallback((to: Spread | null) => {
    if (!to || hand.current) return;
    // A page still in the air lands first, so quick presses never lose one.
    const flying = now.current.turn;
    let from = shown.current;
    if (flying) {
      from = (now.current.to > 1 ? flying.later : flying.earlier) ?? from;
      stop();
    }
    if (to.key === from.key) return;
    const ahead = to.day > from.day || (to.day === from.day && to.page > from.page);
    if (calm()) {
      now.current.turn = null;
      setTurn(null);
      return onTurned(to);
    }
    if (from.key !== shown.current.key) onTurned(from);
    lift(ahead ? { earlier: from, later: to } : { earlier: to, later: from }, ahead ? 0 : Math.PI);
    now.current.to = ahead ? Math.PI : 0;
    run();
  }, [onTurned, run]);
  const step = (ahead: boolean) => {
    const flying = now.current.turn;
    const from = (flying && (now.current.to > 1 ? flying.later : flying.earlier)) || shown.current;
    turnTo(ahead ? diary.later(from) : diary.earlier(from));
  };
  useEffect(() => {
    if (goTo) turnTo(goTo);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each page asked for
  }, [goTo]);

  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (hand.current || (event.pointerType === 'mouse' && event.button !== 0) || (event.target as Element).closest('button')) return;
    const box = book.current!.getBoundingClientRect();
    const n = now.current;
    const flying = n.turn !== null;
    const reach = Math.max(paper.half * 0.55, Math.abs(event.clientY - box.top - paper.half));
    // A leaf in the air is caught where it is.
    if (flying) stop();
    dragged.current = flying;
    hand.current = { id: event.pointerId, x: event.clientX, y: event.clientY, reach, base: flying ? movedAt(n.angle, reach) : 0, sign: flying ? 1 : 0, sideways: false, trail: [] };
    if (flying) event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const h = hand.current;
    if (!h || h.id !== event.pointerId) return;
    const dx = h.x - event.clientX;
    const dy = h.y - event.clientY;
    if (!h.sign) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 7) return;
      h.sideways = Math.abs(dx) > Math.abs(dy);
      const ahead = (h.sideways ? dx : dy) > 0;
      h.sign = ahead ? 1 : -1;
      h.x = event.clientX;
      h.y = event.clientY;
      h.base = ahead ? 0 : 2 * h.reach;
      dragged.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      const at = shown.current;
      if (!calm()) lift(ahead ? { earlier: at, later: diary.later(at) } : { earlier: diary.earlier(at), later: at }, ahead ? 0 : Math.PI);
      return;
    }
    const moved = h.sideways ? dx : dy;
    if (calm()) return;
    const n = now.current;
    const free = angleAt(h.base + moved, h.reach);
    n.angle = !n.turn?.later ? held(free) : !n.turn.earlier ? Math.PI - held(Math.PI - free) : free;
    h.trail.push({ at: event.timeStamp, angle: n.angle });
    if (h.trail.length > 6) h.trail.shift();
    if (!n.frame) n.frame = requestAnimationFrame(() => { n.frame = 0; draw(); });
  };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    const h = hand.current;
    if (!h || h.id !== event.pointerId) return;
    hand.current = null;
    if (!h.sign) return;
    // The press that ends a pull opens nothing. A later one from the keyboard does.
    window.setTimeout(() => { dragged.current = false; });
    if (calm()) {
      const moved = h.sideways ? h.x - event.clientX : h.y - event.clientY;
      if (Math.abs(moved) > 30) step(moved > 0);
      return;
    }
    const n = now.current;
    if (!n.turn) return;
    const first = h.trail.find((t) => event.timeStamp - t.at < 90);
    const last = h.trail.at(-1);
    n.speed = first && last && last.at > first.at ? Math.max(-14, Math.min(14, ((last.angle - first.angle) / (last.at - first.at)) * 1000)) : 0;
    const over = !n.turn.later ? false : !n.turn.earlier ? true : event.type === 'pointercancel' ? n.angle > Math.PI / 2 : landsOver(n.angle, n.speed);
    n.to = over ? Math.PI : 0;
    run();
  };
  const press = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const act = ({
      ArrowDown: () => step(true), ArrowRight: () => step(true), PageDown: () => step(true),
      ArrowUp: () => step(false), ArrowLeft: () => step(false), PageUp: () => step(false),
      Home: () => diary.days[0] && turnTo(diary.at(diary.days[0])), End: () => turnTo(diary.at(diary.newest, Infinity)),
    } as Record<string, () => void>)[event.key];
    if (!act) return;
    event.preventDefault();
    act();
  };

  const earlier = turn ? null : diary.earlier(spread);
  const later = turn ? null : diary.later(spread);
  const label = `${dayWords(spread.day)}, page ${spread.page + 1} of ${spread.pages}`;
  return (
    <div
      ref={book} className="diary-book" role="group" aria-label="Diary page" tabIndex={0}
      data-turning={turn ? '' : undefined} data-page={spread.key}
      style={{ width: paper.width, height: paper.half * 2, '--line': `${paper.line}px` } as React.CSSProperties}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={press}
      onClickCapture={(event) => { if (dragged.current) { event.preventDefault(); event.stopPropagation(); } dragged.current = false; }}
    >
      <p className="visually-hidden" role="status">{label}</p>
      <div className="diary-under" aria-hidden="true" />
      <div className="diary-pages" aria-hidden="true" key={calm() ? spread.key : 'pages'}>
        <Half up paper={paper} spread={turn ? turn.earlier : spread} shade={upper} />
        <Half up={false} paper={paper} spread={turn ? turn.later : spread} shade={lower} />
        {turn && <Leaf {...turn} paper={paper} leaf={leaf} />}
      </div>
      <p className="visually-hidden">{spread.blank ? 'Nothing is written on this page yet.' : wordsOf(spread)}</p>
      {!turn && (spread.blank
        ? <button type="button" className="diary-open diary-write" onClick={onWrite} aria-label="Write on today’s page" style={{ top: paper.edge, height: paper.half * 2 - paper.edge * 2 }}><span>Nothing here yet today</span></button>
        : <Links spread={spread} paper={paper} onOpen={onOpen} />)}
      <button type="button" className="diary-step" data-up="" aria-label="Earlier page" disabled={!turn && !earlier} onClick={() => step(false)}><CaretUpIcon size={20} /></button>
      <button type="button" className="diary-step" aria-label="Later page" disabled={!turn && !later} onClick={() => step(true)}><CaretDownIcon size={20} /></button>
    </div>
  );
}
