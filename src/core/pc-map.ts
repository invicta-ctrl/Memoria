// The light map of everything on the owner's PC, and what a phone may ask that PC while it is on. Shapes and limits,
// for the app and the Worker (docs/sync/hub.md, sections 7 and 8). Nothing here runs by itself.

export const TOPIC_KINDS = ['area', 'project', 'subject'] as const;
export interface PcTopic {
  id: string;
  name: string;
  kind: (typeof TOPIC_KINDS)[number];
  /** The area it belongs to. An area has none. */
  in?: string;
  /** How many records on the PC are in it. */
  notes: number;
  /** YYYY-MM-DD */
  last: string;
}
/** Two topics, and how many conversations or links join them. */
export type PcLink = [string, string, number];
export interface PcMap { topics: PcTopic[]; links: PcLink[] }
/** `tag` names this state of the map. A device that has it is told `same` and nothing else. */
export type MapAnswer = { tag: string; same: true } | ({ tag: string; at: number } & PcMap);

export const MOST_TOPICS = 800;
export const MOST_LINKS = 5000;
/** The whole map's JSON, in bytes. */
export const MAP_SIZE = 512 * 1024;

const ID = /^(?:area|project|subject):[^\p{C}]{1,190}$/u;
const NAME = /^[^\p{C}]{1,80}$/u;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;

function readTopic(value: unknown): PcTopic | null {
  if (typeof value !== 'object' || value === null) return null;
  const { id, name, kind, in: area, notes, last } = value as Record<string, unknown>;
  if (typeof id !== 'string' || !ID.test(id) || !TOPIC_KINDS.some((k) => k === kind) || !id.startsWith(`${String(kind)}:`)) return null;
  if (typeof name !== 'string' || !NAME.test(name) || !name.trim() || !isCount(notes) || typeof last !== 'string' || !DAY.test(last)) return null;
  if (kind === 'area' ? area !== undefined : typeof area !== 'string' || !ID.test(area) || !area.startsWith('area:')) return null;
  return { id, name, kind: kind as PcTopic['kind'], ...(area === undefined ? {} : { in: area as string }), notes, last };
}

/** The map with its own fields only. What is not a topic, or hangs on one that is not here, is left out; null for no map at all. */
export function readMap(value: unknown, fit: (topic: PcTopic) => boolean = () => true): PcMap | null {
  const { topics, links } = (value ?? {}) as Record<string, unknown>;
  if (!Array.isArray(topics) || !Array.isArray(links) || topics.length > MOST_TOPICS || links.length > MOST_LINKS) return null;
  const found = new Map<string, PcTopic>();
  for (const one of topics) {
    const topic = readTopic(one);
    if (topic && fit(topic)) found.set(topic.id, topic);
  }
  for (const topic of [...found.values()]) if (topic.in && !found.has(topic.in)) found.delete(topic.id);
  const kept = links.filter((link): link is PcLink => Array.isArray(link) && link.length === 3 && link[0] !== link[1] && found.has(link[0]) && found.has(link[1]) && isCount(link[2]));
  return { topics: [...found.values()], links: kept.map(([a, b, n]) => [a, b, n]) };
}

/* What a phone may ask the PC. Reading only, and nothing else can be asked. */

export type Ask =
  /** A topic's records, newest first, or everything for no topic. */
  | { do: 'notes'; topic: string; from: number }
  | { do: 'search'; words: string }
  | { do: 'read'; id: string };

const RECORD = /^eng_[0-9A-HJKMNP-TV-Z]{26}$/;
export function readAsk(value: unknown): Ask | null {
  const ask = (value ?? {}) as Record<string, unknown>;
  if (ask.do === 'notes') return typeof ask.topic === 'string' && (ask.topic === '' || ID.test(ask.topic)) && Number.isSafeInteger(ask.from) && (ask.from as number) >= 0 ? { do: 'notes', topic: ask.topic, from: ask.from as number } : null;
  if (ask.do === 'search') return typeof ask.words === 'string' && ask.words.trim() && ask.words.length <= 200 ? { do: 'search', words: ask.words } : null;
  if (ask.do === 'read') return typeof ask.id === 'string' && RECORD.test(ask.id) ? { do: 'read', id: ask.id } : null;
  return null;
}

/** One record in a list, as Cortex gives it. Everything it sends is text from outside. */
export interface PcNote { id: string; title: string; space: string; project: string; by: 'me' | 'ai'; at: string; private: boolean; snippet: string }
export interface PcText extends PcNote { text: string; cut: boolean; links: { id: string; title: string }[] }

const words = (v: unknown, most = 300) => (typeof v === 'string' ? v.slice(0, most) : '');
export function readNote(value: unknown): PcNote | null {
  const v = (value ?? {}) as Record<string, unknown>;
  if (typeof v.engram_id !== 'string' || !RECORD.test(v.engram_id)) return null;
  return {
    id: v.engram_id, title: words(v.display_title) || words(v.title) || 'Untitled', space: words(v.space_name, 80), project: words(v.subproject, 80),
    by: v.author_role === 'self' ? 'me' : 'ai', at: words(v.created_at, 40), private: v.private === true, snippet: words(v.snippet, 400),
  };
}
export function readText(value: unknown): PcText | null {
  const note = readNote(value);
  const v = (value ?? {}) as Record<string, unknown>;
  if (!note || typeof v.text !== 'string') return null;
  const links = Array.isArray(v.links) ? v.links.map(readNote).filter((n) => n !== null).map(({ id, title }) => ({ id, title })) : [];
  return { ...note, text: v.text, cut: v.text_cut === true, links };
}
