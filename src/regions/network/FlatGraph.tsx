// The flat view: plain SVG, so it works without WebGL. The list below the graph is the keyboard path.
import { ringToken } from '../../core/rules';
import { isFriction, LEVELS, radiusOf, type Graph } from './model';

export default function FlatGraph({ graph, label, onSelect }: { graph: Graph; label: string; onSelect: (id: string) => void }) {
  const at = new Map(graph.nodes.map((n) => [n.id, n]));
  return (
    <svg className="network-flat" viewBox="-220 -220 440 440" role="img" aria-label={label}>
      {LEVELS.map((level) => <circle key={level} className="network-orbit" r={radiusOf(level)} />)}
      {graph.links.map(({ source, target, ring }) => {
        const a = at.get(source);
        const b = at.get(target);
        if (!a || !b) return null;
        const friction = ring !== 'other' && isFriction(ring);
        return <line key={`${source}-${target}`} className={ring === 'other' ? 'network-link' : friction ? 'network-spoke network-friction' : 'network-spoke'} style={ring === 'other' ? undefined : { stroke: `var(${ringToken(ring)})` }} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
      })}
      {graph.nodes.map((node) => (
        <g key={node.id} className="network-node" data-person={node.id} transform={`translate(${node.x} ${node.y})`} onClick={() => onSelect(node.id)}>
          <circle className="network-hit" r={28} />
          <circle r={node.ring === 'self' ? 14 : 9} style={{ fill: `var(${ringToken(node.ring)})` }} />
          <text y={node.ring === 'self' ? 30 : 24}>{node.short}</text>
        </g>
      ))}
    </svg>
  );
}
