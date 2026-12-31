// A light card for something that stays on the PC: an imported conversation, a heavy file, a long note. Its shape and
// limits, for the app and the Worker (docs/sync/hub.md, section 6). A hub sends them; a device only reads them.

export const CARD_BATCH = 500;
/** One card's JSON, in bytes. */
export const CARD_SIZE = 4096;

export interface Card {
  id: string;
  kind: 'chat' | 'file' | 'note';
  title: string;
  /** YYYY-MM-DD */
  date: string;
  space: string;
  tags: string[];
  /** note:, card: and topic: ids. */
  links: string[];
  snippet: string;
  author: 'self' | 'ai';
  private?: true;
  /** The size of the full text on the PC. */
  bytes?: number;
}
export type CardGone = { id: string; gone: true };

export type CardsAnswer = { epoch: string; cursor: number; more: boolean; cards: (Card | CardGone)[] };

export const CARD_ID = /^card-[A-Za-z0-9._-]{1,59}$/;
const LINK = /^(?:note|card|topic):[A-Za-z0-9._:-]{1,80}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const isText = (v: unknown, most: number, least = 0): v is string => typeof v === 'string' && v.length >= least && v.length <= most;
const isDay = (v: unknown): v is string => typeof v === 'string' && DATE.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
const isList = (v: unknown, most: number, one: (item: unknown) => boolean): v is string[] => Array.isArray(v) && v.length <= most && v.every(one);

/** The card with its own fields only, or null for anything that is not one. */
export function readCard(value: unknown): Card | null {
  if (typeof value !== 'object' || value === null) return null;
  const { id, kind, title, date, space, tags, links, snippet, author, private: shut, bytes } = value as Record<string, unknown>;
  if (typeof id !== 'string' || !CARD_ID.test(id) || (kind !== 'chat' && kind !== 'file' && kind !== 'note') || (author !== 'self' && author !== 'ai')) return null;
  if (!isText(title, 200, 1) || !title.trim() || !isDay(date) || !isText(space, 60) || !isText(snippet, 280)) return null;
  if (!isList(tags, 20, (tag) => isText(tag, 40, 1)) || !isList(links, 50, (link) => typeof link === 'string' && LINK.test(link))) return null;
  if ((shut !== undefined && typeof shut !== 'boolean') || (bytes !== undefined && !(Number.isSafeInteger(bytes) && (bytes as number) >= 0))) return null;
  const card: Card = { id, kind, title, date, space, tags, links, snippet, author, ...(shut ? { private: true as const } : {}), ...(bytes === undefined ? {} : { bytes: bytes as number }) };
  return new TextEncoder().encode(JSON.stringify(card)).length <= CARD_SIZE ? card : null;
}
