// Light cards for what stays on the PC, and private notes: what the server takes from a hub and gives a device
// (docs/sync/hub.md, section 6). Every record is made up.
import { afterEach, describe, expect, it } from 'vitest';
import { CARD_BATCH, type Card } from '../../src/core/cards';
import { cardLine, cardsOf, cardSize, searchCards, withCards } from '../../src/core/card-view';
import type { MindState } from '../../src/core/types';
import { gate, MAX_DAY, PRIVATE_MAX, PRIVATE_STAYS, type Scope, type WireRow } from '../../src/core/shared';
import { Cards, serveCards } from '../../worker/cards';
import { serveExchange, SESSION_HEADER, Shared } from '../../worker/sync';
import { sqlite } from './helpers';

const SESSIONS = new Map<string, Scope>([['phone', 'pocket'], ['hub', 'knowledge']]);
afterEach(() => void (gate.privateStays = PRIVATE_STAYS));

const card = (n: number, more: Partial<Card> = {}): Card => ({ id: `card-${n}`, kind: 'chat', title: `Made-up talk ${n}`, date: '2025-03-04', space: 'Civil Engineering', tags: ['site'], links: ['card:card-0', 'topic:topic-slabs'], snippet: 'made-up words', author: 'self', ...more });

function server() {
  const sql = sqlite();
  const shared = new Shared(sql, 'epoch-one');
  const cards = new Cards(sql, shared);
  const self = {
    shared,
    async send(session: string, body?: unknown, query = '') {
      const request = new Request(`https://memoria.example/api/cards${query}`, { method: body === undefined ? 'GET' : 'POST', headers: { [SESSION_HEADER]: session }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const response = await serveCards(request, { scopeOf: (s) => SESSIONS.get(s) ?? null, cards });
      return { status: response.status, body: (await response.json()) as { epoch: string; cursor: number; more: boolean; cards: (Card | { id: string; gone: true })[]; taken: number; refused: string[] } };
    },
    put: (list: unknown[], gone: string[] = []) => self.send('hub', { cards: list, gone }),
    async all(session = 'phone') {
      const held: (Card | { id: string; gone: true })[] = [];
      for (let since = 0, more = true; more;) {
        const { body } = await self.send(session, undefined, `?since=${since}&epoch=epoch-one`);
        held.push(...body.cards);
        ({ cursor: since, more } = body);
      }
      return held;
    },
  };
  return self;
}

describe('cards', () => {
  it('go from a hub to a device as they were, and the same card again writes nothing', async () => {
    const hub = server();
    const first = await hub.put([card(1), card(2)]);
    expect([first.status, first.body]).toMatchObject([200, { taken: 2, refused: [], cursor: 2 }]);
    expect(await hub.all()).toEqual([card(1), card(2)]);
    // A lost answer is sent again.
    expect((await hub.put([card(1), card(2)])).body).toMatchObject({ taken: 2, cursor: 2 });
    await hub.put([card(2, { title: 'Made-up, renamed' })]);
    expect((await hub.send('phone', undefined, '?since=2&epoch=epoch-one')).body.cards).toEqual([card(2, { title: 'Made-up, renamed' })]);
    expect((await hub.send('phone', undefined, '?since=2&epoch=another')).body).toMatchObject({ epoch: 'epoch-one', cards: [card(1), card(2, { title: 'Made-up, renamed' })] });
  });

  it('are removed by the hub, and a device that had them is told', async () => {
    const hub = server();
    await hub.put([card(1)]);
    await hub.put([], ['card-1', 'card-never']);
    expect(await hub.all()).toEqual([{ id: 'card-1', gone: true }]);
  });

  it('come only from a hub, and only to someone signed in', async () => {
    const hub = server();
    expect((await hub.send('phone', { cards: [card(1)] })).status).toBe(403);
    expect((await hub.send('', { cards: [card(1)] })).status).toBe(401);
    expect((await hub.send('', undefined)).status).toBe(401);
    expect(await hub.all()).toEqual([]);
  });

  it('keep only the listed fields, and every one left out is named', async () => {
    const hub = server();
    const bad: unknown[] = [
      card(1, { author: 'other' as 'ai' }),
      card(2, { kind: 'tool' as 'chat' }),
      card(3, { title: '' }),
      card(4, { snippet: 'x'.repeat(281) }),
      card(5, { links: ['person:person-1'] }),
      card(6, { date: 'March' }),
      card(7, { snippet: `made up ${'gh' + 'p_'}a1B2c3D4e5F6g7H8j9K0a1B2c3D4e5F6g7H8` }),
      card(8, { private: true }),
      { ...card(9), id: 'note-9' },
      card(10, { tags: Array.from({ length: 21 }, (_, i) => `t${i}`) }),
      { ...card(11), links: Array.from({ length: 50 }, (_, i) => `card:${'x'.repeat(70)}${i}`), snippet: 'y'.repeat(280), title: 'z'.repeat(200), tags: Array.from({ length: 20 }, () => 't'.repeat(40)) },
    ];
    const { body } = await hub.put([...bad, { ...card(12), content: 'the whole text stays on the PC' }]);
    expect(body.refused).toEqual(['card-1', 'card-2', 'card-3', 'card-4', 'card-5', 'card-6', 'card-7', 'card-8', 'note-9', 'card-10', 'card-11']);
    expect(await hub.all()).toEqual([card(12)]);
  });

  it('take back a card that turns private or holds a key', async () => {
    const hub = server();
    await hub.put([card(1), card(2)]);
    expect((await hub.put([card(1, { private: true }), card(2, { snippet: 'password: Tr0ub4dor!' })])).body.refused).toEqual(['card-1', 'card-2']);
    expect(await hub.all()).toEqual([{ id: 'card-1', gone: true }, { id: 'card-2', gone: true }]);
    gate.privateStays = false;
    await hub.put([card(1, { private: true })]);
    expect(await hub.all()).toContainEqual(card(1, { private: true }));
  });

  it('are refused with a key in an id or a link, and an id as the PC makes them is not one', async () => {
    const hub = server();
    const key = `${'gh' + 'p_'}a1B2c3D4e5F6g7H8j9K0a1B2c3D4e5F6g7H8`;
    const id = 'card-3f2a9c1be07d45aa61c08f1e';
    const { body } = await hub.put([card(1, { id: `card-${key}` }), card(2, { links: [`topic:${key}`] }), card(3, { id, links: [`card:${id}`] })]);
    expect([body.refused, body.taken]).toEqual([[`card-${key}`, 'card-2'], 1]);
  });

  it('stop at half of a day, so that notes still go, and can still be taken away', async () => {
    const hub = server();
    await hub.put([card(1)]);
    expect(hub.shared.spend(MAX_DAY / 2 - 2, Date.now())).toBe(true);
    expect((await hub.put([card(2)])).body).toEqual({ state: 'full' });
    expect(hub.shared.spend(100, Date.now())).toBe(true);
    expect((await hub.put([], ['card-1'])).body.cursor).toBe(2);
  });

  it('come in pages, thousands of them, and no more than a batch at a time', async () => {
    const hub = server();
    expect((await hub.put(Array.from({ length: CARD_BATCH + 1 }, (_, i) => card(i)))).status).toBe(400);
    for (let at = 0; at < 1600; at += CARD_BATCH) await hub.put(Array.from({ length: Math.min(CARD_BATCH, 1600 - at) }, (_, i) => card(at + i)));
    const page = (await hub.send('phone', undefined, '?since=0&epoch=')).body;
    expect([page.cards.length, page.more]).toEqual([CARD_BATCH, true]);
    expect(await hub.all()).toHaveLength(1600);
  });
});

describe('a private note', () => {
  const at = '2026-03-11T09:00:00.000Z';
  const note = (more: Record<string, unknown> = {}) => ({ id: 'note-1', createdAt: at, date: '2026-03-11', source: 'text', blocks: [{ id: 'b1', kind: 'original', by: 'me', text: 'made-up diary', at }], tags: [], links: [], handles: [], private: true, ...more });
  const push = async (shared: Shared, session: string, rows: WireRow[]) => {
    const send = async (body: object) => (await serveExchange(new Request('https://memoria.example/api/sync', { method: 'POST', headers: { [SESSION_HEADER]: session }, body: JSON.stringify({ device: `device-${session}-1`, version: 10, ...body }) }), { scopeOf: (s) => SESSIONS.get(s) ?? null, shared, taken: () => undefined })).json() as Promise<{ head: number; epoch: string; refused?: number; rows: WireRow[] }>;
    const { head } = await send({ epoch: null, since: 0 });
    return send({ epoch: head ? 'epoch-one' : null, since: head, push: { seq: 1, rows } });
  };
  const row = (value: object, p = 1): WireRow => ({ c: 'notes', p, v: JSON.stringify(value) });

  it('stays on the PC until the gate is opened, and then only up to 64 KB', async () => {
    const shared = new Shared(sqlite(), 'epoch-one');
    await push(shared, 'phone', [row({ id: 'note-0', blocks: [] }, 0)]);
    expect((await push(shared, 'hub', [row(note())])).refused).toBe(1);
    expect((await push(shared, 'hub', [row(note({ private: 'true' }))])).refused).toBe(1);
    gate.privateStays = false;
    const long = note({ id: 'note-2', blocks: [{ id: 'b1', kind: 'original', by: 'me', text: 'x'.repeat(PRIVATE_MAX), at }] });
    expect((await push(shared, 'hub', [row(note()), row(long, 2)])).refused).toBe(1);
    const held = (await push(shared, 'phone', [])).head;
    expect(held).toBe(2);
  });

  it('is shown to a hub as private, and a hub cannot take the mark off', async () => {
    gate.privateStays = false;
    const shared = new Shared(sqlite(), 'epoch-one');
    await push(shared, 'phone', [row(note())]);
    const seen = (await (await serveExchange(new Request('https://memoria.example/api/sync', { method: 'POST', headers: { [SESSION_HEADER]: 'hub' }, body: JSON.stringify({ device: 'device-hub-1', epoch: null, since: 0, version: 10 }) }), { scopeOf: (s) => SESSIONS.get(s) ?? null, shared, taken: () => undefined })).json() as { rows: WireRow[] });
    expect(JSON.parse(seen.rows[0]!.v!)).toMatchObject({ private: true });
    const { private: _, ...bare } = note({ tags: ['new'] });
    await push(shared, 'hub', [row(bare)]);
    const back = (await (await serveExchange(new Request('https://memoria.example/api/sync', { method: 'POST', headers: { [SESSION_HEADER]: 'phone' }, body: JSON.stringify({ device: 'device-two-1', epoch: null, since: 0, version: 10 }) }), { scopeOf: (s) => SESSIONS.get(s) ?? null, shared, taken: () => undefined })).json() as { rows: WireRow[] });
    expect(JSON.parse(back.rows.at(-1)!.v!)).toMatchObject({ private: true, tags: ['new'] });
  });
});

describe('what the screens make of cards', () => {
  const now = new Date(2026, 2, 11, 12);

  it('finds every word, titles first, and reads a time', () => {
    const cards = [card(1, { title: 'Site visit', snippet: 'made-up slab' }), card(2, { title: 'Slab strength', tags: ['Résumé'], date: '2026-03-10' }), card(3, { space: 'Kitchen', snippet: '' })];
    expect(searchCards(cards, 'slab', now).map((c) => c.id)).toEqual(['card-2', 'card-1']);
    expect(searchCards(cards, 'slab yesterday', now).map((c) => c.id)).toEqual(['card-2']);
    expect(searchCards(cards, '#resume', now).map((c) => c.id)).toEqual(['card-2']);
    expect(searchCards(cards, 'kitchen slab', now)).toEqual([]);
    expect(searchCards(cards, '  ', now)).toEqual([]);
  });

  it('joins them on the map to what they name, once, and to nothing that is not there', () => {
    const at = '2026-03-11T09:00:00.000Z';
    const mind: MindState = { nodes: [{ id: 'topic:slabs', kind: 'topic', label: 'Slabs', region: 'notes', pillar: 'none', createdAt: at, refId: 'slabs' }, { id: 'tag:Site', kind: 'tag', label: '#Site', region: 'mind', pillar: 'none', createdAt: at }], edges: [] };
    const map = withCards(mind, [card(1, { links: ['card:card-2', 'topic:slabs', 'note:gone'] }), card(2, { links: ['card:card-1'], tags: [], private: true })]);
    expect(map.nodes.map((n) => [n.id, n.private])).toEqual([['topic:slabs', undefined], ['tag:Site', undefined], ['card:card-1', undefined], ['card:card-2', true]]);
    expect(map.edges.map((e) => [e.source, e.target, e.kind])).toEqual([['card:card-1', 'card:card-2', 'links'], ['card:card-1', 'topic:slabs', 'links'], ['card:card-1', 'tag:Site', 'tagged']]);
    expect(mind.nodes).toHaveLength(2);
  });

  it('are listed under a note, a topic and a tag', () => {
    const cards = [card(1, { links: ['note:note-1'] }), card(2, { links: [], tags: ['Site'] })];
    expect(cardsOf(cards, 'note:note-1')).toEqual([cards[0]]);
    expect(cardsOf(cards, 'tag:site')).toEqual(cards);
    expect(cardLine(card(3, { kind: 'file', private: true }))).toMatch(/^File · Civil Engineering · .*2025.* · Private$/);
    expect([cardSize(undefined), cardSize(182_044), cardSize(3_400_000)]).toEqual(['', 'about 182 KB', 'about 3.4 MB']);
  });
});
