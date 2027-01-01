// What each reader of the shared copy gets. A phone or web session takes everything; a hub takes and writes only what
// is knowledge. No hub can sign in yet: here the server is told that a session is one. Every record is made up.
import { describe, expect, it } from 'vitest';
import { LISTS } from '../../src/core/data-adapter';
import type { Scope, SyncAnswer, SyncRequest, WireRow } from '../../src/core/shared';
import { serveExchange, SESSION_HEADER, Shared } from '../../worker/sync';
import { sqlite } from './helpers';

const SESSIONS = new Map<string, Scope>([['phone', 'pocket'], ['hub', 'knowledge']]);

function server() {
  const self = {
    shared: new Shared(sqlite(), 'epoch-one'),
    async send(session: string, more: Record<string, unknown> = {}) {
      const body = { device: `device-${session || 'none'}-1`, epoch: null, since: 0, version: 10, ...more };
      const request = new Request('https://memoria.example/api/sync', { method: 'POST', headers: { [SESSION_HEADER]: session }, body: JSON.stringify(body) });
      const response = await serveExchange(request, { scopeOf: (s) => SESSIONS.get(s) ?? null, shared: self.shared, taken: () => undefined });
      return { status: response.status, body: (await response.json()) as Extract<SyncAnswer, { state: 'ok' }> };
    },
    /** A push from a device that has seen everything. */
    async push(session: string, rows: WireRow[], more: Partial<SyncRequest> & Record<string, unknown> = {}) {
      const head = await self.head();
      return self.send(session, { epoch: head ? 'epoch-one' : null, since: head, push: { seq: 1, rows }, ...more });
    },
    head: async () => (await self.send('phone')).body.head,
    /** Every row one reader is given, page by page. */
    async read(session: string, more: Record<string, unknown> = {}) {
      const rows: WireRow[] = [];
      for (let since = 0, again = true; again;) {
        const { body } = await self.send(session, { epoch: null, since, ...more });
        rows.push(...body.rows.map(({ c, p, v }) => ({ c, p, v })));
        ({ cursor: since, more: again } = body);
      }
      return rows;
    },
  };
  return self;
}

const row = (c: string, p: number, value: Record<string, unknown>): WireRow => ({ c, p, v: JSON.stringify(value) });
const at = '2026-03-11T09:00:00.000Z';

const note = row('notes', 1, { id: 'note-1', createdAt: at, date: '2026-03-11', source: 'text', blocks: [{ id: 'b1', kind: 'original', by: 'me', text: 'made-up words', at }], tags: ['site'], links: ['Slabs'], handles: [] });
const topic = row('topics', 1, { id: 'topic-slabs', name: 'Slabs', also: [], createdAt: at });
const link = (p: number, to: string, state = 'linked') => row('noteLinks', p, { id: `note-1>${to}`, noteId: 'note-1', to, state, by: 'rule', why: 'Shares POCKET-project-name', at });
/** A hub's own heartbeat row carries the hub's id. */
const beat = row('core.devices', 1, { id: 'hub', name: 'Made-up PC', kind: 'pc', lastSeen: at });
/** One of each of the five kinds: note, tag, link, mute_tombstone, heartbeat. */
const knowledge = [note, topic, link(1, 'topic:topic-slabs'), link(2, 'note:note-2', 'dismissed'), beat];

/** A row for every list that is not knowledge, and for targets and kinds nobody knows. */
const pocket: WireRow[] = [
  ...LISTS.filter((c) => !['notes', 'topics', 'noteLinks', 'core.devices', 'people', 'mind.nodes', 'mind.edges'].includes(c)).map((c) => row(c, 7, { id: `POCKET-${c}`, title: `POCKET-${c}` })),
  row('settings', 8, { note: 'POCKET-settings' }),
  row('priority', 1, { title: 'POCKET-priority' }),
  row('core.access', 1, { read: 'POCKET-access' }),
  row('zzz.unknown', 1, { id: 'POCKET-unknown', title: 'POCKET-unknown' }),
  row('mind.nodes', 1, { id: 'task:POCKET-1', kind: 'task', label: 'POCKET-task' }),
  row('mind.nodes', 2, { id: 'workout:POCKET-2', kind: 'workout', label: 'POCKET-workout' }),
  row('mind.nodes', 3, { id: 'hub:POCKET-3', kind: 'hub', label: 'POCKET-hub' }),
  row('mind.edges', 1, { id: 'e1', source: 'task:POCKET-1', target: 'hub:POCKET-3', kind: 'belongs' }),
  link(10, 'project:POCKET-project'),
  link(11, 'task:POCKET-task'),
  link(12, 'workout:POCKET-workout', 'dismissed'),
  link(13, 'zzz:POCKET-unknown'),
  link(14, 'topic:topic-slabs', 'POCKET-state'),
];

describe('a phone or web session', () => {
  it('gets every row back as it was sent, byte for byte, as before', async () => {
    const hub = server();
    const rows = [...knowledge, ...pocket];
    expect((await hub.push('phone', rows)).body).toMatchObject({ applied: true });
    const back = await hub.read('phone');
    expect(back).toHaveLength(rows.length);
    expect(back).toEqual(rows);
  });

  it('is taken as a phone or web session by a request of the old shape, with or without words about its scope', async () => {
    const hub = server();
    await hub.push('phone', [...knowledge, ...pocket]);
    const old = await hub.read('phone');
    expect(await hub.read('phone', { scope: 'knowledge', kind: 'phone' })).toEqual(old);
    expect(old).toHaveLength(knowledge.length + pocket.length);
  });
});

describe('a hub', () => {
  const filled = async () => {
    const hub = server();
    await hub.push('phone', [...knowledge, ...pocket]);
    return hub;
  };

  it('is given the five kinds and nothing of the rest, not an ID or a title', async () => {
    const hub = await filled();
    const rows = await hub.read('hub');
    expect(rows.filter((r) => r.v !== null).map((r) => `${r.c}|${r.p}`).sort()).toEqual(knowledge.map((r) => `${r.c}|${r.p}`).sort());
    expect(JSON.stringify(rows)).not.toContain('POCKET');
    // A link's reason can name a project or a person, so it is left behind.
    expect(rows.filter((r) => r.c === 'noteLinks' && r.v !== null).map((r) => JSON.parse(r.v!).why)).toEqual(['', '']);
    expect(rows.find((r) => r.c === 'notes')!.v).toBe(note.v);
  });

  it('gets nothing more by asking for pocket scope or calling itself a phone', async () => {
    const hub = await filled();
    expect(await hub.read('hub', { scope: 'pocket', kind: 'phone' })).toEqual(await hub.read('hub'));
  });

  it('is told that a row is gone when it is removed, or stops being knowledge', async () => {
    const hub = await filled();
    const head = await hub.head();
    await hub.push('phone', [{ c: 'notes', p: 1, v: null }, link(1, 'project:POCKET-moved'), { c: 'focus.tasks', p: 7, v: null }]);
    const { body } = await hub.send('hub', { epoch: 'epoch-one', since: head });
    expect(body.rows.map(({ c, p, v }) => ({ c, p, v }))).toEqual([{ c: 'notes', p: 1, v: null }, { c: 'noteLinks', p: 1, v: null }]);
  });

  it('writes each of the five kinds, and the phone gets them', async () => {
    const hub = server();
    await hub.push('phone', [row('settings', 1, {})]);
    expect((await hub.push('hub', knowledge)).body).toMatchObject({ applied: true });
    const back = await hub.read('phone');
    for (const sent of knowledge.filter((r) => r.c !== 'noteLinks')) expect(back).toContainEqual(sent);
    expect(back.filter((r) => r.c === 'noteLinks').map((r) => JSON.parse(r.v!))).toEqual(knowledge.filter((r) => r.c === 'noteLinks').map((r) => ({ ...JSON.parse(r.v!), why: '' })));
  });

  it.each([
    ...pocket.map((r) => [`${r.c} ${r.p}`, r] as const),
    ['a person', row('people', 1, { id: 'person-1', name: 'Made Up' })] as const,
    ['a link to a person', link(20, 'person:person-1')] as const,
    ['something that is not a record', { c: 'notes', p: 30, v: 'not json' }] as const,
  ])('may not write %s', async (_, sent) => {
    const hub = server();
    await hub.push('phone', [row('settings', 1, {})]);
    const before = await hub.read('phone');
    // One refused row refuses the whole push.
    const { status } = await hub.push('hub', [row('notes', 40, { id: 'note-40', blocks: [] }), sent]);
    expect([400, 403]).toContain(status);
    expect(await hub.read('phone')).toEqual(before);
  });

  it('cannot remove or write over a row it cannot see', async () => {
    const hub = await filled();
    const before = await hub.read('phone');
    for (const sent of [{ c: 'noteLinks', p: 10, v: null }, link(10, 'note:note-2'), { c: 'focus.tasks', p: 7, v: null }, { c: 'mind.nodes', p: 1, v: null }]) {
      expect((await hub.push('hub', [sent])).status).toBe(403);
    }
    expect(await hub.read('phone')).toEqual(before);
  });

  it('keeps what it was not shown when it rewrites a row', async () => {
    const hub = server();
    await hub.push('phone', [link(1, 'note:note-2'), row('notes', 2, { id: 'note-2', blocks: [], laterField: 'POCKET-later' })]);
    const seen = await hub.read('hub');
    expect(JSON.stringify(seen)).not.toContain('POCKET');
    const changed = seen.map((r) => ({ ...r, v: JSON.stringify({ ...JSON.parse(r.v!), ...(r.c === 'notes' ? { tags: ['new'] } : { state: 'dismissed' }) }) }));
    expect((await hub.push('hub', changed)).body).toMatchObject({ applied: true });
    const [kept, held] = await hub.read('phone');
    expect(JSON.parse(kept!.v!)).toMatchObject({ state: 'dismissed', why: 'Shares POCKET-project-name' });
    expect(JSON.parse(held!.v!)).toMatchObject({ tags: ['new'], laterField: 'POCKET-later' });
  });

  it('writes and removes no device row but its own', async () => {
    const hub = server();
    const phone = row('core.devices', 2, { id: 'device-phone', name: 'Made-up phone', kind: 'phone', lastSeen: at });
    await hub.push('phone', [phone]);
    const another = { id: 'device-pc', name: 'x', kind: 'pc', lastSeen: at };
    for (const sent of [row('core.devices', 2, { ...another, id: 'device-phone' }), { c: 'core.devices', p: 2, v: null }, row('core.devices', 3, another)]) {
      expect((await hub.push('hub', [sent])).status).toBe(403);
    }
    expect((await hub.push('hub', [beat])).body).toMatchObject({ applied: true });
    expect((await hub.push('hub', [{ c: 'core.devices', p: beat.p, v: null }])).body).toMatchObject({ applied: true });
    expect(await hub.read('phone')).toContainEqual(phone);
    expect(hub.shared.pcReady).toBe(false);
  });

  it('writes only into a copy of its own version, never raises it, and never in parts', async () => {
    const empty = server();
    expect((await empty.push('hub', [note])).body).toMatchObject({ applied: false });
    const hub = server();
    await hub.push('phone', [row('settings', 1, {})]);
    for (const version of [11, 9]) expect((await hub.push('hub', [note], { version })).body.applied).not.toBe(true);
    // A phone on the copy's version still syncs.
    expect((await hub.send('phone')).body).toMatchObject({ state: 'ok', version: 10 });
    const head = await hub.head();
    expect((await hub.send('hub', { epoch: 'epoch-one', since: head, push: { seq: 1, rows: [note], part: { id: 'part-0001', index: 0, last: true } } })).status).toBe(403);
  });

  it('is not the PC that readies the copy for the other devices', async () => {
    const hub = server();
    await hub.push('phone', [note]);
    await hub.send('hub', { kind: 'pc' });
    await hub.push('hub', [topic], { kind: 'pc' });
    expect(hub.shared.pcReady).toBe(false);
  });
});

describe('a hub’s edit', () => {
  const block = (id: string, text: string, by = 'me') => ({ id, kind: id === 'b1' ? 'original' : 'thought', by, text, at });
  const stored = { id: 'note-1', createdAt: at, date: '2026-03-11', source: 'voice', durationSec: 4, blocks: [block('b1', 'made-up words'), block('b2', 'an AI’s answer', 'ai')], tags: [], links: [], handles: [], laterField: 'POCKET-later' };
  const filled = async () => {
    const hub = server();
    await hub.push('phone', [row('notes', 1, stored), topic]);
    return hub;
  };
  const edit = (change: Record<string, unknown>) => {
    const { laterField: _, ...shown } = stored;
    return row('notes', 1, { ...shown, ...change });
  };
  const note1 = async (hub: ReturnType<typeof server>) => JSON.parse((await hub.read('phone')).find((r) => r.c === 'notes' && r.p === 1)!.v!);

  it('may add blocks and change what is not a block, keeping what it was not shown', async () => {
    const hub = await filled();
    const more = [...stored.blocks, block('b3', 'typed on the PC'), block('b4', 'a new answer', 'ai')];
    expect((await hub.push('hub', [edit({ blocks: more, tags: ['site'] })])).body).toMatchObject({ applied: true });
    expect(await note1(hub)).toEqual({ ...stored, blocks: more, tags: ['site'] });
  });

  it.each([
    ['drops a block', [block('b1', 'made-up words')]],
    ['rewrites a block', [block('b1', 'other words'), block('b2', 'an AI’s answer', 'ai')]],
    ['makes an AI’s words the person’s', [block('b1', 'made-up words'), block('b2', 'an AI’s answer', 'me')]],
    ['changes when a block was written', [block('b1', 'made-up words'), { ...block('b2', 'an AI’s answer', 'ai'), at: '2027-01-01T00:00:00.000Z' }]],
    ['has no list of blocks', 'none'],
  ])('is refused whole when it %s', async (_, blocks) => {
    const hub = await filled();
    expect((await hub.push('hub', [topic, edit({ blocks })])).status).toBe(403);
    expect(await note1(hub)).toEqual(stored);
  });

  it('may not put another record where one is, or a second one under an id that is taken', async () => {
    const hub = await filled();
    for (const sent of [row('notes', 1, { ...stored, id: 'note-other' }), row('notes', 9, { ...stored, blocks: [block('b1', 'other words')] }), row('topics', 9, { id: 'topic-slabs', name: 'Again', also: [], createdAt: at })]) {
      expect((await hub.push('hub', [sent])).status, sent.v!).toBe(403);
    }
    expect(await note1(hub)).toEqual(stored);
  });

  it.each([
    ['holds a key', { blocks: [...stored.blocks, block('b3', `zzleak ${'gh' + 'p_'}a1B2c3D4e5F6g7H8j9K0a1B2c3D4e5F6g7H8`)] }],
    ['holds a password in words', { blocks: [...stored.blocks, block('b3', 'zzleak password: Tr0ub4dor!')] }],
    ['is marked private', { private: true }],
    ['is marked redacted', { redacted: true }],
    ['is by someone else', { author_role: 'other' }],
  ])('leaves out a row that %s, whatever fields it has, and takes the rest', async (_, change) => {
    const hub = await filled();
    const { body } = await hub.push('hub', [edit(change), row('notes', 2, { id: 'note-2', blocks: [] })]);
    expect(body).toMatchObject({ applied: true, refused: 1 });
    expect(await note1(hub)).toEqual(stored);
    expect(JSON.stringify(await hub.read('phone'))).not.toContain('zzleak');
  });

  it('may not remove a note: the row is left out and counted, and the rest is taken', async () => {
    const hub = await filled();
    const { status, body } = await hub.push('hub', [{ c: 'notes', p: 1, v: null }, row('notes', 2, { id: 'note-2', blocks: [] })]);
    expect([status, body]).toMatchObject([200, { applied: true, refused: 1 }]);
    expect(await note1(hub)).toEqual(stored);
    expect((await hub.read('phone')).some((r) => r.c === 'notes' && r.p === 2)).toBe(true);
    // The same push again leaves it out again, and still nothing is removed.
    expect((await hub.push('hub', [{ c: 'notes', p: 1, v: null }])).body).toMatchObject({ applied: true, refused: 1 });
  });

  it('may take away again a note it sent, and only while nobody has written in it', async () => {
    const hub = server();
    const sent = (id: string, ...blocks: string[]) => ({ ...stored, id, blocks: blocks.map((b) => block(b, 'made-up words')) });
    await hub.push('phone', [
      row('notes', 1, sent('cortex-1', 'eng_1', 'eng_2')),
      row('notes', 2, sent('cortex-2', 'eng_1', 'b1')),
      row('notes', 3, sent('note-3', 'eng_1')),
      row('notes', 4, sent('cortex-4')),
    ]);
    const { body } = await hub.push('hub', [1, 2, 3, 4].map((p) => ({ c: 'notes', p, v: null })));
    expect(body).toMatchObject({ applied: true, refused: 3, refusedRows: [['notes', 2], ['notes', 3], ['notes', 4]] });
    expect((await hub.read('phone')).filter((r) => r.c === 'notes' && r.v !== null).map((r) => r.p)).toEqual([2, 3, 4]);
  });

  it('is told the smallest and largest place of each list, the rows it cannot see counted', async () => {
    const hub = server();
    await hub.push('phone', [note, topic, link(4, 'topic:topic-slabs'), link(9, 'project:POCKET-project')]);
    const { body } = await hub.send('hub');
    expect(body).toMatchObject({ places: { notes: [1, 1], topics: [1, 1], noteLinks: [4, 9], 'core.devices': null } });
    // A phone is told nothing new.
    expect((await hub.send('phone')).body).not.toHaveProperty('places');
  });
});

describe('what a hub meets on the server', () => {
  it('is refused the place of a row nobody can read, and told which', async () => {
    const hub = server();
    const broken = [{ c: 'notes', p: 1, v: 'not json' }, { c: 'topics', p: 1, v: '"words alone"' }, { c: 'noteLinks', p: 1, v: '[1]' }];
    await hub.push('phone', broken);
    const { status, body } = await hub.push('hub', [note, { c: 'topics', p: 1, v: null }, link(1, 'note:note-2')]);
    expect([status, body]).toMatchObject([200, { refused: 3, refusedRows: [['notes', 1], ['topics', 1], ['noteLinks', 1]] }]);
    expect(await hub.read('phone')).toEqual(broken);
  });

  it('is shown no device row but its own', async () => {
    const hub = server();
    const phone = row('core.devices', 2, { id: 'device-phone', name: 'POCKET-phone', kind: 'phone', lastSeen: at });
    await hub.push('phone', [beat, phone]);
    const seen = await hub.read('hub');
    expect(seen).toEqual([beat, { c: 'core.devices', p: 2, v: null }]);
  });

  it('looks once for the ids that are taken, however many notes are pushed into however large a copy', () => {
    const db = sqlite();
    let looks = 0;
    const shared = new Shared({ ...db, all: (query: string, ...values: unknown[]) => ((looks += query.includes('json_extract') ? 1 : 0), db.all(query, ...(values as never[]))) }, 'epoch-one');
    const many = (from: number, count: number) => Array.from({ length: count }, (_, i) => row('notes', from + i, { id: `note-${from + i}`, blocks: [] }));
    let head = 0;
    for (let i = 0; i < 12; i += 1) {
      const answer = shared.exchange({ device: 'device-phone', epoch: i ? 'epoch-one' : null, since: head, version: 10, push: { seq: i + 1, rows: many(i * 1000, 1000) } }) as Extract<SyncAnswer, { state: 'ok' }>;
      head = answer.head;
    }
    const answer = shared.exchange({ device: 'device-hub', epoch: 'epoch-one', since: head, version: 10, push: { seq: 1, rows: many(12_000, 1000) } }, Date.now(), 'knowledge', 'hub');
    expect([head, answer]).toMatchObject([12_000, { applied: true, head: 13_000 }]);
    expect(looks).toBe(1);
  }, 60_000);
});

describe('a session the server does not know', () => {
  it('is refused, whatever it says about itself', async () => {
    const hub = server();
    for (const session of ['', 'someone']) expect((await hub.send(session, { kind: 'pc', scope: 'pocket' })).status).toBe(401);
  });
});
