// The light map of everything on the owner's PC, and what a phone may ask that PC while it is on. Shapes and limits,
// for the app and the Worker (docs/sync/hub.md, sections 7 and 8). Nothing here runs by itself.

export const TOPIC_KINDS = ['area', 'project', 'subject', 'tag'] as const;
export interface PcTopic {
  id: string;
  name: string;
  kind: (typeof TOPIC_KINDS)[number];
  /** The area it belongs to. An area and a tag have none. */
  in?: string;
  /** How many records on the PC are in it. */
  notes: number;
  /** YYYY-MM-DD */
  last: string;
}
/** Two topics, and how many conversations or links join them. */
export type PcLink = [string, string, number];
/** A project that agents or the person touched in the last week, by name. `last` in milliseconds. */
export interface ActiveFile { name: string; last: number; edited: boolean }
export interface ActiveProject { space: string; project: string; last: number; files: ActiveFile[] }
export interface PcMap { topics: PcTopic[]; links: PcLink[]; living: ActiveProject[] }
/** `tag` names this state of the map. A device that has it is told `same` and nothing else. */
export type MapAnswer = { tag: string; same: true } | ({ tag: string; at: number } & PcMap);

export const MOST_TOPICS = 800;
export const MOST_LINKS = 5000;
/** The whole map's JSON, in bytes. */
export const MAP_SIZE = 512 * 1024;

const ID = /^(?:area|project|subject|tag):[^\p{C}]{1,190}$/u;
const NAME = /^[^\p{C}]{1,80}$/u;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;

function readTopic(value: unknown): PcTopic | null {
  if (typeof value !== 'object' || value === null) return null;
  const { id, name, kind, in: area, notes, last } = value as Record<string, unknown>;
  if (typeof id !== 'string' || !ID.test(id) || !TOPIC_KINDS.some((k) => k === kind) || !id.startsWith(`${String(kind)}:`)) return null;
  if (typeof name !== 'string' || !NAME.test(name) || !name.trim() || !isCount(notes) || typeof last !== 'string' || !DAY.test(last)) return null;
  if (kind === 'area' || kind === 'tag' ? area !== undefined : typeof area !== 'string' || !ID.test(area) || !area.startsWith('area:')) return null;
  return { id, name, kind: kind as PcTopic['kind'], ...(area === undefined ? {} : { in: area as string }), notes, last };
}

const isName = (v: unknown): v is string => typeof v === 'string' && NAME.test(v) && v.trim() !== '';
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
function readProjects(value: unknown, fit: (name: string) => boolean): ActiveProject[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 20).flatMap((one) => {
    const { space, project, last, files } = (one ?? {}) as Record<string, unknown>;
    if (!isName(space) || !isName(project) || !isTime(last) || !Array.isArray(files) || !fit(space) || !fit(project)) return [];
    return [{ space, project, last, files: files.slice(0, 20).flatMap((file) => {
      const { name, last: at, edited } = (file ?? {}) as Record<string, unknown>;
      return isName(name) && isTime(at) && fit(name) ? [{ name, last: at, edited: edited === true }] : [];
    }) }];
  });
}

/** The map with its own fields only. What is not a topic, or hangs on one that is not here, is left out; null for no map at all. */
export function readMap(value: unknown, fit: (...names: string[]) => boolean = () => true): PcMap | null {
  const { topics, links, living } = (value ?? {}) as Record<string, unknown>;
  if (!Array.isArray(topics) || !Array.isArray(links) || topics.length > MOST_TOPICS || links.length > MOST_LINKS) return null;
  const found = new Map<string, PcTopic>();
  for (const one of topics) {
    const topic = readTopic(one);
    if (topic && fit(topic.name, topic.id)) found.set(topic.id, topic);
  }
  for (const topic of [...found.values()]) if (topic.in && !found.has(topic.in)) found.delete(topic.id);
  const kept = links.filter((link): link is PcLink => Array.isArray(link) && link.length === 3 && link[0] !== link[1] && found.has(link[0]) && found.has(link[1]) && isCount(link[2]));
  return { topics: [...found.values()], links: kept.map(([a, b, n]) => [a, b, n]), living: readProjects(living, fit) };
}

/* The whole map: every note by its name, and every link, without a text. Pages of it come while the PC is on. */

/** A note by its name, as Cortex sends it. What is shown of it is cleaned where it is drawn. */
export interface WholeNote { engram_id: string; title?: string; display_title?: string; space_name?: string; subproject?: string; group_id?: string; source_app?: string; author_role: 'self' | 'ai'; created_at?: string; private?: true }
export type WholePart = 'notes' | 'links';
export const MOST_WHOLE = 200_000;

/** One page with its own fields only, and where the next one starts. null for an answer that is no page. */
export function readPage(part: 'notes', value: unknown): { rows: WholeNote[]; next: string | null } | null;
export function readPage(part: 'links', value: unknown): { rows: [string, string][]; next: string | null } | null;
export function readPage(part: WholePart, value: unknown): { rows: (WholeNote | [string, string])[]; next: string | null } | null {
  const answer = (value ?? {}) as Record<string, unknown>;
  const list = part === 'notes' ? answer.nodes : answer.edges;
  if (!Array.isArray(list)) return null;
  const next = typeof answer.next_cursor === 'string' && CURSOR.test(answer.next_cursor) ? answer.next_cursor : null;
  if (part === 'links') return { next, rows: list.flatMap((one) => (isRecord(one?.from) && isRecord(one?.to) && one.from !== one.to ? [[one.from, one.to] as [string, string]] : [])) };
  return { next, rows: list.flatMap((one) => {
    if (!isRecord(one?.engram_id) || (one.author_role !== 'self' && one.author_role !== 'ai')) return [];
    const row: WholeNote = { engram_id: one.engram_id, author_role: one.author_role };
    for (const key of ['title', 'display_title', 'space_name', 'subproject', 'group_id', 'source_app', 'created_at'] as const) if (typeof one[key] === 'string' && one[key]) row[key] = (one[key] as string).slice(0, 300);
    if (one.private === true) row.private = true;
    return [row];
  }) };
}

/* What a phone may ask the PC. Reading only, and nothing else can be asked. */

export type Ask =
  /** A topic's records, newest first, or everything for no topic. */
  | { do: 'notes'; topic: string; from: number }
  | { do: 'search'; words: string }
  | { do: 'read'; id: string }
  /** What is being worked on now. */
  | { do: 'active' }
  /** A page of the whole map, from where the one before it ended, or from the start. */
  | { do: 'map'; part: WholePart; from: string };

const RECORD = /^eng_[0-9A-HJKMNP-TV-Z]{26}$/;
const isRecord = (v: unknown): v is string => typeof v === 'string' && RECORD.test(v);
const CURSOR = /^[\x20-\x7e]{1,600}$/;
/** A light card stands for a record, or for a whole saved chat, and opens it. */
const CARD = /^card-[0-9a-f]{24}$/;
export function readAsk(value: unknown): Ask | null {
  const ask = (value ?? {}) as Record<string, unknown>;
  if (ask.do === 'notes') return typeof ask.topic === 'string' && (ask.topic === '' || ID.test(ask.topic)) && Number.isSafeInteger(ask.from) && (ask.from as number) >= 0 ? { do: 'notes', topic: ask.topic, from: ask.from as number } : null;
  if (ask.do === 'search') return typeof ask.words === 'string' && ask.words.trim() && ask.words.length <= 200 ? { do: 'search', words: ask.words } : null;
  if (ask.do === 'read') return typeof ask.id === 'string' && (RECORD.test(ask.id) || CARD.test(ask.id)) ? { do: 'read', id: ask.id } : null;
  if (ask.do === 'active') return { do: 'active' };
  if (ask.do === 'map') return (ask.part === 'notes' || ask.part === 'links') && typeof ask.from === 'string' && (ask.from === '' || CURSOR.test(ask.from)) ? { do: 'map', part: ask.part, from: ask.from } : null;
  return null;
}

/** What is worked on, as the PC tells it now: with who does what, which is kept nowhere. */
export interface Touch { at: number; agent: string; action: string; name: string; space: string; project: string }
export function readActive(value: unknown): { projects: ActiveProject[]; recent: Touch[] } {
  const { projects, recent } = (value ?? {}) as Record<string, unknown>;
  return {
    projects: readProjects(projects, () => true),
    recent: (Array.isArray(recent) ? recent : []).slice(0, 50).flatMap((one) => {
      const { at, agent, action, name, space, project } = (one ?? {}) as Record<string, unknown>;
      return isTime(at) && isName(agent) && typeof action === 'string' ? [{ at, agent, action, name: isName(name) ? name : '', space: isName(space) ? space : '', project: isName(project) ? project : '' }] : [];
    }),
  };
}

/** One record in a list, as Cortex gives it. Everything it sends is text from outside. */
export interface PcNote { id: string; /** What Memoria holds of it: `note:<id>` or `card:<id>`. */ memoria?: string; title: string; space: string; project: string; by: 'me' | 'ai'; at: string; private: boolean; snippet: string; tags: string[] }
export interface PcText extends PcNote { text: string; cut: boolean; links: Pick<PcNote, 'id' | 'title' | 'memoria'>[] }

const HELD = /^(?:note|card):[^\p{C}]{1,120}$/u;
const words = (v: unknown, most = 300) => (typeof v === 'string' ? v.slice(0, most) : '');
export function readNote(value: unknown): PcNote | null {
  const v = (value ?? {}) as Record<string, unknown>;
  if (typeof v.engram_id !== 'string' || !RECORD.test(v.engram_id)) return null;
  return {
    ...(typeof v.memoria === 'string' && HELD.test(v.memoria) ? { memoria: v.memoria } : {}),
    id: v.engram_id, title: words(v.display_title) || words(v.title) || 'Untitled', space: words(v.space_name, 80), project: words(v.subproject, 80),
    by: v.author_role === 'self' ? 'me' : 'ai', at: words(v.created_at, 40), private: v.private === true, snippet: words(v.snippet, 400),
    // A tag with a colon is a program's own mark.
    tags: Array.isArray(v.tags) ? v.tags.filter((t): t is string => isName(t) && !t.includes(':')).slice(0, 20) : [],
  };
}
export function readText(value: unknown): PcText | null {
  const note = readNote(value);
  const v = (value ?? {}) as Record<string, unknown>;
  if (!note || typeof v.text !== 'string') return null;
  const links = Array.isArray(v.links) ? v.links.map(readNote).filter((n) => n !== null).map(({ id, title, memoria }) => ({ id, title, ...(memoria ? { memoria } : {}) })) : [];
  return { ...note, text: v.text, cut: v.text_cut === true, links };
}
