// The 2D floor: the same places and states drawn on a canvas, seen from the front. Nothing moves.
import { pillarToken } from '../../core/rules';
import { readToken } from '../../core/theme';
import { AI_SHELL, dustPoints, HALO } from './brain';
import { dotShare, nearest, ownLines, positions, type Dot, type Frame, type Shown, type View } from './logic';

/** The shapes of the 3D brain: a disc, a disc in a ring, a hollow ring and a diamond. */
function mark(context: CanvasRenderingContext2D, x: number, y: number, r: number, shown: Shown) {
  const circle = (radius: number) => {
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
  };
  if (shown === 'settled') {
    circle(r);
    context.fill();
  } else if (shown === 'organising') {
    circle(r * 0.5);
    context.fill();
    context.lineWidth = r * 0.3;
    circle(r);
    context.stroke();
  } else if (shown === 'orphan') {
    context.lineWidth = r * 0.45;
    circle(r * 0.8);
    context.stroke();
  } else {
    context.beginPath();
    context.moveTo(x - r, y);
    context.lineTo(x, y - r);
    context.lineTo(x + r, y);
    context.lineTo(x, y + r);
    context.fill();
  }
}

export function createFlat(host: HTMLElement): View {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);
  let frame: Frame | null = null;
  let dots: Dot[] = [];
  const dust = dustPoints(700);

  const draw = () => {
    const context = canvas.getContext('2d');
    const { clientWidth: width, clientHeight: height } = host;
    if (!context || !frame || !width || !height) return;
    const ratio = Math.min(window.devicePixelRatio, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const { places } = frame;
    const shell = frame.nodes.some((node) => places.get(node.id)!.standing === 'ai') ? AI_SHELL : 1;
    const [across, up] = frame.layout === 'clusters' ? [1.95, 1.35] : [HALO[0] * shell, HALO[1] * shell];
    const scale = Math.min(width / (2 * across + 0.1), height / (2 * up + 0.1));
    const at = (x: number, y: number) => [width / 2 + x * scale, height / 2 - y * scale] as const;
    // Each token is read once a drawing, however many dots wear it.
    const read = new Map<`--${string}`, string>();
    const token = (name: `--${string}`) => read.get(name) ?? read.set(name, readToken(name)).get(name)!;

    if (frame.layout === 'cortex') {
      context.fillStyle = token('--border');
      for (const [x, y] of dust) context.fillRect(...at(x, y), 1, 1);
    }

    const points = positions(frame.nodes, frame.layout, places);
    dots = frame.nodes.map((n) => {
      const [x, y] = points.get(n.id)!;
      const [px, py] = at(x, y);
      return { id: n.id, x: px, y: py };
    });
    const byId = new Map(dots.map((d) => [d.id, d]));
    context.strokeStyle = token('--text');
    context.lineWidth = 1;
    context.globalAlpha = 0.7;
    context.beginPath();
    for (const edge of ownLines(frame.edges, frame.selected, frame.lit, frame.signal ?? null)) {
      const a = byId.get(edge.source);
      const b = byId.get(edge.target);
      if (!a || !b) continue;
      context.moveTo(a.x, a.y);
      context.lineTo(b.x, b.y);
    }
    context.stroke();

    // Smaller on a small drawing, where 170 pixels to a unit is what a wide window gives.
    const size = 4.5 * dotShare(frame.nodes.length) * Math.min(1, Math.max(0.65, scale / 170));
    frame.nodes.forEach((node, i) => {
      const dot = dots[i]!;
      const chosen = node.id === frame!.selected;
      const { standing } = places.get(node.id)!;
      // A live signal lights its records for a moment, still.
      const passing = frame!.signal?.has(node.id) ?? false;
      const unmatched = frame!.lit !== null && !frame!.lit.has(node.id) && !chosen && !passing;
      context.globalAlpha = unmatched ? 0.2 : 1;
      context.fillStyle = context.strokeStyle = token(passing ? '--accent' : chosen ? '--text' : standing === 'ai' ? '--ai-words' : standing === 'orphan' ? '--text-3' : pillarToken(node.pillar));
      mark(context, dot.x, dot.y, chosen || passing ? size * 1.8 : size, standing);
    });
    context.globalAlpha = 1;
  };

  const resize = new ResizeObserver(draw);
  resize.observe(host);

  return {
    set(next) {
      frame = next;
      draw();
    },
    turn() {},
    sway() {},
    dots: () => dots,
    pick: async (x, y) => nearest(dots, x, y),
    hover: (at, found) => {
      if (at) found?.(nearest(dots, at.x, at.y));
    },
    fly: () => false,
    dispose() {
      resize.disconnect();
      canvas.remove();
    },
  };
}
