// The open diary: a full ruled book page hinged at its left spine that turns horizontally left-to-right
// (rotateY), following the finger outside React on GPU-composited transform/opacity for 60/120 fps smoothness.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type Ref } from 'react';
import { CaretLeftIcon, CaretRightIcon } from '../../components/icons';
import { fromDayKey } from '../../core/dates';
import { href } from '../../core/router';
import type { Diary, Row, Spread } from './diary';
import { angleAt, held, landsOver, movedAt, settle } from './turn';

/** The page's measures in pixels. They come from the text's size, so a person's larger text makes larger lines. */
export interface Paper { width: number; half: number; line: number; lines: number; edge: number; fold: number }

const DAY = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const dayWords = (day: string): string => DAY.format(fromDayKey(day));

function Line({ row }: { row: Row | undefined }) {
  if (!row || row.kind === 'gap') return null;
  if (row.kind === 'label') return <span className="diary-when num">{row.text}</span>;
  return <span className={row.aside ? 'diary-aside' : undefined}>{row.parts.map((part, i) => (part.mark ? <b key={i}>{part.text}</b> : part.text))}</span>;
}

/** One full diary sheet: date header, ruled lines spanning top-to-bottom seamlessly, and footer edge. */
function Sheet({ spread, paper, shade }: { spread: Spread | null; paper: Paper; shade?: Ref<HTMLDivElement> }) {
  const rows = spread ? [...spread.top, ...spread.bottom] : [];
  const totalLines = paper.lines * 2;
  return (
    <div className="diary-sheet" style={{ height: paper.half * 2 }}>
      <div className="diary-piece" data-kind="edge" data-up="" style={{ height: paper.edge }}>
        {spread ? <strong>{dayWords(spread.day)}</strong> : null}
      </div>
      <div className="diary-lines" style={{ height: totalLines * paper.line }}>
        {Array.from({ length: totalLines }, (_, i) => (
          <div key={i} className="diary-piece" data-kind="line" style={{ height: paper.line }}>
            <Line row={rows[i]} />
          </div>
        ))}
      </div>
      <div className="diary-piece" data-kind="edge" style={{ height: paper.edge }}>
        {spread ? <><span>{spread.blank ? 'Tap to write' : 'Tap to add more'}</span><span className="num">{spread.page + 1} / {spread.pages}</span></> : null}
      </div>
      {shade && <div ref={shade} className="diary-shade" />}
    </div>
  );
}

/** Where each note sits on the full page, each a tap link over its own lines. */
function Links({ spread, paper, onOpen }: { spread: Spread; paper: Paper; onOpen: (noteId: string) => void }) {
  const found: { noteId: string; top: number; height: number; label: string }[] = [];
  const rows = [...spread.top, ...spread.bottom];
  let open: (typeof found)[number] | null = null;
  rows.forEach((row, i) => {
    if (row.kind === 'gap') return;
    const top = paper.edge + i * paper.line;
    if (!open || open.noteId !== row.noteId) found.push((open = { noteId: row.noteId, top, height: 0, label: '' }));
    open.height = paper.edge + (i + 1) * paper.line - open.top;
    if (!open.label) open.label = row.kind === 'label' ? row.text : 'earlier on';
  });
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

/** `angle` = 0 -> leaf (`front`) sits flat on the book; `angle` = PI -> leaf has turned left revealing `back`. */
interface Turn { front: Spread | null; back: Spread | null }
interface Hand { id: number; x: number; reach: number; base: number; sign: 1 | -1 | 0; trail: { at: number; angle: number }[] }

export function Book({ diary, spread, paper, onTurned, onOpen, onWrite, goTo }: Props) {
  const [turn, setTurn] = useState<Turn | null>(null);
  const book = useRef<HTMLDivElement>(null);
  const leaf = useRef<HTMLDivElement>(null);
  const leafShade = useRef<HTMLDivElement>(null);
  const baseShade = useRef<HTMLDivElement>(null);
  const now = useRef({ angle: 0, speed: 0, to: 0, frame: 0, last: 0, turn: null as Turn | null });
  const hand = useRef<Hand | null>(null);
  const dragged = useRef(false);
  const shown = useRef(spread);
  shown.current = spread;
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const draw = useCallback(() => {
    const { angle } = now.current;
    const el = leaf.current;
    if (!el) return;
    // Horizontal left-to-right book turn hinged at the left spine: 0 -> flat, PI -> swung open to the left (-180deg).
    // backface-visibility: hidden already culls the turning sheet cleanly at 90deg (PI/2).
    const deg = -(angle * 180) / Math.PI;
    el.style.transform = `rotateY(${deg.toFixed(2)}deg)`;
    const t = Math.sin(angle);
    if (leafShade.current) leafShade.current.style.opacity = (t * 0.34).toFixed(3);
    if (baseShade.current) baseShade.current.style.opacity = (Math.cos(angle / 2) ** 2 * 0.42).toFixed(3);
  }, []);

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
    const lies = angle > Math.PI / 2 ? t?.back : t?.front;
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

  useLayoutEffect(() => {
    if (turn) draw();
    else if (baseShade.current) baseShade.current.style.opacity = '0';
  }, [turn, draw]);
  useEffect(() => stop, []);

  /** Turns horizontally left-to-right (or swaps immediately when prefers-reduced-motion is set). */
  const turnTo = useCallback((to: Spread | null) => {
    if (!to || hand.current) return;
    const flying = now.current.turn;
    let from = shown.current;
    if (flying) {
      from = (now.current.to > 1 ? flying.back : flying.front) ?? from;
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
    lift(ahead ? { front: from, back: to } : { front: to, back: from }, ahead ? 0 : Math.PI);
    now.current.to = ahead ? Math.PI : 0;
    run();
  }, [onTurned, run]);

  const step = (ahead: boolean) => {
    const flying = now.current.turn;
    const from = (flying && (now.current.to > 1 ? flying.back : flying.front)) || shown.current;
    turnTo(ahead ? diary.later(from) : diary.earlier(from));
  };

  useEffect(() => {
    if (goTo) turnTo(goTo);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each page asked for
  }, [goTo]);

  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (hand.current || (event.pointerType === 'mouse' && event.button !== 0) || (event.target as Element).closest('button')) return;
    const n = now.current;
    const flying = n.turn !== null;
    const reach = Math.max(120, paper.width * 0.72);
    if (flying) stop();
    dragged.current = flying;
    hand.current = { id: event.pointerId, x: event.clientX, reach, base: flying ? movedAt(n.angle, reach) : 0, sign: flying ? 1 : 0, trail: [] };
    if (flying) event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const h = hand.current;
    if (!h || h.id !== event.pointerId) return;
    const dx = h.x - event.clientX; // pull left (dx > 0) turns to later page; pull right (dx < 0) turns back
    if (!h.sign) {
      if (Math.abs(dx) < 8) return;
      const ahead = dx > 0;
      h.sign = ahead ? 1 : -1;
      h.x = event.clientX;
      h.base = ahead ? 0 : 2 * h.reach;
      dragged.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      const at = shown.current;
      if (!calm()) lift(ahead ? { front: at, back: diary.later(at) } : { front: diary.earlier(at), back: at }, ahead ? 0 : Math.PI);
      return;
    }
    if (calm()) return;
    const n = now.current;
    const free = angleAt(h.base + dx, h.reach);
    n.angle = !n.turn?.back ? held(free) : !n.turn.front ? Math.PI - held(Math.PI - free) : free;
    h.trail.push({ at: event.timeStamp, angle: n.angle });
    if (h.trail.length > 6) h.trail.shift();
    if (!n.frame) n.frame = requestAnimationFrame(() => { n.frame = 0; draw(); });
  };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    const h = hand.current;
    if (!h || h.id !== event.pointerId) return;
    hand.current = null;
    if (!h.sign) return;
    window.setTimeout(() => { dragged.current = false; });
    if (calm()) {
      const dx = h.x - event.clientX;
      if (Math.abs(dx) > 30) step(dx > 0);
      return;
    }
    const n = now.current;
    if (!n.turn) return;
    const first = h.trail.find((t) => event.timeStamp - t.at < 90);
    const last = h.trail.at(-1);
    n.speed = first && last && last.at > first.at ? Math.max(-14, Math.min(14, ((last.angle - first.angle) / (last.at - first.at)) * 1000)) : 0;
    const over = !n.turn.back ? false : !n.turn.front ? true : event.type === 'pointercancel' ? n.angle > Math.PI / 2 : landsOver(n.angle, n.speed);
    n.to = over ? Math.PI : 0;
    run();
  };
  const press = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const act = ({
      ArrowRight: () => step(true), ArrowDown: () => step(true), PageDown: () => step(true),
      ArrowLeft: () => step(false), ArrowUp: () => step(false), PageUp: () => step(false),
      Home: () => diary.days[0] && turnTo(diary.at(diary.days[0])), End: () => turnTo(diary.at(diary.newest, Infinity)),
    } as Record<string, () => void>)[event.key];
    if (!act) return;
    event.preventDefault();
    act();
  };

  const earlier = turn ? null : diary.earlier(spread);
  const later = turn ? null : diary.later(spread);
  const label = `${dayWords(spread.day)}, page ${spread.page + 1} of ${spread.pages}`;
  const fullHeight = paper.half * 2;
  return (
    <div
      ref={book} className="diary-book" role="group" aria-label="Diary page" tabIndex={0}
      data-turning={turn ? '' : undefined} data-page={spread.key}
      style={{ width: paper.width, height: fullHeight, '--line': `${paper.line}px` } as React.CSSProperties}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={press}
      onClickCapture={(event) => { if (dragged.current) { event.preventDefault(); event.stopPropagation(); } dragged.current = false; }}
    >
      <p className="visually-hidden" role="status">{label}</p>
      <div className="diary-under" aria-hidden="true" />
      <div className="diary-pages" aria-hidden="true" key={calm() ? spread.key : 'pages'}>
        {/* Base sheet underneath: revealed as the upper leaf swings left */}
        <Sheet spread={turn ? turn.back : spread} paper={paper} shade={baseShade} />
        {turn && (
          <div ref={leaf} className="diary-leaf diary-leaf-book">
            <Sheet spread={turn.front} paper={paper} shade={leafShade} />
          </div>
        )}
      </div>
      <p className="visually-hidden">{spread.blank ? 'Nothing is written on this page yet.' : wordsOf(spread)}</p>
      {!turn && (spread.blank
        ? <button type="button" className="diary-open diary-write" onClick={onWrite} aria-label="Write on today’s page" style={{ top: paper.edge, height: fullHeight - paper.edge * 2 }}><span>Nothing here yet today</span></button>
        : <Links spread={spread} paper={paper} onOpen={onOpen} />)}
      <button type="button" className="diary-step" data-prev="" aria-label="Earlier page" disabled={!turn && !earlier} onClick={() => step(false)}><CaretLeftIcon size={20} /></button>
      <button type="button" className="diary-step" data-next="" aria-label="Later page" disabled={!turn && !later} onClick={() => step(true)}><CaretRightIcon size={20} /></button>
    </div>
  );
}
