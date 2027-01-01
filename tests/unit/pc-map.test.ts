// The light map of the PC and the questions a phone may put to it (docs/sync/hub.md, sections 7 and 8). All made up.
import { describe, expect, it, vi } from 'vitest';
import { MOST_TOPICS, readActive, readAsk, readMap, readNote, readText, type PcTopic } from '../../src/core/pc-map';
import type { Scope } from '../../src/core/shared';
import { ago, beside, doing, drawn, findTopics, topicsOf } from '../../src/regions/mind/pc-view';
import { PcMaps, QUIET_MS, Reach, serveMap, type Line } from '../../worker/pc';
import { SESSION_HEADER, Shared } from '../../worker/sync';
import { sqlite } from './helpers';

const SESSIONS = new Map<string, Scope>([['phone', 'pocket'], ['hub', 'knowledge']]);
const topic = (id: string, more: Partial<PcTopic> = {}): PcTopic => ({ id, name: id.split(':')[1]!, kind: id.split(':')[0] as PcTopic['kind'], ...(id.startsWith('area:') ? {} : { in: 'area:Orchard' }), notes: 3, last: '2026-12-01', ...more });
const MAP = { topics: [topic('area:Orchard', { notes: 9 }), topic('project:Trees'), topic('subject:pruning'), topic('subject:knife')], links: [['project:Trees', 'subject:pruning', 4], ['subject:knife', 'project:Trees', 7]] };
const KEY = 'gh' + 'p_a1B2c3D4e5F6g7H8j9K0a1B2c3D4e5F6g7H8';
const ID = `eng_${'0'.repeat(25)}1`;

function server() {
  const shared = new Shared(sqlite(), 'epoch-one');
  const maps = new PcMaps(sqlite(), shared);
  return {
    maps, shared,
    async send(session: string, body?: unknown, have = '', length?: number) {
      const response = await serveMap(new Request(`https://memoria.example/api/map?have=${have}`, { method: body === undefined ? 'GET' : 'POST', headers: { [SESSION_HEADER]: session, 'Content-Length': String(length ?? JSON.stringify(body ?? '').length) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), { scopeOf: (s) => SESSIONS.get(s) ?? null, maps });
      return { status: response.status, body: (await response.json()) as Record<string, unknown> };
    },
  };
}

describe('the map', () => {
  it('goes from the hub to a device as it was, and a device that has it is told so and nothing else', async () => {
    const s = server();
    expect((await s.send('phone')).body).toMatchObject({ topics: [], links: [] });
    expect(await s.send('hub', MAP)).toEqual({ status: 200, body: { topics: 4, links: 2 } });
    const { body } = await s.send('phone');
    expect(body).toMatchObject(MAP);
    expect((await s.send('phone', undefined, String(body.tag))).body).toEqual({ tag: body.tag, same: true });
    await s.send('hub', MAP);
    expect((await s.send('phone')).body.tag).toBe(body.tag);
    await s.send('hub', { ...MAP, links: [] });
    expect((await s.send('phone', undefined, String(body.tag))).body).toMatchObject({ links: [] });
    s.maps.erase();
    expect((await s.send('phone')).body).toMatchObject({ topics: [] });
  });

  it('comes only from a hub and goes only to someone signed in', async () => {
    const s = server();
    expect((await s.send('phone', MAP)).status).toBe(403);
    expect((await s.send('', MAP)).status).toBe(401);
    expect((await s.send('')).status).toBe(401);
    expect((await s.send('hub', { topics: 'x' })).status).toBe(400);
    expect((await s.send('hub', MAP, '', 10_000_000)).status).toBe(400);
    expect((await s.send('hub', { topics: Array(MOST_TOPICS + 1).fill(topic('area:A')), links: [] })).status).toBe(400);
  });

  it('can always be taken away, also on a day whose writes are used', async () => {
    const s = server();
    await s.send('hub', MAP);
    s.shared.spend = () => false;
    expect((await s.send('hub', { ...MAP, links: [] })).body).toEqual({ state: 'full' });
    expect((await s.send('hub', { topics: [], links: [] })).body).toEqual({ topics: 0, links: 0 });
    expect((await s.send('phone')).body).toMatchObject({ topics: [] });
  });

  it('never takes a key or a list of people, nor what hangs on one', async () => {
    const s = server();
    await s.send('hub', { topics: [...MAP.topics, topic('subject:x', { name: KEY }), topic(`subject:${KEY}`, { name: 'fine' }), topic('area:Contacts'), topic('subject:aunt', { in: 'area:Contacts' }), { ...topic('subject:more'), text: 'words' }], links: [...MAP.links, ['subject:x', 'subject:knife', 2]] });
    const { body } = await s.send('phone');
    expect((body.topics as PcTopic[]).map((t) => t.id)).toEqual(['area:Orchard', 'project:Trees', 'subject:pruning', 'subject:knife', 'subject:more']);
    expect(body.links).toEqual(MAP.links);
    expect(JSON.stringify(body)).not.toContain('words');
  });

  it('is drawn with each topic in its area and beside what goes with it', () => {
    const map = readMap(MAP)!;
    expect(beside(map, 'project:Trees').map((t) => t.id)).toEqual(['subject:knife', 'subject:pruning']);
    expect(findTopics(map, 'PRUN').map((t) => t.id)).toEqual(['subject:pruning']);
    const { nodes, edges } = drawn(map);
    expect([nodes.length, edges.length]).toEqual([4, 5]);
    expect(new Set(nodes.map((n) => n.pillar)).size).toBe(1);
  });
});

describe('what may be asked', () => {
  it('is reading, in three forms, and nothing more', () => {
    expect(readAsk({ do: 'notes', topic: '', from: 0, limit: 9999 })).toEqual({ do: 'notes', topic: '', from: 0 });
    expect(readAsk({ do: 'search', words: 'made up' })).toEqual({ do: 'search', words: 'made up' });
    expect(readAsk({ do: 'read', id: ID, include_other: true })).toEqual({ do: 'read', id: ID });
    for (const bad of [null, {}, { do: 'write' }, { do: 'read', id: '../x' }, { do: 'notes', topic: 'file:C', from: 0 }, { do: 'notes', topic: '', from: -1 }, { do: 'search', words: ' ' }, { do: 'search', words: 'x'.repeat(201) }]) expect(readAsk(bad)).toBeNull();
  });
  it('answers are read as text from outside', () => {
    expect(readNote({ engram_id: 'x' })).toBeNull();
    expect(readText({ engram_id: ID, title: 'T', author_role: 'ai', text: 'made up', links: [{ engram_id: ID, title: 'L' }, {}] })).toMatchObject({ by: 'ai', text: 'made up', links: [{ id: ID, title: 'L' }] });
  });
});

const AT = Date.parse('2026-12-20T10:00:00Z');
const LIVING = [{ space: 'Orchard', project: 'Trees', last: AT, files: [{ name: 'pruning.md', last: AT, edited: true }] }];
describe('what is being worked on', () => {
  it('is kept by name and time alone, without a key, a path or people', async () => {
    const s = server();
    await s.send('hub', { ...MAP, living: [{ ...LIVING[0]!, agents: ['An agent'], path: 'D:/made/up', files: [...LIVING[0]!.files, { name: `${KEY}.txt`, last: AT, edited: false }, { name: 'contacts.csv', last: AT, edited: false }, 'x'] }, { space: 'Orchard', project: 'People', last: AT, files: [] }] });
    const { body } = await s.send('phone');
    expect(body.living).toEqual(LIVING);
    await s.send('hub', { topics: [], links: [], living: [] });
    expect((await s.send('phone')).body.living).toEqual([]);
  });

  it('says what an agent is at only while it is', () => {
    const { projects, recent } = readActive({ projects: LIVING, recent: [{ at: AT, agent: 'An agent', action: 'edit', name: 'pruning.md', space: 'Orchard', project: 'Trees', command: 'x' }, { at: AT }] });
    expect(recent).toHaveLength(1);
    expect(JSON.stringify(recent)).not.toContain('command');
    expect(doing(projects[0]!, recent, AT + 60_000)).toBe('An agent is editing pruning.md');
    expect(doing(projects[0]!, recent, AT + 300_000)).toBe('');
    expect([ago(AT, AT), ago(AT, AT + 300_000), ago(AT, AT + 7_200_000), ago(AT, AT + 86_400_000)]).toEqual(['now', '5 min ago', '2 h ago', '1 day ago']);
  });

  it('gives a note its area, project, subjects and tags, and keeps tags out of the drawing', () => {
    const map = { ...readMap({ ...MAP, topics: [...MAP.topics, topic('project:Orchard/Trees'), { ...topic('area:x'), id: 'tag:harvest', name: 'harvest', kind: 'tag' }] })! };
    const note = readNote({ engram_id: ID, title: "The knife's edge, and re-pruning", space_name: 'Orchard', subproject: 'Trees', tags: ['harvest', 'layer:x'] })!;
    expect(note.tags).toEqual(['harvest']);
    expect(topicsOf(map, note).map((t) => t.id)).toEqual(['area:Orchard', 'subject:knife', 'project:Orchard/Trees', 'tag:harvest']);
    expect(drawn(map).nodes.some((n) => n.id === 'tag:harvest')).toBe(false);
  });
});

class Fake implements Line {
  sent: string[] = [];
  kept: unknown;
  constructor(private readonly reply?: (line: Fake, asked: { n: string }) => void) {}
  send(text: string) { this.sent.push(text); this.reply?.(this, JSON.parse(text)); }
  close() {}
  serializeAttachment(v: unknown) { this.kept = v; }
  deserializeAttachment() { return this.kept; }
}

describe('the line to the PC', () => {
  const ASK = { do: 'read', id: ID };
  it('passes a question to the PC and its answer back, unread', async () => {
    const pc: Reach<Fake> = new Reach<Fake>(() => [line], () => null);
    const line = new Fake((l, { n }) => pc.said(l, `${n} ok\n{"text":"a\\nb"}`));
    expect(pc.on).toBe(false);
    pc.opened(line);
    const got = await pc.ask(ASK);
    expect([got.status, await got.text()]).toEqual([200, '{"text":"a\\nb"}']);
    expect(got.headers.get('Cache-Control')).toBe('no-store');
    expect(JSON.parse(line.sent[0]!)).toMatchObject({ ask: ASK });
    expect((await pc.ask({ do: 'erase' })).status).toBe(400);
    expect(line.sent).toHaveLength(1);
  });

  it('is off when the PC has not been heard for a while, however open the line looks', async () => {
    let now = 1_000_000;
    let ping: number | null = null;
    const line = new Fake();
    const pc = new Reach<Fake>(() => [line], () => ping, () => now);
    pc.opened(line);
    expect(pc.on).toBe(true);
    now += QUIET_MS;
    expect(pc.on).toBe(false);
    expect((await pc.ask(ASK)).status).toBe(503);
    ping = now - 1000;
    expect(pc.on).toBe(true);
  });

  it('takes an answer only from the line it asked, and says so when none comes', async () => {
    vi.useFakeTimers();
    try {
      const other = new Fake();
      const line = new Fake((_, { n }) => pc.said(other, `${n} ok\n"wrong"`));
      const pc = new Reach<Fake>(() => [line], () => null, () => 5, 1000);
      pc.opened(line);
      const waiting = pc.ask(ASK);
      await vi.advanceTimersByTimeAsync(1000);
      expect((await waiting).status).toBe(504);
      const cut = pc.ask(ASK);
      pc.gone(line);
      expect((await cut).status).toBe(504);
    } finally {
      vi.useRealTimers();
    }
  });

  it('tells a note that is gone from one that could not be read, and holds only a few questions', async () => {
    const said: string[] = ['no\ngone', 'no\nC:\\made\\up\\path', 'no'];
    const pc: Reach<Fake> = new Reach<Fake>(() => [line], () => null);
    const line = new Fake((l, { n }) => { const next = said.shift(); if (next) pc.said(l, `${n} ${next}`); });
    pc.opened(line);
    expect((await pc.ask(ASK)).status).toBe(404);
    const failed = await pc.ask(ASK);
    expect([failed.status, await failed.text()]).toEqual([502, '{"message":"Your PC could not read that now."}']);
    expect((await pc.ask(ASK)).status).toBe(502);
    const out = Array.from({ length: 8 }, () => pc.ask(ASK));
    expect((await pc.ask(ASK)).status).toBe(429);
    pc.gone(line);
    await Promise.all(out);
  });
});
