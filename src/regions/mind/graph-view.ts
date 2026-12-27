// The linked-notes graph on a 2D canvas: drawing, camera and pointer input. It asks for frames only while something moves.
import { pillarToken } from '../../core/rules';
import { readToken } from '../../core/theme';
import { PILLARS, type MindEdge, type MindNode, type Pillar } from '../../core/types';
import { createSim, linkCounts, neighbours, nodeRadius, type Point, type Sim } from './graph-layout';

export interface GraphFrame {
  nodes: MindNode[];
  edges: MindEdge[]; // already filtered to what should show
  lit: Set<string> | null;
  selected: string | null;
  still: boolean; // reduced motion
  onePan: boolean; // one finger pans (full screen, or a mouse always)
  fixed?: boolean; // a small map that only takes presses: no pan, drag or zoom, and the page scrolls over it
  ghosts?: { source: string; target: string }[]; // suggestions, drawn dashed: no part of the layout or any count
}

export interface GraphView {
  set(frame: GraphFrame): void;
  zoom(factor: number): void;
  fit(ids?: Set<string>): void;
  /** Where the user has zoomed and moved the view to, or null while it fits itself. */
  camera(): Camera | null;
  /** Puts the view back where the user had it. */
  look(camera: Camera): void;
  /** CSS pixels from the host's corner, for tests. */
  dots(): { id: string; x: number; y: number }[];
  dispose(): void;
}

/** The graph point at the middle of the view, and pixels per graph unit. */
export interface Camera { x: number; y: number; k: number }
export interface Size { width: number; height: number }
export interface Dot extends Point { id: string; r: number }
/** `y` is the label's place below its dot, and `above` its place over it. */
export interface Label { id: string; rank: number; x: number; y: number; above: number; width: number; height: number }

const MOVE_MS = 220;
const SLOP = 8; // a press that travels further is not a selection
const HIT = 12; // px, so the target is at least 24 px across at any zoom
const PAD = 32;
const MAX_FIT = 2;
const TOP_LABELS = 8;
const LABEL = 20;
const LINE = 15; // a label's height, px
const CELL = 64; // px, the squares that labels and dots are filed under to find what is near

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const toScreen = (camera: Camera, size: Size, p: Point): Point => ({
  x: (p.x - camera.x) * camera.k + size.width / 2,
  y: (p.y - camera.y) * camera.k + size.height / 2,
});

export const toGraph = (camera: Camera, size: Size, p: Point): Point => ({
  x: (p.x - size.width / 2) / camera.k + camera.x,
  y: (p.y - size.height / 2) / camera.k + camera.y,
});

/** Zooms so the graph point under `at` stays under it. */
export function zoomAt(camera: Camera, size: Size, at: Point, factor: number, min: number, max: number): Camera {
  const k = clamp(camera.k * factor, min, max);
  const held = toGraph(camera, size, at);
  return { x: held.x - (at.x - size.width / 2) / k, y: held.y - (at.y - size.height / 2) / k, k };
}

/** The camera that shows every point. */
export function fitCamera(points: Point[], size: Size): Camera {
  if (!points.length) return { x: 0, y: 0, k: 1 };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = Math.min(MAX_FIT, Math.max(1, size.width - PAD * 2) / (right - left || 1), Math.max(1, size.height - PAD * 2) / (bottom - top || 1));
  return { x: (left + right) / 2, y: (top + bottom) / 2, k };
}

/** Moves the camera back until at least one node is well inside the view, so the graph is never lost. */
export function clampCamera(camera: Camera, size: Size, points: Iterable<Point>): Camera {
  if (!size.width || !size.height) return camera;
  const halfWidth = size.width / 2 - Math.min(PAD, size.width / 4);
  const halfHeight = size.height / 2 - Math.min(PAD, size.height / 4);
  const over = (d: number, half: number) => Math.sign(d) * Math.max(0, Math.abs(d) - half);
  let best: Point | null = null;
  let least = Infinity;
  for (const p of points) {
    const x = over((p.x - camera.x) * camera.k, halfWidth);
    const y = over((p.y - camera.y) * camera.k, halfHeight);
    const distance = x * x + y * y;
    if (distance < least) {
      least = distance;
      best = { x, y };
    }
    if (!distance) break;
  }
  return best && least ? { x: camera.x + best.x / camera.k, y: camera.y + best.y / camera.k, k: camera.k } : camera;
}

/** Where each label goes, highest rank first: below its dot, else above it, else nowhere. None covers a label already taken or another dot. */
export function placeLabels(labels: Label[], dots: Dot[]): Map<string, number> {
  const taken = squares<Point & { width: number; height: number }>();
  const near = squares<Dot>();
  for (const d of dots) near.add(d, d.x - d.r, d.y - d.r, d.x + d.r, d.y + d.r);
  const out = new Map<string, number>();
  for (const { id, x, y, above, width, height } of [...labels].sort((a, b) => b.rank - a.rank)) {
    const free = (top: number) =>
      !taken.some(x, top, x + width, top + height, (t) => x < t.x + t.width && t.x < x + width && top < t.y + t.height && t.y < top + height) &&
      !near.some(x, top, x + width, top + height, (d) => d.id !== id && Math.hypot(d.x - clamp(d.x, x, x + width), d.y - clamp(d.y, top, top + height)) < d.r);
    const top = [y, above].find(free);
    if (top === undefined) continue;
    taken.add({ x, y: top, width, height }, x, top, x + width, top + height);
    out.set(id, top);
  }
  return out;
}

/** Things filed by the squares their box covers. */
function squares<T>() {
  const kept = new Map<string, T[]>();
  const keys = (left: number, top: number, right: number, bottom: number) => {
    const out: string[] = [];
    for (let x = Math.floor(left / CELL); x <= Math.floor(right / CELL); x += 1) {
      for (let y = Math.floor(top / CELL); y <= Math.floor(bottom / CELL); y += 1) out.push(`${x},${y}`);
    }
    return out;
  };
  return {
    add(item: T, left: number, top: number, right: number, bottom: number) {
      for (const key of keys(left, top, right, bottom)) {
        const list = kept.get(key);
        if (list) list.push(item);
        else kept.set(key, [item]);
      }
    },
    some: (left: number, top: number, right: number, bottom: number, test: (item: T) => boolean) => keys(left, top, right, bottom).some((key) => kept.get(key)?.some(test)),
  };
}

// Never more than the layout's own size times the zoom, so dots keep apart; slower past 1 so they do not balloon.
const radius = (links: number, k: number) => Math.max(2, nodeRadius(links) * Math.min(k, Math.sqrt(k)));

/** About 20 characters, cut at the end of a word where one is near. The selected node's row has the whole title. */
export function short(label: string): string {
  if (label.length <= LABEL) return label;
  const cut = label.slice(0, LABEL);
  const space = cut.lastIndexOf(' ');
  return `${(space > LABEL / 2 ? cut.slice(0, space) : cut).replace(/[\s,.;:]+$/, '')}…`;
}

function readColors() {
  return {
    pillar: Object.fromEntries(PILLARS.map((p) => [p, readToken(pillarToken(p))])) as Record<Pillar, string>,
    text: readToken('--text'),
    soft: readToken('--text-2'),
    line: readToken('--line-strong'),
    back: readToken('--surface-1'),
    font: readToken('--font'),
  };
}

interface Press {
  start: Point;
  moved: boolean;
  node: string | null;
  offset: Point; // from the pointer to the node's centre, in graph units
}

/** `known` holds where nodes were, and takes where they are when the view is disposed. */
export function createGraph(host: HTMLElement, onSelect: (id: string | null) => void, known = new Map<string, Point>(), onArranging: (arranging: boolean) => void = () => {}): GraphView {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;cursor:grab';
  host.append(canvas);

  let frame: GraphFrame | null = null;
  let colors: ReturnType<typeof readColors> | null = null;
  let sim: Sim | null = null;
  let key = '';
  let links = new Map<string, number>();
  let top = new Set<string>();
  let camera: Camera = { x: 0, y: 0, k: 1 };
  // What the camera keeps in view while the layout moves or the box resizes, until the user moves it.
  let follow: 'all' | Set<string> | null = 'all';
  let move: { from: Camera; to: Camera | null; start: number } | null = null; // null `to` means `follow`
  let settling = false;
  let arranging = false; // a large graph whose places are not worked out yet
  let hovered: string | null = null;
  const pointers = new Map<number, Point>();
  let press: Press | null = null;
  let dragged: string | null = null;
  let request = 0;
  let disposed = false;
  let onScreen = true;

  const size = (): Size => ({ width: host.clientWidth, height: host.clientHeight });
  const visible = () => onScreen && !document.hidden;
  const points = () => (frame && sim ? frame.nodes.flatMap((n) => sim!.points.get(n.id) ?? []) : []);

  const fitted = (): Camera => {
    const wanted = follow instanceof Set ? [...follow].flatMap((id) => sim?.points.get(id) ?? []) : [];
    return fitCamera(wanted.length ? wanted : points(), size());
  };
  const limits = () => {
    const { k } = fitCamera(points(), size());
    return [k * 0.5, Math.max(4, k * 6)] as const;
  };
  const keep = (next: Camera) => clampCamera(next, size(), points());

  const run = () => {
    if (disposed || !visible()) return;
    request ||= requestAnimationFrame(tick);
  };

  const tick = () => {
    request = 0;
    if (settling) {
      settling = sim!.tick();
      tell();
    }
    if (move) {
      const share = Math.min(1, (performance.now() - move.start) / MOVE_MS);
      const ease = 1 - (1 - share) ** 3;
      const { from } = move;
      const to = move.to ?? fitted();
      camera = { x: from.x + (to.x - from.x) * ease, y: from.y + (to.y - from.y) * ease, k: from.k + (to.k - from.k) * ease };
      if (share === 1) move = null;
    } else if (follow) camera = fitted();
    // Under reduced motion a large graph is drawn once it has come to rest.
    if (!(frame?.still && settling)) draw();
    if (settling || move) run();
  };

  /** Keeps the dots' places. A large graph left while still finding them keeps none, so it starts over. */
  const remember = () => {
    if (!sim || (sim.large && settling)) return;
    for (const [id, p] of sim.points) known.set(id, { ...p });
  };

  const tell = () => {
    if (arranging !== sim!.arranging()) onArranging((arranging = !arranging));
  };

  const draw = () => {
    const context = canvas.getContext('2d');
    const view = size();
    if (!context || !frame || !sim || !colors || !view.width || !view.height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(view.width * ratio);
    const height = Math.round(view.height * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, view.width, view.height);
    if (arranging) return;

    const { nodes, edges, lit, selected } = frame;
    const focus = hovered ?? selected;
    const near = focus ? neighbours(edges, focus) : null;
    const strong = (id: string) => id === selected || (near ? near.has(id) : !lit || lit.has(id));
    const at = new Map(nodes.flatMap((n) => (sim!.points.has(n.id) ? [[n.id, toScreen(camera, view, sim!.points.get(n.id)!)] as const] : [])));

    // A line with both ends past one side of the view crosses none of it.
    const unseen = (a: Point, b: Point) => (a.x < 0 && b.x < 0) || (a.y < 0 && b.y < 0) || (a.x > view.width && b.x > view.width) || (a.y > view.height && b.y > view.height);
    const inView = (p: Point, r: number) => p.x > -r && p.y > -r && p.x < view.width + r && p.y < view.height + r;

    context.lineWidth = 1;
    const stroke = (color: string, alpha: number, wanted: (e: MindEdge) => boolean) => {
      context.globalAlpha = alpha;
      context.strokeStyle = color;
      context.beginPath();
      for (const edge of edges) {
        const a = at.get(edge.source);
        const b = at.get(edge.target);
        if (!a || !b || !wanted(edge) || unseen(a, b)) continue;
        context.moveTo(a.x, a.y);
        context.lineTo(b.x, b.y);
      }
      context.stroke();
    };
    const inFocus = (e: MindEdge) => (focus ? e.source === focus || e.target === focus : !!lit && lit.has(e.source) && lit.has(e.target));
    const dimming = !!focus || !!lit;
    stroke(colors.line, dimming ? 0.25 : 1, (e) => !inFocus(e));
    if (dimming) stroke(colors.soft, 0.7, inFocus);
    if (frame.ghosts?.length) {
      context.globalAlpha = dimming ? 0.25 : 0.7;
      context.strokeStyle = colors.soft;
      context.setLineDash([4, 4]);
      context.beginPath();
      for (const { source, target } of frame.ghosts) {
        const a = at.get(source);
        const b = at.get(target);
        if (!a || !b || unseen(a, b)) continue;
        context.moveTo(a.x, a.y);
        context.lineTo(b.x, b.y);
      }
      context.stroke();
      context.setLineDash([]);
    }

    for (const node of nodes) {
      const p = at.get(node.id);
      if (!p) continue;
      const r = radius(links.get(node.id) ?? 0, camera.k);
      if (!inView(p, r + 4)) continue;
      context.globalAlpha = strong(node.id) ? 1 : 0.18;
      context.fillStyle = colors.pillar[node.pillar];
      context.beginPath();
      context.arc(p.x, p.y, r, 0, Math.PI * 2);
      context.fill();
      if (node.id === selected) {
        context.strokeStyle = colors.text;
        context.lineWidth = 2;
        context.beginPath();
        context.arc(p.x, p.y, r + 3, 0, Math.PI * 2);
        context.stroke();
      }
    }

    context.font = `500 12px ${colors.font}`;
    context.textAlign = 'center';
    context.textBaseline = 'top';
    // The quieter labels fade in as the view zooms past the fitted size.
    const fade = clamp((camera.k / fitCamera(points(), view).k - 1.15) / 0.5, 0, 1);
    const wanted: (Label & { text: string; alpha: number; forced: boolean; cx: number })[] = [];
    for (const node of nodes) {
      const p = at.get(node.id);
      if (!p || !strong(node.id) || p.x < 0 || p.y < 0 || p.x > view.width || p.y > view.height) continue;
      const count = links.get(node.id) ?? 0;
      const tier = node.id === selected ? 4 : node.id === hovered ? 3 : near?.has(node.id) || lit?.has(node.id) ? 2 : top.has(node.id) ? 1 : 0;
      const alpha = tier ? 1 : fade;
      if (alpha < 0.05) continue;
      const text = short(node.label);
      const wide = context.measureText(text).width;
      const r = radius(count, camera.k);
      wanted.push({ id: node.id, rank: tier * 1e6 + count, x: p.x - wide / 2, y: p.y + r + 4, above: p.y - r - 4 - LINE, width: wide, height: LINE, text, alpha, forced: tier > 0, cx: p.x });
    }
    // A label reaches a little past the view, so dots just outside it still count.
    const chosen = placeLabels(wanted, nodes.flatMap((n) => {
      const p = at.get(n.id);
      return p && inView(p, CELL * 3) ? [{ id: n.id, ...p, r: radius(links.get(n.id) ?? 0, camera.k) }] : [];
    }));
    context.lineWidth = 3;
    context.lineJoin = 'round';
    context.strokeStyle = colors.back;
    for (const label of wanted) {
      const top = chosen.get(label.id);
      if (top === undefined) continue;
      context.globalAlpha = label.alpha;
      context.fillStyle = label.forced ? colors.text : colors.soft;
      context.strokeText(label.text, label.cx, top);
      context.fillText(label.text, label.cx, top);
    }
    context.globalAlpha = 1;
  };

  /** Sends the camera somewhere: a short move, or at once under reduced motion. `to` null means what is followed. */
  const travel = (to: Camera | null) => {
    if (!frame || frame.still) {
      move = null;
      camera = to ?? fitted();
    } else move = { from: camera, to, start: performance.now() };
    run();
  };

  /** The user takes the camera over. */
  const take = (next: Camera) => {
    follow = null;
    move = null;
    camera = keep(next);
  };

  const wake = () => {
    if (frame?.still) return;
    settling = true;
  };

  const release = () => {
    if (!dragged) return;
    sim?.pin(dragged, null);
    dragged = null;
    if (frame?.still && !sim?.large) sim?.settle();
    else settling = true;
    run();
  };

  const where = (e: { clientX: number; clientY: number }): Point => {
    const box = host.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };

  const nodeAt = (at: Point): string | null => {
    if (arranging) return null;
    let found: string | null = null;
    let best = Infinity;
    const view = size();
    for (const node of frame?.nodes ?? []) {
      const p = sim?.points.get(node.id);
      if (!p) continue;
      const screen = toScreen(camera, view, p);
      const distance = Math.hypot(screen.x - at.x, screen.y - at.y);
      if (distance <= Math.max(HIT, radius(links.get(node.id) ?? 0, camera.k) + 4) && distance < best) {
        best = distance;
        found = node.id;
      }
    }
    return found;
  };

  const hover = (id: string | null) => {
    canvas.style.cursor = id ? 'pointer' : frame?.fixed ? 'default' : 'grab';
    if (id === hovered) return;
    hovered = id;
    run();
  };

  const canPan = (e: PointerEvent) => !frame?.fixed && (e.pointerType === 'mouse' || !!frame?.onePan);

  const down = (e: PointerEvent) => {
    if (e.button > 0 || pointers.size > 1) return;
    const at = where(e);
    pointers.set(e.pointerId, at);
    canvas.setPointerCapture(e.pointerId);
    if (pointers.size > 1) {
      release();
      press = null;
      return;
    }
    const node = nodeAt(at);
    const held = node ? sim!.points.get(node)! : null;
    const under = toGraph(camera, size(), at);
    press = { start: at, moved: false, node, offset: held ? { x: held.x - under.x, y: held.y - under.y } : { x: 0, y: 0 } };
  };

  const drag = (e: PointerEvent) => {
    const at = where(e);
    const last = pointers.get(e.pointerId);
    if (!last) {
      if (e.pointerType === 'mouse') hover(nodeAt(at));
      return;
    }
    const view = size();
    if (pointers.size === 2 && !frame?.fixed) {
      // Two fingers: zoom about their midpoint and carry the view along with it.
      const other = [...pointers].find(([id]) => id !== e.pointerId)![1];
      const before = { x: (last.x + other.x) / 2, y: (last.y + other.y) / 2 };
      const after = { x: (at.x + other.x) / 2, y: (at.y + other.y) / 2 };
      const apart = Math.hypot(last.x - other.x, last.y - other.y);
      const factor = apart ? Math.hypot(at.x - other.x, at.y - other.y) / apart : 1;
      pointers.set(e.pointerId, at);
      const next = zoomAt(camera, view, before, factor || 1, ...limits());
      take({ x: next.x - (after.x - before.x) / next.k, y: next.y - (after.y - before.y) / next.k, k: next.k });
      run();
      return;
    }
    pointers.set(e.pointerId, at);
    if (!press) return;
    let from = last;
    if (!press.moved) {
      if (Math.hypot(at.x - press.start.x, at.y - press.start.y) <= SLOP) {
        pointers.set(e.pointerId, last);
        return;
      }
      press.moved = true;
      from = press.start;
    }
    if (!canPan(e)) return;
    canvas.style.cursor = 'grabbing';
    if (press.node && sim) {
      follow = null;
      move = null;
      dragged = press.node;
      const under = toGraph(camera, view, at);
      sim.pin(dragged, { x: under.x + press.offset.x, y: under.y + press.offset.y });
      wake();
    } else take({ x: camera.x - (at.x - from.x) / camera.k, y: camera.y - (at.y - from.y) / camera.k, k: camera.k });
    run();
  };

  const lift = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size) {
      // The finger left over carries on panning, and can no longer select.
      const [rest] = pointers.values();
      press = { start: rest!, moved: true, node: null, offset: { x: 0, y: 0 } };
      return;
    }
    if (e.type === 'pointerup' && press && !press.moved) onSelect(press.node);
    press = null;
    release();
    canvas.style.cursor = frame?.fixed ? 'default' : 'grab';
  };

  const leave = () => hover(null);

  const wheel = (e: WheelEvent) => {
    if (frame?.fixed) return;
    e.preventDefault();
    // A trackpad pinch arrives as a ctrl wheel with small steps, and a line-mode wheel counts lines.
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    take(zoomAt(camera, size(), where(e), Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0015)), ...limits()));
    run();
  };

  // `pan-y` alone still lets two fingers scroll the page; they belong to the map.
  const touch = (e: TouchEvent) => {
    if (!frame?.fixed && e.touches.length > 1 && e.cancelable) e.preventDefault();
  };

  const listeners = [
    ['pointerdown', down],
    ['pointermove', drag],
    ['pointerup', lift],
    ['pointercancel', lift],
    ['pointerleave', leave],
    ['wheel', wheel],
    ['touchmove', touch],
  ] as [string, EventListener][];
  for (const [type, listener] of listeners) canvas.addEventListener(type, listener, { passive: false });

  // Nothing is drawn while nobody can see the graph.
  const show = () => {
    if (visible()) return run();
    cancelAnimationFrame(request);
    request = 0;
  };
  const watch = new IntersectionObserver((entries) => {
    onScreen = entries.at(-1)!.isIntersecting;
    show();
  });
  watch.observe(host);
  document.addEventListener('visibilitychange', show);
  const resize = new ResizeObserver(() => {
    camera = follow ? fitted() : keep(camera);
    // Drawn at once: a new backing size clears the canvas, which would blink until the next frame.
    if (visible()) draw();
  });
  resize.observe(host);

  return {
    set(next) {
      // React can still call a view in the commit that disposed it.
      if (disposed) return;
      frame = next;
      colors = readColors();
      canvas.style.touchAction = next.fixed ? 'auto' : next.onePan ? 'none' : 'pan-y';
      if (next.fixed) canvas.style.cursor = 'default';
      const wanted = `${next.nodes.map((n) => n.id).join(' ')}|${next.edges.map((e) => e.id).join(' ')}`;
      if (wanted !== key) {
        key = wanted;
        remember();
        sim = createSim(next.nodes, next.edges, known.size ? new Map(known) : undefined, host.clientWidth / host.clientHeight || 1);
        dragged = null;
        if (press) press.node = null;
        links = linkCounts(next.edges);
        top = new Set([...links].sort((a, b) => b[1] - a[1]).slice(0, TOP_LABELS).map(([id]) => id));
        if (hovered && !next.nodes.some((n) => n.id === hovered)) hovered = null;
        settling = true;
      }
      if (next.still) {
        // A large graph is never run to rest in one go: the ticks do it, undrawn.
        if (settling && !sim!.large) {
          sim!.settle();
          settling = false;
        }
        move = null;
      }
      tell();
      camera = follow && !move ? fitted() : keep(camera);
      // Under reduced motion the dots already in place show while the few new ones find theirs.
      if (next.still && settling) draw();
      run();
    },
    zoom(factor) {
      if (disposed) return;
      const { width, height } = size();
      follow = null;
      const base = move?.to ?? camera;
      travel(keep(zoomAt(base, { width, height }, { x: width / 2, y: height / 2 }, factor, ...limits())));
    },
    fit(ids) {
      if (disposed) return;
      follow = ids?.size ? new Set(ids) : 'all';
      travel(null);
    },
    camera: () => (follow ? null : move?.to ?? camera),
    look(next) {
      if (disposed) return;
      follow = null;
      move = null;
      camera = keep(next);
      run();
    },
    dots() {
      if (arranging) return [];
      const view = size();
      return (frame?.nodes ?? []).flatMap((n) => {
        const p = sim?.points.get(n.id);
        return p ? [{ id: n.id, ...toScreen(camera, view, p) }] : [];
      });
    },
    dispose() {
      disposed = true;
      // Hidden nodes come back where they were, also on the next visit.
      remember();
      cancelAnimationFrame(request);
      request = 0;
      resize.disconnect();
      watch.disconnect();
      document.removeEventListener('visibilitychange', show);
      for (const [type, listener] of listeners) canvas.removeEventListener(type, listener);
      canvas.remove();
    },
  };
}
