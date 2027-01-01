// What is saved, the light cards and the map of topics, as one Mind (src/core/one-mind.ts). All made up.
import { describe, expect, it } from 'vitest';
import type { Card } from '../../src/core/cards';
import { beside, cardIn, DRAWN, drawnPart, findTopics, groupsOf, heldHere, joinMind, topicHref, topicOf } from '../../src/core/one-mind';
import { readNote, type PcMap, type PcTopic } from '../../src/core/pc-map';
import type { AppData, MindNode, MindState } from '../../src/core/types';

const AT = '2026-03-11T09:00:00.000Z';
const node = (id: string, label: string, more: Partial<MindNode> = {}): MindNode => ({ id, kind: id.split(':')[0] as MindNode['kind'], label, region: 'notes', pillar: 'none', createdAt: AT, refId: id.split(':')[1], ...more });
const topic = (id: string, name: string, more: Partial<PcTopic> = {}): PcTopic => ({ id, name, kind: id.split(':')[0] as PcTopic['kind'], ...(/^(area|tag)/.test(id) ? {} : { in: 'area:Orchard' }), notes: 3, last: '2026-12-01', ...more });
const card = (n: number, more: Partial<Card> = {}): Card => ({ id: `card-${n}`, kind: 'chat', title: `Made-up talk ${n}`, date: '2026-03-04', space: 'Orchard', tags: [], links: [], snippet: '', author: 'self', ...more });
const MAP: PcMap = {
  topics: [topic('area:Orchard', 'Orchard', { notes: 9 }), topic('area:Night school', 'Night school'), topic('project:Orchard/Trees', 'Trees'), topic('subject:pruning', 'Pruning', { notes: 5 }), topic('tag:harvest', 'harvest')],
  links: [['project:Orchard/Trees', 'subject:pruning', 4]], living: [],
};
const MIND: MindState = {
  nodes: [node('hub:notes', 'Notes'), node('note:1', 'Sharpen the pruning knife'), node('topic:trees', 'trees'), node('tag:Harvest', '#Harvest', { refId: undefined })],
  edges: [{ id: 'note:1>tag:Harvest', source: 'note:1', target: 'tag:Harvest', kind: 'tagged' }],
};
const ends = (one: MindState) => one.edges.map((e) => `${e.source}>${e.target}`);

describe('the Mind as one', () => {
  it('has each thing once, whoever knows it, and links across', () => {
    const one = joinMind(MIND, MAP, [card(1, { tags: ['Trees', 'harvest'], links: ['card:card-2', 'note:1', 'note:gone'] }), card(2, { links: ['card:card-1'], private: true })]);
    expect(one.nodes.map((n) => n.id)).toEqual(['hub:notes', 'note:1', 'topic:trees', 'tag:Harvest', 'area:Orchard', 'area:Night school', 'subject:pruning', 'card:card-1', 'card:card-2']);
    expect([...one.alias]).toEqual([['project:Orchard/Trees', 'topic:trees'], ['tag:harvest', 'tag:Harvest']]);
    expect(ends(one)).toEqual(['note:1>tag:Harvest', 'topic:trees>area:Orchard', 'subject:pruning>area:Orchard', 'topic:trees>subject:pruning', 'note:1>subject:pruning', 'card:card-1>topic:trees', 'card:card-1>tag:Harvest', 'card:card-1>card:card-2', 'card:card-1>note:1', 'card:card-2>area:Orchard']);
    expect(one.nodes.find((n) => n.id === 'card:card-2')!.private).toBe(true);
    expect(topicOf(one, MAP, 'topic:trees')!.name).toBe('Trees');
    expect(beside(one, MAP, 'subject:pruning').map((n) => n.id)).toEqual(['topic:trees']);
    expect(findTopics(one, 'PRUN').map((n) => n.to)).toEqual([topicHref('subject:pruning')]);
    // What is saved stays as it was.
    expect([MIND.nodes.length, MIND.edges.length, MIND.nodes[2]]).toEqual([4, 1, node('topic:trees', 'trees')]);
  });

  it('is what is saved, untouched, where there is nothing else', () => {
    expect(joinMind(MIND, null, [])).toMatchObject(MIND);
    expect(joinMind(MIND, { topics: [], links: [], living: [] }, []).nodes).toBe(MIND.nodes);
  });

  it('lists by pillar, then by the other areas, with what has no place last', () => {
    const groups = groupsOf(joinMind(MIND, MAP, [card(1), card(2, { space: '' })]).nodes);
    expect(groups.map((g) => [g.label, g.nodes.length])).toEqual([['Academic', 1], ['Orchard', 4], ['Not sorted', 3]]);
    expect(groups[1]!.nodes.map((n) => n.id)).toEqual(['area:Orchard', 'subject:pruning', 'topic:trees', 'card:card-1']);
  });

  it('files a card as the PC does', () => {
    const one = card(1, { title: 'Re-pruning in May', tags: ['trees', 'Harvest'] });
    expect(MAP.topics.filter((t) => cardIn(one, t)).map((t) => t.id)).toEqual(['area:Orchard', 'project:Orchard/Trees', 'subject:pruning', 'tag:harvest']);
    expect(MAP.topics.filter((t) => cardIn(card(2, { space: 'Night school', title: 'Prunings', tags: ['trees'] }), t)).map((t) => t.id)).toEqual(['area:Night school']);
  });

  it('draws no more than a phone can lay out, and leaves out a tag that is on most of it', () => {
    const cards = Array.from({ length: 900 }, (_, i) => card(i, { tags: ['madeup', 'harvest'] }));
    const map = { ...MAP, topics: [...MAP.topics, topic('tag:madeup', 'madeup', { notes: 900 })] };
    const one = joinMind(MIND, map, cards);
    expect(one.nodes.some((n) => n.id === 'tag:madeup')).toBe(false);
    const drawn = drawnPart(one);
    expect(drawn.nodes.length).toBe(DRAWN);
    expect(drawn.nodes.filter((n) => n.kind === 'card').map((n) => n.id).slice(0, 2)).toEqual(['card:card-0', 'card:card-1']);
    const there = new Set(drawn.nodes.map((n) => n.id));
    expect(drawn.edges.every((e) => there.has(e.source) && there.has(e.target))).toBe(true);
  });

  it('knows a note read from the PC as the saved note or the card that it is', () => {
    const id = (n: number) => `eng_${String(n).padStart(26, '0')}`;
    const data = { notes: [{ id: 'note-1' }, { id: `cortex-${id(2)}` }] } as AppData;
    const at = (n: number, memoria?: string) => heldHere(readNote({ engram_id: id(n), ...(memoria ? { memoria } : {}) })!, data, [card(1)]);
    expect([at(1, 'note:note-1'), at(2, 'card:card-9'), at(3, 'card:card-1'), at(4, 'card:card-9'), at(5), at(6, 'file:x')]).toEqual(['note:note-1', `note:cortex-${id(2)}`, 'card:card-1', null, null, null]);
  });
});
