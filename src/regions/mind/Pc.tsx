// What a saved topic, tag or project goes with on the map of topics. Shown on its page in Notes.
import { useMemo } from 'react';
import { GroupedList } from '../../components';
import { useCards } from '../../core/card-store';
import type { Card } from '../../core/cards';
import { useAppData } from '../../core/data-context';
import { beside, joinMind, topicOf, type One } from '../../core/one-mind';
import { usePcMap, type KeptMap } from '../../core/pc-store';
import type { AppData } from '../../core/types';
import { NodeRow } from './NodeRow';

/** What is saved here, the light cards and the map of topics as one, worked out when any part of it changes. */
export function useOne(data: AppData | null): { one: One | null; map: KeptMap | null; cards: Card[] } {
  const map = usePcMap();
  const cards = useCards();
  const one = useMemo(() => (data ? joinMind(data.mind, map, cards) : null), [data, map, cards]);
  return { one, map, cards };
}

export function GoesWith({ of }: { of: string }) {
  const { data } = useAppData();
  const { one, map } = useOne(data);
  const topic = one && topicOf(one, map, of);
  const nodes = topic && map ? beside(one, map, topic.id) : [];
  return nodes.length ? <GroupedList header="Goes with">{nodes.map((node) => <NodeRow key={node.id} node={node} mind={one!} />)}</GroupedList> : null;
}
