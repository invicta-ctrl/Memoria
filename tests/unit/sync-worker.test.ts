// `POST /api/sync` as the Durable Object answers it, over a real Shared on node:sqlite. What needs Cloudflare (the
// Worker's order of checks and the live connection) is tested in tests/e2e/sync.spec.ts.
import { describe, expect, it, vi } from 'vitest';
import { MAX_DAY, MAX_ROW, type SyncRequest, PRIVATE_STAYS } from '../../src/core/shared';
import { MAX_BODY, serveExchange, SESSION_HEADER, Shared } from '../../worker/sync';
import { sqlite } from './helpers';

const push = (rows: { c: string; p: number; v: string | null }[]): SyncRequest => ({ device: 'device-one', epoch: null, since: 0, version: 8, push: { seq: 1, rows } });
const note = (text: string) => ({ c: 'notes', p: 0, v: JSON.stringify({ id: 'note-1', text }) });

function server() {
  const self = {
    shared: new Shared(sqlite(), 'epoch-one'),
    told: [] as [number, string][],
    sessions: new Set(['session-one']),
    async send(body: unknown, session = 'session-one', headers: Record<string, string> = {}) {
      const request = new Request('https://memoria.example/api/sync', { method: 'POST', headers: { [SESSION_HEADER]: session, ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
      const response = await serveExchange(request, { scopeOf: (s) => (self.sessions.has(s) ? 'pocket' : null), shared: self.shared, taken: (head, device) => self.told.push([head, device]) });
      expect([response.headers.get('Cache-Control'), response.headers.get('X-Content-Type-Options')]).toEqual(['no-store', 'nosniff']);
      return { status: response.status, body: (await response.json()) as Record<string, unknown> };
    },
  };
  return self;
}

describe('the exchange over HTTP', () => {
  it('takes a push and tells the others once', async () => {
    const hub = server();
    expect((await hub.send(push([note('made up')]))).body).toMatchObject({ state: 'ok', applied: true, head: 1 });
    expect(hub.told).toEqual([[1, 'device-one']]);
    // Only reading tells nobody.
    expect((await hub.send({ device: 'device-two', epoch: null, since: 0, version: 8 })).body).toMatchObject({ state: 'ok', applied: false });
    expect(hub.told).toHaveLength(1);
  });

  it('refuses without a session, and takes nothing', async () => {
    const hub = server();
    expect((await hub.send(push([note('made up')]), 'another')).status).toBe(401);
    expect((await hub.send(push([note('made up')]), '')).status).toBe(401);
    expect((await hub.send({ device: 'device-two', epoch: null, since: 0, version: 8 })).body).toMatchObject({ head: 0, rows: [] });
  });

  it('refuses a body it cannot take with 400 and a message', async () => {
    const hub = server();
    for (const body of ['not json', 'null', { device: 'x' }, push([{ c: 'people', p: 0, v: '{}' }])]) {
      expect(await hub.send(body)).toMatchObject({ status: 400, body: { message: expect.any(String) } });
    }
    expect((await hub.send('x'.repeat(MAX_BODY + 1))).status).toBe(400);
    expect((await hub.send('{}', 'session-one', { 'Content-Length': String(MAX_BODY + 1) })).status).toBe(400);
    expect(hub.told).toEqual([]);
  });

  it('counts a record in bytes, so one too large for the database is refused, not failed', async () => {
    const hub = server();
    // Under the limit in characters, three times over it in bytes.
    const wide = 'ñ€'.repeat(MAX_ROW / 2 - 100);
    expect(wide.length).toBeLessThan(MAX_ROW);
    expect((await hub.send(push([{ c: 'notes', p: 0, v: wide }]))).status).toBe(400);
    expect((await hub.send(push([{ c: 'notes', p: 0, v: 'a'.repeat(MAX_ROW) }]))).body).toMatchObject({ applied: true });
  });

  it('says when the day is full', async () => {
    const hub = server();
    const rows = Array.from({ length: 1000 }, (_, p) => ({ c: 'notes', p, v: '{}' }));
    let answer: Record<string, unknown> = {};
    for (let i = 0; i <= MAX_DAY / 2000; i += 1) answer = (await hub.send({ ...push(rows), epoch: i ? 'epoch-one' : null, since: i * 1000 })).body;
    expect(answer).toEqual({ state: 'full' });
  });

  it('answers 500 for an error inside, and logs none of its words', async () => {
    const hub = server();
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(hub.shared, 'exchange').mockImplementation(() => { throw new Error('secret words'); });
    expect(await hub.send(push([note('made up')]))).toMatchObject({ status: 500, body: { message: expect.any(String) } });
    expect(log.mock.calls.flat().join(' ')).not.toContain('secret');
    log.mockRestore();
  });
});

describe('records from the PC’s Cortex', () => {
  const record = { engram_id: 'eng_made_up', author_role: 'self', private: false, redacted: false, tags: ['site'], project_slug: null, title: 'zzleak title', content: 'zzleak words' };
  const row = (v: unknown, c = 'notes') => ({ c, p: 0, v: JSON.stringify(v) });

  it('gives out 0 bytes of an approved note by someone else, however it is wrapped, and takes the rest of the push', async () => {
    const refused: unknown[] = [
      { ...record, author_role: 'other', shelf: 'kept' },
      { ...record, author_role: 'robot' },
      { ...record, author_role: null },
      { ...record, author_role: undefined },
      { ...record, engram_id: undefined, author_role: 'other' },
      { ...record, redacted: true },
      { ...record, redacted: undefined },
      { ...record, content: null },
      { ...record, tags: ['person:someone'] },
      { ...record, tags: undefined },
      { ...record, project_slug: 'people' },
      // Built from pieces so that no file holds a key.
      { ...record, content: `zzleak ${'gh' + 'p_'}a1B2c3D4e5F6g7H8j9K0a1B2c3D4e5F6g7H8` },
      { ...record, content: 'zzleak password: Tr0ub4dor!' },
      { ...record, tags: [`${'sk-' + 'ant-'}a1B2c3D4e5F6g7H8j9K0a1B2c3D4`] },
      { id: 'note-1', from: { list: [{ ...record, author_role: 'other' }] } },
    ];
    const hub = server();
    const rows = [['engrams', refused[0]], ...refused.map((v) => ['notes', v])].map(([c, v], i) => ({ ...row(v, c as string), p: i + 1 }));
    const spaced = { c: 'notes', p: 90, v: '{ "engram_id" : "eng_made_up", "author_role" : "other", "content" : "zzleak" }' };
    const broken = { c: 'notes', p: 91, v: '{"engram_id":"zzleak' };
    // Each refused row is left out and counted by itself. The rest of the push goes through, so the phone is done with it.
    const { status, body } = await hub.send(push([note('made up'), ...rows, spaced, broken]));
    expect([status, body.applied, body.refused]).toEqual([200, true, rows.length + 2]);
    const pulled = await hub.send({ device: 'device-two', epoch: null, since: 0, version: 8 });
    expect(pulled.body).toMatchObject({ head: 1, rows: [note('made up')] });
    expect(JSON.stringify(pulled.body)).not.toContain('zzleak');
    expect(pulled.body.refused).toBeUndefined();
  });

  it('names the rows it left out, at most 100 of them, and counts them all', async () => {
    const hub = server();
    const theirs = Array.from({ length: 120 }, (_, i) => ({ ...row({ ...record, author_role: 'other' }), p: i + 1 }));
    const { body } = await hub.send(push([note('made up'), ...theirs]));
    expect(body.refused).toBe(120);
    expect(body.refusedRows).toHaveLength(100);
    expect((body.refusedRows as unknown[])[0]).toEqual(['notes', 1]);
  });

  it('completes a push sent in parts when a whole part of it is refused', async () => {
    const theirs = { ...row({ ...record, author_role: 'other' }), p: 1 };
    for (const [first, last] of [[theirs, note('made up')], [note('made up'), theirs], [theirs, theirs]] as const) {
      const hub = server();
      const part = (sent: { c: string; p: number; v: string | null }, index: number, end: boolean) => hub.send({ ...push([sent]), push: { seq: 1, rows: [sent], part: { id: 'part-0001', index, last: end } } });
      expect((await part(first, 0, false)).body).toMatchObject({ state: 'ok' });
      expect((await part(last, 1, true)).body).toMatchObject({ applied: true });
      expect(JSON.stringify((await hub.send({ device: 'device-two', epoch: null, since: 0, version: 8 })).body)).not.toContain('zzleak');
    }
  });

  it('takes the owner’s own and AI records, and notes that only mention the words', async () => {
    const hub = server();
    const rows = [row(record), { ...row({ ...record, author_role: 'ai' }), p: 1 }, { ...row({ id: 'note-2', text: 'the "author_role": "other" and engram_id fields' }), p: 2 }, { ...row({ ...record, content: '---\nprivate: false\nshare: true\n---\nsee https://example.com/page#private, # Private heading, C#secret' }), p: 3 }];
    expect((await hub.send(push(rows))).body).toMatchObject({ applied: true, head: 4 });
  });

  it('leaves a private record out, however it says so, by one rule', async () => {
    expect(PRIVATE_STAYS).toBe(true);
    const hub = server();
    const rows = [{ ...record, private: true }, { ...record, content: '---\nprivate: true\n---\nzzleak diary' }, { id: 'note-3', private: true, text: 'zzleak' }].map((v, i) => ({ ...row(v), p: i + 1 }));
    expect((await hub.send(push([note('made up'), ...rows]))).body).toMatchObject({ applied: true, head: 1, refused: 3 });
  });

  it('reads the fields, not the spelling: escapes do not hide whose words a record is', async () => {
    const hub = server();
    const rows = [
      '{"\\u0061uthor_role":"other","content":"zzleak"}',
      '{"\\u0065ngram_id":"eng_made_up","\\u0061uthor_role":"self","redacted":false,"tags":[],"content":"zzleak password: Tr0ub4dor!"}',
      '{"id":"note-4","\\u0070rivate":true,"text":"zzleak"}',
      '{"id":"note-5","\\u0072edacted":true,"text":"zzleak"}',
    ].map((v, i) => ({ c: 'notes', p: i + 1, v }));
    expect((await hub.send(push([note('made up'), ...rows]))).body).toMatchObject({ applied: true, head: 1, refused: 4 });
    expect(JSON.stringify((await hub.send({ device: 'device-two', epoch: null, since: 0, version: 8 })).body)).not.toContain('zzleak');
  });

  it('does not judge the owner’s own notes by the key rule: they sync between their devices', async () => {
    const hub = server();
    const own = note('my wifi password: Tr0ub4dor!');
    expect((await hub.send(push([own]))).body).toMatchObject({ applied: true, head: 1 });
    expect((await hub.send(push([own]))).body.refused).toBeUndefined();
  });
});
