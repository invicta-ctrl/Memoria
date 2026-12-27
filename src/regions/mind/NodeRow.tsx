// One node as a list row: the way into every node that does not need the canvas.
import { useState } from 'react';
import { CircleIcon, BarbellIcon, HashIcon, CommentIcon, NotePencilIcon, CheckSquareIcon, UserIcon, NetworkIcon, CrosshairIcon, type IconType } from '../../components/icons';
import { Button, GroupedList, GroupedRow, Pill } from '../../components';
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

/** Rows drawn at once, as in Notes: thousands of them would freeze the screen. */
export const PAGE = 60;

/** A list of nodes, a page at a time. */
export function NodeList({ header, nodes, mind, onTag }: { header?: string; nodes: MindNode[]; mind: MindState; onTag: (label: string) => void }) {
  const [limit, setLimit] = useState(PAGE);
  return (
    <>
      <GroupedList header={header}>
        {nodes.slice(0, limit).map((node) => <NodeRow key={node.id} node={node} mind={mind} onTag={onTag} />)}
      </GroupedList>
      {nodes.length > limit && <Button block onClick={() => setLimit(limit + PAGE)}>Show more</Button>}
    </>
  );
}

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
