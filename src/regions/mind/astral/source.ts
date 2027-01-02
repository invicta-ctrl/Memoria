// What the map is drawn from: every note on the PC by its name, as this device keeps it, and what is saved here, each
// thing once. Where the PC's names have not come yet, its light cards stand for them. Pure, but for the questions at
// the end, which the PC answers while it is on.
import { searchCards } from '../../../core/card-view';
import type { Card } from '../../../core/cards';
import { noteTitle } from '../../../core/notes';
import { pillarOf } from '../../../core/one-mind';
import type { PcMap } from '../../../core/pc-map';
import { pcSearch, pcText, reason } from '../../../core/pc-store';
import type { Whole } from '../../../core/pc-whole';
import { fold, searchMemories } from '../../../core/recall';
import { PILLAR_LABELS } from '../../../core/rules';
import type { AppData } from '../../../core/types';
import { PEOPLE, UNSORTED } from './data/graph';
import { toNote } from './data/records';
import { titleSearch } from './data/search';
import type { Group, Link, MapData, NoteRecord, NoteSource, Person } from './data/types';
import type { groupColors } from './look';

export interface Given { data: AppData; whole: Whole | null; cards: Card[]; map: PcMap | null }
/** A page of this size reaches the worker without holding up a frame. */
const PAGE = 4000;
/** A search does not wait longer than this for the PC. */
const SLOW_MS = 6000;
const LATER = 'The full text opens when your PC is back.';

const NO_SPACE = new Set(['', 'Unsorted']);
const time = (at: string | undefined) => {
  const ms = at ? Date.parse(at) : NaN;
  return Number.isFinite(ms) ? ms : 0;
};

/** The notes and links of the PC, or of its cards where its names are not here. */
function fromPc({ whole, cards, map }: Given): { notes: NoteRecord[]; links: Link[] } {
  if (whole) return { notes: whole.notes.flatMap(toNote).map((n) => (NO_SPACE.has(n.group_id ?? '') ? { ...n, group_id: undefined } : n)), links: whole.links.map(([source, target]) => ({ source, target })) };
  const projects = new Map((map?.topics ?? []).filter((t) => t.kind === 'project').map((t) => [`${t.in}\n${fold(t.name)}`, t.name]));
  return {
    notes: cards.map((card) => {
      const sub = card.tags.flatMap((tag) => projects.get(`area:${card.space}\n${fold(tag)}`) ?? [])[0];
      return {
        id: `card:${card.id}`, title: card.title, author: card.author === 'self' ? 'me' : 'ai', date: time(card.date),
        ...(NO_SPACE.has(card.space) ? {} : { group_id: card.space }), ...(sub ? { sub } : {}), ...(card.private ? { private: true } : {}), ...(card.kind === 'chat' ? { talk: true } : {}),
      };
    }),
    links: cards.flatMap((card) => card.links.map((target) => ({ source: `card:${card.id}`, target }))),
  };
}

/** Everything on the map, its groups in their order and each with its colour, as Astral Brain gives them. */
export function mapOf(given: Given, colors: ReturnType<typeof groupColors>): MapData {
  const { data } = given;
  const pc = fromPc(given);
  // A note written here is on the PC too, made at the same moment: it is shown once, as the one that is here.
  const here = new Map(data.notes.map((note) => [time(note.createdAt), note.id]));
  const ids = new Set(data.notes.map((note) => note.id));
  const same = new Map<string, string>();
  const twin = new Map<string, NoteRecord>();
  const rest = pc.notes.filter((n) => {
    const id = ids.has(`cortex-${n.id}`) ? `cortex-${n.id}` : n.author === 'me' && n.date ? here.get(n.date) : undefined;
    if (id === undefined || twin.has(id)) return true;
    same.set(n.id, `note:${id}`);
    twin.set(id, n);
    return false;
  });
  const spaces = [...new Set(pc.notes.flatMap((n) => n.group_id ?? []))].sort();
  const nodes = new Map(data.mind.nodes.map((node) => [node.id, node]));
  const near = new Map<string, string[]>();
  for (const { source, target } of data.mind.edges) for (const [a, b] of [[source, target], [target, source]] as const) near.set(a, [...(near.get(a) ?? []), b]);
  const areaOf = (id: string): string | undefined => {
    const pillar = nodes.get(id)?.pillar ?? 'none';
    return pillar === 'none' || pillar === 'people' ? undefined : spaces.find((space) => pillarOf(space) === pillar) ?? PILLAR_LABELS[pillar];
  };
  const saved = data.notes.map((note): NoteRecord => {
    const id = `note:${note.id}`;
    const on = twin.get(note.id);
    const group = on?.group_id ?? areaOf(id);
    const topic = (near.get(id) ?? []).map((other) => nodes.get(other)).find((node) => node?.kind === 'topic' || node?.kind === 'project')?.label;
    const sub = on?.sub ?? topic;
    return { id, title: noteTitle(note), author: on?.author ?? 'me', date: time(note.createdAt), ...(group ? { group_id: group } : {}), ...(sub && sub !== group ? { sub } : {}), ...(note.private ? { private: true } : {}) };
  });
  const people = data.people.filter((person) => !person.is_self).map((person): Person => ({ id: person.id, name: person.name, notes: (near.get(`person:${person.id}`) ?? []).filter((id) => id.startsWith('note:')) })).filter((person) => person.notes.length);
  const at = (id: string) => same.get(id) ?? id;
  const notes = [...rest, ...saved];
  const names = [...new Set(notes.flatMap((n) => n.group_id ?? []))].sort();
  return {
    groups: [
      ...names.map((id, i): Group => ({ id, color: colors.groups[i % colors.groups.length] })),
      ...(notes.some((n) => !n.group_id) ? [{ id: UNSORTED, color: colors.unsorted }] : []),
      ...(people.length ? [{ id: PEOPLE, color: colors.people }] : []),
    ],
    notes,
    links: [...pc.links.map(({ source, target }) => ({ source: at(source), target: at(target) })), ...data.mind.edges.filter((e) => e.source.startsWith('note:') && e.target.startsWith('note:')).map(({ source, target }) => ({ source, target }))],
    people,
  };
}

/** Said in the app's own words where a text cannot be opened now. */
export class NotNow extends Error {}

/** The notes as the app asks for them. `on`: whether the PC answers now; it is looked up at each question. */
export function memoriaSource(given: Given, map: MapData, on: () => boolean): NoteSource {
  const notes = new Map(given.data.notes.map((note) => [`note:${note.id}`, note]));
  const cards = new Map(given.cards.map((card) => [`card:${card.id}`, card]));
  const shown = new Set(map.notes.map((n) => n.id));
  const made = new Map(given.data.notes.map((note) => [time(note.createdAt), `note:${note.id}`]));
  let titles: ReturnType<typeof titleSearch> | undefined;
  return {
    async *pages() {
      const { groups, people, links } = map;
      yield { groups, people };
      for (let i = 0; i < map.notes.length; i += PAGE) yield { notes: map.notes.slice(i, i + PAGE) };
      for (let i = 0; i < links.length; i += PAGE) yield { links: links.slice(i, i + PAGE) };
    },
    async text(id) {
      const note = notes.get(id);
      if (note) return note.blocks.filter((b) => b.kind !== 'derived' || !note.blocks.some((o) => o.kind === 'original' && o.text)).map((b) => b.text).filter(Boolean).join('\n\n') || 'This note has no words.';
      const card = cards.get(id);
      if (!on()) throw new NotNow([card?.snippet, LATER].filter(Boolean).join('\n\n'));
      try {
        const text = await pcText(card ? card.id : id);
        return `${text.text || 'This note has no words.'}${text.cut ? '\n\n(The rest of this text is not shown.)' : ''}`;
      } catch (error) {
        throw new NotNow(reason(error));
      }
    },
    async search(query, limit = 100) {
      if (!query.trim()) return { ids: [], cut: false };
      const found = new Map<string, string>();
      const add = (id: string, words = '') => { if (shown.has(id) && !found.get(id)) found.set(id, words); };
      // The PC leads, as in its own window: it looks through every text. What this device finds by itself follows, and
      // is all there is when the PC is off or too slow.
      const hits = on() ? await Promise.race([pcSearch(query.trim().slice(0, 200)).catch(() => []), new Promise<[]>((done) => { setTimeout(() => done([]), SLOW_MS); })]) : [];
      for (const hit of hits) add([hit.memoria ?? '', made.get(time(hit.at)) ?? '', hit.id].find((id) => shown.has(id)) ?? hit.id, hit.snippet);
      for (const node of searchMemories(given.data, query)) if (node.kind === 'note') add(node.id);
      titles ??= titleSearch(map.notes.map((n) => n.title));
      for (const i of titles(query, limit)) add(map.notes[i]!.id);
      if (!given.whole) for (const card of searchCards(given.cards, query, new Date()).slice(0, limit)) add(`card:${card.id}`, card.snippet);
      return { ids: [...found.keys()].slice(0, limit), cut: false, words: [...found.values()] };
    },
  };
}
