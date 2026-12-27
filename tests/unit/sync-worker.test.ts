// `POST /api/sync` as the Durable Object answers it, over a real Shared on node:sqlite. What needs Cloudflare (the
// Worker's order of checks and the live connection) is tested in tests/e2e/sync.spec.ts.
import { describe, expect, it, vi } from 'vitest';
import { MAX_DAY, MAX_ROW, type SyncRequest } from '../../src/core/shared';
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
      const response = await serveExchange(request, { signedIn: (s) => self.sessions.has(s), shared: self.shared, taken: (head, device) => self.told.push([head, device]) });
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
