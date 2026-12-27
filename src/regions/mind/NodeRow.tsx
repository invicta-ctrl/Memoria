// One node as a list row: the way into every node that does not need the canvas.
import { CircleIcon, BarbellIcon, HashIcon, CommentIcon, NotePencilIcon, CheckSquareIcon, UserIcon, NetworkIcon, CrosshairIcon, type IconType } from '../../components/icons';
import { GroupedRow, Pill } from '../../components';
import { PILLAR_LABELS, pillarToken } from '../../core/rules';
import type { MindNode, MindNodeKind, MindState } from '../../core/types';
import { recordHref } from './logic';

const KINDS: Record<MindNodeKind, [IconType, string]> = {
  hub: [CircleIcon, 'Region'],
  note: [NotePencilIcon, 'Note'],
  thought: [CommentIcon, 'Added thought'],
  workout: [BarbellIcon, 'Workout'],
  task: [CheckSquareIcon, 'Finished task'],
  tag: [HashIcon, 'Tag'],
  person: [UserIcon, 'Person'],
  topic: [NetworkIcon, 'Topic'],
  project: [CrosshairIcon, 'Project'],
};

export function NodeRow({ node, mind, onTag }: { node: MindNode; mind: MindState; onTag: (label: string) => void }) {
  const [Icon, kind] = KINDS[node.kind];
  const to = recordHref(node, mind);
  return (
    <GroupedRow
      leading={<span style={{ color: `var(${pillarToken(node.pillar)})` }}><Icon size={20} /></span>}
      title={node.label}
      subtitle={`${kind} · ${PILLAR_LABELS[node.pillar]}`}
      trailing={node.private ? <Pill>Private</Pill> : undefined}
      {...(to ? { href: to } : { onClick: () => onTag(node.label) })}
    />
  );
}
