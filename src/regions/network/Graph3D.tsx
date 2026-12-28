// The 3D web. Only this module imports the 3D libraries, and it is only ever loaded with import().
// Positions are fixed by buildGraph, so the force engine never moves anything.
import { useEffect, useMemo, useRef, useState } from 'react';
import ForceGraph3D, { type ForceGraphMethods } from 'react-force-graph-3d';
import { BufferAttribute, BufferGeometry, Color, Line, LineBasicMaterial, LineDashedMaterial, Mesh, MeshBasicMaterial, SphereGeometry, SRGBColorSpace } from 'three';
import SpriteText from 'three-spritetext';
import { ringToken } from '../../core/rules';
import { readToken, tokenRgb } from '../../core/theme';
import { cameraFor, dotSize, isFriction, LABEL_SIZE, labelDrop, type Graph, type GraphLink, type GraphNode } from './model';

const color = (token: `--${string}`) => {
  const { r, g, b } = tokenRgb(token);
  return new Color().setRGB(r, g, b, SRGBColorSpace);
};

function drawNode(object: object) {
  const node = object as GraphNode;
  const size = dotSize(node.ring);
  const sphere = new Mesh(new SphereGeometry(size, 16, 12), new MeshBasicMaterial({ color: color(ringToken(node.ring)) }));
  const text = new SpriteText(node.short, LABEL_SIZE, readToken('--text'));
  text.fontFace = readToken('--font');
  text.position.set(0, (node.above ? 1 : -1) * labelDrop(node.ring), 0);
  sphere.add(text);
  return sphere;
}

function drawLink(object: object) {
  const link = object as GraphLink;
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(6), 3));
  if (link.ring === 'other') return new Line(geometry, new LineBasicMaterial({ color: color('--text-3'), transparent: true, opacity: 0.45 }));
  const tone = color(ringToken(link.ring));
  return new Line(geometry, isFriction(link.ring) ? new LineDashedMaterial({ color: tone, dashSize: 8, gapSize: 6 }) : new LineBasicMaterial({ color: tone, transparent: true, opacity: 0.6 }));
}

type Point = { x: number; y: number; z: number };

function placeLink(object: unknown, { start, end }: { start: Point; end: Point }) {
  const line = object as Line;
  const position = line.geometry.getAttribute('position') as BufferAttribute;
  position.setXYZ(0, start.x, start.y, start.z);
  position.setXYZ(1, end.x, end.y, end.z);
  position.needsUpdate = true;
  line.geometry.computeBoundingSphere();
  // Dashes are measured along the line, so they are worked out again once its ends are known.
  if (line.material instanceof LineDashedMaterial) line.computeLineDistances();
  // The library hides a new link until it places it, and leaves showing it to us when we return true.
  line.visible = true;
  return true;
}

// The accessors stay the same functions between renders. A new one makes the library rebuild every
// object at the center, and with no engine running nothing would move them back.
const noTooltip = () => '';

export default function Graph3D({ graph, label, onSelect, onFail }: { graph: Graph; label: string; onSelect: (id: string) => void; onFail: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const methods = useRef<ForceGraphMethods | undefined>(undefined);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  // Fresh objects each time: the graph library writes into them. y is flipped to match the flat view.
  const graphData = useMemo(() => ({
    nodes: graph.nodes.map((n) => ({ ...n, y: -n.y, fx: n.x, fy: -n.y, fz: n.z })),
    links: graph.links.map((l) => ({ ...l })),
  }), [graph]);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setSize({ width: element.clientWidth, height: element.clientHeight }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const ready = size !== null;
  useEffect(() => {
    const fg = methods.current;
    if (!ready || !fg) return;
    const canvas = fg.renderer().domElement;
    canvas.addEventListener('webglcontextlost', onFail);
    return () => {
      canvas.removeEventListener('webglcontextlost', onFail);
      // Browsers allow few live contexts, so a removed graph gives its one back.
      queueMicrotask(() => {
        if (canvas.isConnected) return;
        fg.renderer().forceContextLoss();
        fg.renderer().dispose();
      });
    };
  }, [ready, onFail]);

  // The library draws every frame for as long as it lives, so it is paused while nobody can see it. The
  // observer reports once on starting, which also pauses a map that opens below the fold.
  useEffect(() => {
    const element = host.current;
    const fg = methods.current;
    if (!ready || !element || !fg) return;
    let onScreen = true;
    const update = () => (onScreen && !document.hidden ? fg.resumeAnimation() : fg.pauseAnimation());
    const observer = new IntersectionObserver((entries) => {
      onScreen = entries.at(-1)!.isIntersecting;
      update();
    });
    observer.observe(element);
    document.addEventListener('visibilitychange', update);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, [ready]);

  useEffect(() => {
    if (!size) return;
    const { position, target } = cameraFor(size.width / size.height);
    methods.current?.cameraPosition(position, target);
  }, [size]);

  return (
    <div ref={host} className="network-canvas" role="img" aria-label={label}>
      {size && (
        <ForceGraph3D
          ref={methods}
          width={size.width}
          height={size.height}
          graphData={graphData}
          // See-through, so the card's glass shows behind it. No colour: eight digits, the last two of them the alpha.
          backgroundColor={`#${color('--surface-1').getHexString()}00`}
          controlType="orbit"
          showNavInfo={false}
          enableNodeDrag={false}
          warmupTicks={0}
          cooldownTicks={0}
          nodeLabel={noTooltip}
          nodeThreeObject={drawNode}
          linkThreeObject={drawLink}
          linkPositionUpdate={placeLink}
          onNodeClick={(node) => onSelect(String(node.id))}
        />
      )}
    </div>
  );
}
