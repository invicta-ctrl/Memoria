// Small rules for the nodes of the map, for the screens that list or draw a few of them.
import { href } from '../../core/router';
import type { MindNode, MindState } from '../../core/types';

/** A stable number from 0 to 1 for a node id, so a node keeps its place as others arrive. */
export function hash(text: string, salt = 0): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** The screen holding the record behind a node. A tag has none: it is a search. */
export function recordHref(node: MindNode, mind: MindState): string | null {
  switch (node.kind) {
    case 'tag':
      return null;
    case 'note':
      return node.refId ? href('notes', node.refId) : href('notes', 'all');
    case 'thought': {
      const edge = mind.edges.find((e) => e.source === node.id && e.kind === 'adds');
      const note = mind.nodes.find((n) => n.id === edge?.target);
      return note?.refId ? href('notes', note.refId) : href('notes', 'all');
    }
    case 'card':
      return node.refId ? href('notes', 'card', node.refId) : href('notes', 'all');
    case 'topic':
      return node.refId ? href('notes', 'topic', node.refId) : href('notes', 'all');
    case 'person':
      return node.refId ? href('network', 'person', node.refId) : href('network');
    case 'task':
      return node.refId ? href('focus', 'task', node.refId) : href('focus');
    case 'project':
      return href('focus');
    default:
      return href(node.region);
  }
}
