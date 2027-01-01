// What the screens make of cards: their words, and finding them. Pure, over what is given.
import { fold } from './recall';
import { readQuery } from './search';
import type { Card } from './cards';
import { fromDayKey } from './dates';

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
