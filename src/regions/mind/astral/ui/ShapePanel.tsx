import { useEffect, useRef, type ReactNode } from 'react';
import type { Graph } from '../data/graph';
import type { ClusterBy } from '../layout/clusters';
import type { LayoutKind } from '../layout/layouts';
import type { Scene } from '../scene/Scene';
import { Icon } from './icons';

export type Shape = 'planet' | 'spiral' | 'tree';
export type Arrangement = 'timeline' | 'areas' | 'branches' | 'clusters';
interface Choice<T> { id: T; name: string; about: string; layout: LayoutKind }
export const arrangements = (by: ClusterBy): Choice<Arrangement>[] => [
  { id: 'timeline', name: 'Timeline', about: 'Months across, groups down.', layout: 'timeline' },
  { id: 'areas', name: 'Areas', about: 'One area for each group, as large as its share of the notes.', layout: 'areas' },
  { id: 'branches', name: 'Branches', about: 'Groups branch out from the middle. Click a name to go to one branch.', layout: 'branches' },
  { id: 'clusters', name: 'Clusters', about: 'Notes that share a month, a group or an author, together. More notes, a larger round.', layout: `clusters-${by}` },
];
export const SHAPES: Choice<Shape>[] = [
  { id: 'planet', name: 'Planet', about: 'Each group is a land on one globe.', layout: 'planet' },
  { id: 'spiral', name: 'Time spiral', about: 'Oldest notes at the foot, newest at the top.', layout: 'spiral' },
  { id: 'tree', name: 'Tree', about: 'Groups are limbs, notes are leaves.', layout: 'tree' },
];
const BY: { id: ClusterBy; name: string }[] = [{ id: 'month', name: 'Month' }, { id: 'group', name: 'Group' }, { id: 'author', name: 'Author' }];

export function ClusterChoice({ by, onBy }: { by: ClusterBy; onBy: (by: ClusterBy) => void }) {
  return (
    <div className="segments" role="group" aria-label="Clusters by">
      {BY.map((b) => <button key={b.id} aria-pressed={by === b.id} onClick={() => onBy(b.id)}>{b.name}</button>)}
    </div>
  );
}

interface Props<T extends string> {
  title: string;
  choices: Choice<T>[];
  chosen: T;
  scene: Scene | null;
  graph: Graph;

  onChoose: (s: T) => void;

  onClose: () => void;
  children?: ReactNode;
}

function Tile({ scene, graph, id }: { scene: Scene | null; graph: Graph; id: LayoutKind }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (scene && canvas.current) scene.preview(id, canvas.current);
  }, [scene, graph, id]);
  return <canvas ref={canvas} width={300} height={194} aria-hidden="true" />;
}

export function ShapePanel<T extends string>({ title, choices, chosen, scene, graph, onChoose, onClose, children }: Props<T>) {
  return (
    <aside className="panel glass" aria-labelledby="shape-title">
      <div className="panel-head">
        <h2 id="shape-title">{title}</h2>
        <button className="icon-button" onClick={onClose} aria-label="Close shape panel">
          <Icon name="close" />
        </button>
      </div>
      <p className="meta">{choices.find((s) => s.id === chosen)!.about}</p>
      <div className="tiles">
        {choices.map((s) => (
          <button key={s.id} className="tile" aria-pressed={chosen === s.id} onClick={() => onChoose(s.id)}>
            <Tile scene={scene} graph={graph} id={s.layout} />
            <span>{s.name}</span>
          </button>
        ))}
      </div>
      {children}
    </aside>
  );
}
