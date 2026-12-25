// Picks the drawing: 3D, loaded on demand, or the flat one when asked for or when 3D cannot run.
import { Component, lazy, Suspense, type ReactNode } from 'react';
import { useThemeName } from '../../core/theme';
import FlatGraph from './FlatGraph';
import type { Graph } from './model';

const Graph3D = lazy(() => import('./Graph3D'));

/** A failed download or a refused WebGL context must not take the list down with it. */
class Fallback extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    this.props.onFail();
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function GraphView({ flat, graph, label, onSelect, onFail }: { flat: boolean; graph: Graph; label: string; onSelect: (id: string) => void; onFail: () => void }) {
  // The 3D scene reads its colors when built, so a theme change builds it again.
  const theme = useThemeName();
  if (flat) return <FlatGraph graph={graph} label={label} onSelect={onSelect} />;
  return (
    <Fallback onFail={onFail}>
      <Suspense fallback={<p className="network-canvas network-note" role="status">Loading the 3D view.</p>}>
        <Graph3D key={theme} graph={graph} label={label} onSelect={onSelect} onFail={onFail} />
      </Suspense>
    </Fallback>
  );
}
