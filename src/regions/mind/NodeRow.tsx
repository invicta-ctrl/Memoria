// One node as a list row: the way into every node that does not need the canvas.
import { Circle, Dumbbell, Hash, MessageSquarePlus, NotebookPen, SquareCheck, User, type LucideIcon } from 'lucide-react';
import { GroupedRow, Pill } from '../../components';
import { PILLAR_LABELS, pillarToken } from '../../core/rules';
import type { MindNode, MindNodeKind, MindState } from '../../core/types';
import { recordHref } from './logic';

const KINDS: Record<MindNodeKind, [LucideIcon, string]> = {
  hub: [Circle, 'Region'],
  note: [NotebookPen, 'Note'],
  thought: [MessageSquarePlus, 'Added thought'],
  workout: [Dumbbell, 'Workout'],
  task: [SquareCheck, 'Finished task'],
  tag: [Hash, 'Tag'],
  person: [User, 'Person'],
};

export function NodeRow({ node, mind, onTag }: { node: MindNode; mind: MindState; onTag: (label: string) => void }) {
  const [Icon, kind] = KINDS[node.kind];
  const to = recordHref(node, mind);
  return (
    <GroupedRow
      leading={<Icon aria-hidden size={20} strokeWidth={1.5} color={`var(${pillarToken(node.pillar)})`} />}
      title={node.label}
      subtitle={`${kind} · ${PILLAR_LABELS[node.pillar]}`}
      trailing={node.private ? <Pill>Private</Pill> : undefined}
      {...(to ? { href: to } : { onClick: () => onTag(node.label) })}
    />
  );
}
