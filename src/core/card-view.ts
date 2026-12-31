// What the screens make of cards: finding them, and their part of the map. Pure, over what is given.
import { fold } from './recall';
import { readQuery } from './search';
import type { Card } from './cards';
import { fromDayKey } from './dates';
import type { MindEdge, MindNode, MindState } from './types';

export const CARD_KIND: Record<Card['kind'], string> = { chat: 'Conversation', file: 'File', note: 'Note' };
const DAY = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
export const cardLine = (card: Card): string => [CARD_KIND[card.kind], card.space, DAY.format(fromDayKey(card.date)), card.private && 'Private'].filter(Boolean).join(' · ');

/** "about 180 KB", or nothing where the PC did not say. */
export function cardSize(bytes: number | undefined): string {
  if (!bytes) return '';
  return bytes < 1_000_000 ? `about ${Math.max(1, Math.round(bytes / 1000))} KB` : `about ${(bytes / 1_000_000).toFixed(1)} MB`;
}

const folded = new WeakMap<Card, [title: string, rest: string]>();
function textsOf(card: Card) {
  let texts = folded.get(card);
  if (!texts) folded.set(card, (texts = [fold(card.title), fold([card.space, ...card.tags.map((t) => `#${t}`), card.snippet].join(' '))]));
  return texts;
}

/** The cards that hold every word asked for, those with a word in the title first, then the newest. */
export function searchCards(cards: Card[], query: string, now: Date): Card[] {
  const { words, from, to } = readQuery(query, now);
  if (!words.length && !from) return [];
  const best: Card[] = [];
  const rest: Card[] = [];
  for (const card of cards) {
    if (from && to) {
      const day = fromDayKey(card.date);
      if (day < new Date(from.getFullYear(), from.getMonth(), from.getDate()) || day >= to) continue;
    }
    const [title, more] = textsOf(card);
    if (!words.every((word) => title.includes(word) || more.includes(word))) continue;
    (words.some((word) => title.includes(word)) ? best : rest).push(card);
  }
  return [...best, ...rest];
}

/** The cards that name this note or topic (`note:…`, `topic:…`), and those that carry this tag (`tag:…`). */
export const cardsOf = (cards: Card[], key: string): Card[] =>
  key.startsWith('tag:') ? cards.filter((card) => card.tags.some((tag) => `tag:${fold(tag)}` === fold(key))) : cards.filter((card) => card.links.includes(key));

/** As many of the newest as a phone can lay out beside the rest of the map. */
export const CARDS_ON_MAP = 500;

/** The map with the cards on it, joined to what they name. Nothing of it is saved. */
export function withCards(mind: MindState, cards: Card[]): MindState {
  const shown = cards.slice(0, CARDS_ON_MAP);
  const known = new Set([...mind.nodes.map((node) => node.id), ...shown.map((card) => `card:${card.id}`)]);
  // A tag is the same tag however it is written.
  const tags = new Map(mind.nodes.filter((node) => node.kind === 'tag').map((node) => [fold(node.id), node.id]));
  const nodes = shown.map((card): MindNode => ({ id: `card:${card.id}`, kind: 'card', label: card.title.slice(0, 60), region: 'notes', pillar: 'none', createdAt: `${card.date}T12:00:00.000Z`, refId: card.id, ...(card.private ? { private: true } : {}) }));
  const edges = new Map<string, MindEdge>();
  for (const card of shown) {
    const source = `card:${card.id}`;
    for (const target of [...card.links, ...card.tags.flatMap((tag) => tags.get(`tag:${fold(tag)}`) ?? [])]) {
      // Two cards that name each other are joined once.
      if (target === source || !known.has(target) || edges.has(`${target}>${source}`)) continue;
      edges.set(`${source}>${target}`, { id: `${source}>${target}`, source, target, kind: target.startsWith('tag:') ? 'tagged' : 'links' });
    }
  }
  return { nodes: [...mind.nodes, ...nodes], edges: [...mind.edges, ...edges.values()] };
}
