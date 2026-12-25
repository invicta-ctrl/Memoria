// The 2D floor: the same layout drawn on a canvas, seen from the front. Nothing moves.
import { pillarToken } from '../../core/rules';
import { readToken } from '../../core/theme';
import { positions, silhouette, type Dot, type Frame, type View } from './logic';

export function createFlat(host: HTMLElement): View {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);
  let frame: Frame | null = null;
  let dots: Dot[] = [];
  const dust = silhouette(700);

  const draw = () => {
    const context = canvas.getContext('2d');
    const { clientWidth: width, clientHeight: height } = host;
    if (!context || !frame || !width || !height) return;
    const ratio = Math.min(window.devicePixelRatio, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const scale = Math.min(width / 3.9, height / 2.8);
    const at = (x: number, y: number) => [width / 2 + x * scale, height / 2 - y * scale] as const;

    if (frame.layout === 'cortex') {
      context.fillStyle = readToken('--border');
      for (const [x, y] of dust) context.fillRect(...at(x, y), 1.5, 1.5);
    }

    const places = positions(frame.nodes, frame.layout);
    dots = frame.nodes.map((n) => {
      const [x, y] = places.get(n.id)!;
      const [px, py] = at(x, y);
      return { id: n.id, x: px, y: py };
    });
    const byId = new Map(dots.map((d) => [d.id, d]));
    context.strokeStyle = readToken('--hairline');
    context.lineWidth = 1;
    context.beginPath();
    for (const edge of frame.edges) {
      const a = byId.get(edge.source);
      const b = byId.get(edge.target);
      if (!a || !b) continue;
      context.moveTo(a.x, a.y);
      context.lineTo(b.x, b.y);
    }
    context.stroke();

    frame.nodes.forEach((node, i) => {
      const dot = dots[i]!;
      const selected = node.id === frame!.selected;
      context.globalAlpha = frame!.lit && !frame!.lit.has(node.id) && !selected ? 0.2 : 1;
      context.fillStyle = readToken(selected ? '--text' : pillarToken(node.pillar));
      context.beginPath();
      context.arc(dot.x, dot.y, selected ? 7 : node.kind === 'hub' ? 5 : 3.5, 0, Math.PI * 2);
      context.fill();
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
    dispose() {
      resize.disconnect();
      canvas.remove();
    },
  };
}
