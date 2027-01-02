// What Mind draws: the PC's notes by name, the light cards where those are not here, and what is saved, each once.
import { describe, expect, it, vi } from 'vitest';
import { blankData } from '../../src/core/blank';
import type { Card } from '../../src/core/cards';
import type { PcMap } from '../../src/core/pc-map';
import type { Whole } from '../../src/core/pc-whole';
import type { AppData, Note } from '../../src/core/types';
import { Session } from '../../src/regions/mind/astral/build/session';
import { PEOPLE, toGraph, UNSORTED } from '../../src/regions/mind/astral/data/graph';
import { LAYOUT_KINDS } from '../../src/regions/mind/astral/layout/layouts';
import { mapOf, memoriaSource } from '../../src/regions/mind/astral/source';

vi.mock('../../src/core/pc-store', async (original) => ({ ...(await original<object>()), pcSearch: vi.fn(async () => [{ id: eng(1), title: '', space: '', project: '', by: 'me', at: '', private: false, snippet: 'made-up words', tags: [] }]), pcText: vi.fn(async (id: string) => ({ text: `All of ${id}`, cut: false })) }));

const eng = (n: number) => `eng_${String(n).padStart(26, '0')}`;
const AT = '2026-12-20T08:00:00.000Z';
const COLORS = { groups: ['c1', 'c2'], unsorted: 'c3', people: 'c4' };
const note = (id: string, text: string, createdAt = AT): Note => ({ id, createdAt, date: '2026-12-20', source: 'text', blocks: [{ id: `${id}-1`, kind: 'original', by: 'me', text, createdAt }], tags: [], links: [], handles: [] }) as unknown as Note;
const withNotes = (...notes: Note[]): AppData => {
  const data = blankData(new Date(AT));
  return { ...data, notes, mind: { nodes: notes.map((n) => ({ id: `note:${n.id}`, kind: 'note' as const, label: 'x', region: 'notes' as const, pillar: 'none' as const, createdAt: n.createdAt, refId: n.id })), edges: [] } };
};
const row = (n: number, more: object = {}) => ({ engram_id: eng(n), display_title: `Made-up ${n}`, author_role: 'ai' as const, created_at: '2026-11-02T10:00:00.000Z', ...more });
const WHOLE: Whole = { at: 1, notes: [row(1, { space_name: 'Orchard', subproject: 'trees' }), row(2, { space_name: 'Boat shed' }), row(3, { space_name: 'Unsorted' }), row(4, { space_name: 'Orchard', author_role: 'self', created_at: AT, display_title: 'Older words' })], links: [[eng(1), eng(4)], [eng(1), eng(2)]] };
const NONE = { whole: null, cards: [] as Card[], map: null as PcMap | null };

describe('what Mind draws', () => {
  it('shows a note of this phone once, where the PC files it, with the links the PC knows', () => {
    const map = mapOf({ ...NONE, data: withNotes(note('note-1', 'Newer words\nmore')), whole: WHOLE }, COLORS);
    expect(map.notes.map((n) => [n.id, n.title, n.group_id, n.sub])).toEqual([[eng(1), 'Made-up 1', 'Orchard', 'trees'], [eng(2), 'Made-up 2', 'Boat shed', undefined], [eng(3), 'Made-up 3', undefined, undefined], ['note:note-1', 'Newer words', 'Orchard', undefined]]);
    expect(map.links).toEqual([{ source: eng(1), target: 'note:note-1' }, { source: eng(1), target: eng(2) }]);
    // the groups in the order of their names, as on the PC, each with a colour, and what is in none last
    expect(map.groups).toEqual([{ id: 'Boat shed', color: 'c1' }, { id: 'Orchard', color: 'c2' }, { id: UNSORTED, color: 'c3' }]);
  });

  it('draws the light cards until the names have come, and people only where a note names them', () => {
    const card = (id: string, more: Partial<Card> = {}): Card => ({ id, kind: 'chat', title: `Talk ${id}`, date: '2026-12-01', space: 'Orchard', tags: [], links: [], snippet: 'First words', author: 'self', ...more });
    const topics = { topics: [{ id: 'project:Orchard/Trees', name: 'Trees', kind: 'project', in: 'area:Orchard', notes: 2, last: '2026-12-01' }], links: [], living: [] } as PcMap;
    const data = withNotes(note('note-1', 'With a friend'));
    data.people = [{ id: 'me', is_self: true, name: 'Me' }, { id: 'p1', name: 'Made-up Friend' }, { id: 'p2', name: 'Nobody' }] as AppData['people'];
    data.mind.edges = [{ id: 'e', source: 'note:note-1', target: 'person:p1', kind: 'mentions' }];
    const map = mapOf({ data, whole: null, cards: [card('card-1', { tags: ['trees'], links: ['card:card-2'] }), card('card-2')], map: topics }, COLORS);
    expect(map.notes.map((n) => [n.id, n.sub])).toEqual([['card:card-1', 'Trees'], ['card:card-2', undefined], ['note:note-1', undefined]]);
    expect(map.people).toEqual([{ id: 'p1', name: 'Made-up Friend', notes: ['note:note-1'] }]);
    const graph = toGraph(map);
    expect([graph.people, graph.groups.at(-1)!.id, graph.linkA.length - graph.mentions]).toEqual([1, PEOPLE, 1]);
  });

  it('finds by name and by words, and reads the whole text, only from the PC and only while it is on', async () => {
    let on = false;
    const given = { ...NONE, data: withNotes(note('note-1', 'About ladders\nand the long one')), whole: WHOLE };
    const source = memoriaSource(given, mapOf(given, COLORS), () => on);
    expect((await source.search!('made-up 2')).ids).toEqual([eng(2)]);
    expect((await source.search!('long one')).ids).toEqual(['note:note-1']);
    expect(await source.text('note:note-1')).toBe('About ladders\nand the long one');
    await expect(source.text(eng(1))).rejects.toThrow('The full text opens when your PC is back.');
    on = true;
    expect(await source.search!('ladders')).toMatchObject({ ids: [eng(1), 'note:note-1'], words: ['made-up words', ''] });
    expect(await source.text(eng(1))).toBe(`All of ${eng(1)}`);
  });

  it('lays out every view, and keeps every place when the map is read again', () => {
    const notes = Array.from({ length: 60 }, (_, i) => row(i + 1, { space_name: i % 3 ? 'Orchard' : 'Boat shed' }));
    const links = notes.slice(1).map((n): [string, string] => [n.engram_id, notes[0]!.engram_id]);
    const session = new Session();
    const read = (whole: Whole, job: number) => {
      session.handle({ type: 'start', job });
      session.handle({ type: 'page', job, page: mapOf({ ...NONE, data: blankData(new Date(AT)), whole }, { groups: ['#aaaaaa', '#bbbbbb'], unsorted: '#cccccc', people: '#dddddd' }) });
      const built = session.handle({ type: 'build', job, kind: 'galaxies', others: false, final: true, keep: job > 1 })!;
      if (built.type !== 'built') throw new Error(built.type);
      return built;
    };
    const first = read({ at: 1, notes, links }, 1);
    expect(first.graph.counts).toEqual([20, 40]);
    const all = session.handle({ type: 'layouts', job: 1, kinds: [...LAYOUT_KINDS] });
    if (all?.type !== 'layouts') throw new Error('no layouts');
    for (const kind of LAYOUT_KINDS) expect(all.layouts[kind]!.notes.every(Number.isFinite), kind).toBe(true);
    const again = read({ at: 2, notes: [...notes, row(99, { space_name: 'Orchard' })], links }, 2);
    expect(again.prepared.layouts.galaxies!.notes.slice(0, 180)).toEqual(first.prepared.layouts.galaxies!.notes);
  });
});
