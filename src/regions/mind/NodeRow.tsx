// One node as a list row: the way into it.
import { CircleIcon, BarbellIcon, HashIcon, CommentIcon, NotePencilIcon, CheckSquareIcon, UserIcon, NetworkIcon, CrosshairIcon, type IconType } from '../../components/icons';
import { GroupedRow, Pill } from '../../components';
import { PILLAR_LABELS, pillarToken } from '../../core/rules';
import type { OneNode } from '../../core/one-mind';
import type { MindNodeKind, MindState } from '../../core/types';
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
  card: [CommentIcon, 'Conversation'],
};

export function NodeRow({ node, mind }: { node: OneNode; mind: MindState }) {
  const [Icon, kind] = KINDS[node.kind];
  const to = node.to ?? recordHref(node, mind);
  return (
    <GroupedRow
      leading={<span style={{ color: `var(${node.color ?? pillarToken(node.pillar)})` }}><Icon size={20} /></span>}
      title={node.label}
      subtitle={<span className="num">{node.detail ?? `${kind} · ${PILLAR_LABELS[node.pillar]}`}</span>}
      trailing={node.private ? <Pill>Private</Pill> : undefined}
      {...(to ? { href: to } : {})}
    />
  );
}
