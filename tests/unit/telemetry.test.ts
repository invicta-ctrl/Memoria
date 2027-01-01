// The PC's telemetry: who may push and read it, what is refused, the dead man's switch and its emails. R2 is a
// stand-in that honours conditional puts, Resend a stubbed fetch, and every name here is made up.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIMITS } from '../../src/core/account-api';
import { isLiveOnly } from '../../src/core/sw-routes';
import { MAX_SNAPSHOT_BYTES, readSnapshot, type AstralTelemetrySnapshot, type TelemetryView } from '../../src/core/telemetry-types';
import { Codes } from '../../worker/codes';
import type { R2BucketLike } from '../../worker/desktop';
import { view, watch, type AlertEnv } from '../../worker/telemetry';
import { memory, sqlite } from './helpers';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    constructor(public ctx: unknown, public env: unknown) {}
  },
}));

const WORKER = '../../worker/index';
interface Handler {
  fetch(request: Request, env: object, ctx: object): Promise<Response>;
  scheduled(event: object, env: object, ctx: object): Promise<void>;
}
const load = (await import(/* @vite-ignore */ WORKER)) as { default: Handler; OwnerObject: new (ctx: object, env: object) => object };

function bucket() {
  const files = new Map<string, { text: string; etag: string }>();
  let version = 0;
  const r2: R2BucketLike & { files: typeof files } = {
    files,
    async get(key) {
      const file = files.get(key);
      // Read at once, as R2 answers with the object as it was.
      return file ? { key, etag: file.etag, body: null, json: async <T>() => JSON.parse(file.text) as T } : null;
    },
    async head() { return null; },
    async put(key, value, options) {
      const file = files.get(key);
      const { etagMatches, etagDoesNotMatch } = options?.onlyIf ?? {};
      if ((etagMatches !== undefined && file?.etag !== etagMatches) || (etagDoesNotMatch === '*' && file)) return null;
      files.set(key, { text: value as string, etag: `e${(version += 1)}` });
      return {};
    },
    async list() { return { objects: [], truncated: false }; },
    async delete() {},
  };
  return r2;
}

const TOKEN = 't'.repeat(40);
const HERE = 'https://memoria.example.com';
const START = Date.UTC(2026, 11, 28, 10);
const MINUTE = 60_000;
const MAIL_ENV = { RESEND_API_KEY: 're_made_up', MEMORIA_EMAIL_FROM: 'Memoria <memoria@example.com>', MEMORIA_ALERT_EMAIL: 'owner@example.com' };

let mails: { to: string[]; subject: string; text: string }[] = [];
let resend: () => Response = () => new Response('{}');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: START });
  vi.stubGlobal('WebSocketRequestResponsePair', class {});
  mails = [];
  resend = () => new Response('{}');
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
    mails.push(JSON.parse(init.body as string) as (typeof mails)[number]);
    return resend();
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

type Status = 'up' | 'degraded' | 'down';
function snapshot(bridge: Status = 'up', router: Status = 'up'): AstralTelemetrySnapshot {
  const endpoint = (status: Status) => ({ status, local_ok: status !== 'down', tunnel_ok: true, latency_ms: 42, restarts_24h: 0, last_ok_at: '2026-12-28T09:59:00Z' });
  return {
    schema_version: '1.0.0',
    node: 'pc-1',
    reported_at: '2026-12-28T10:00:00Z',
    overall: bridge === 'down' ? 'outage' : 'healthy',
    services: {
      bridge: endpoint(bridge),
      router: endpoint(router),
      cortex: { status: 'up', chains_valid: true, engrams_total: 10, engrams_kept: 8, engrams_saved: 9, reading_off: false, writing_off: false, last_verified_at: null },
      ingest: { status: 'up', last_run_at: null, last_exit_code: 0, files_tracked: 12, subagents_tracked: 3, accuracy_ok: true, parse_errors_24h: 0, by_source: { 'source-a': 12 } },
    },
    incidents: [],
  };
}

/** A Memoria of its own, with the real Worker and Durable Object over stand-ins. */
function memoria(env: Record<string, unknown> = {}) {
  const db = sqlite();
  const kv = memory();
  const ctx = {
    storage: {
      kv,
      sql: { exec: (query: string, ...values: (string | number | null)[]) => ({ toArray: () => db.all(query, ...values) }) },
      transactionSync: <T>(work: () => T) => db.atomic(work),
    },
    setWebSocketAutoResponse: () => {},
    getWebSockets: () => [],
  };
  const r2 = bucket();
  const all: Record<string, unknown> = { ASTRAL_TELEMETRY_TOKEN: TOKEN, MEMORIA_R2: r2, ...env, ASSETS: { fetch: async () => new Response('page') } };
  const object = new load.OwnerObject(ctx, all);
  all.OWNER = { idFromName: () => 'owner', get: () => object };

  const call = async (path: string, init: RequestInit = {}) => load.default.fetch(new Request(HERE + path, init), all, { waitUntil: () => {} });
  const push = (body: unknown = snapshot(), headers: Record<string, string> = { 'X-Telemetry-Token': TOKEN }) =>
    call('/api/desktop/telemetry', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const tick = () => load.default.scheduled({}, all, {});
  /** The owner's account, made with a passphrase while email is off. The session is the cookie's value. */
  const signIn = async () => {
    const body = JSON.stringify({ username: 'ana', key: 'k'.repeat(43), salt: 's'.repeat(22) });
    const made = await call('/api/account', { method: 'POST', headers: { Origin: HERE, 'Content-Type': 'application/json', 'Content-Length': String(body.length) }, body });
    expect(made.status).toBe(200);
    return made.headers.getSetCookie()[0]!.split(';')[0]!;
  };
  const read = async (cookie: string) => (await (await call('/api/telemetry', { headers: { Cookie: cookie } })).json()) as TelemetryView;
  return { call, push, tick, signIn, read, r2, kv, all };
}

/** Signs in first, while there are no email settings, then turns email on. */
async function withMail() {
  const it = memoria();
  const cookie = await it.signIn();
  Object.assign(it.all, MAIL_ENV);
  return { ...it, cookie };
}

const outages = () => mails.filter((m) => !m.subject.includes('back'));
const recoveries = () => mails.filter((m) => m.subject.includes('back'));

describe('POST /api/desktop/telemetry', () => {
  it('takes the telemetry token or the owner’s bearer, with no Origin', async () => {
    const it_ = memoria();
    const first = await it_.push();
    expect(first.status).toBe(200);
    expect(first.headers.get('Cache-Control')).toBe('no-store, private');
    expect(first.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(await first.json()).toEqual({ ok: true, received_at: new Date(START).toISOString(), state_changed: true });
    later(MINUTE);
    expect(await (await it_.push()).json()).toMatchObject({ state_changed: false });
    const session = (await it_.signIn()).split('=')[1]!;
    expect((await it_.push(snapshot('down'), { Authorization: `Bearer ${session}` })).status).toBe(200);
  });

  it('answers 401 for a missing, wrong, empty, unset or short token, before the body is read', async () => {
    const good = memoria();
    for (const headers of [{}, { 'X-Telemetry-Token': 'x'.repeat(40) }, { 'X-Telemetry-Token': '' }, { Authorization: 'Bearer nobody' }]) {
      const answer = await good.push('not even JSON', headers as Record<string, string>);
      expect(answer.status).toBe(401);
      expect(answer.headers.get('Cache-Control')).toBe('no-store, private');
    }
    expect((await memoria({ ASTRAL_TELEMETRY_TOKEN: undefined }).push()).status).toBe(401);
    expect((await memoria({ ASTRAL_TELEMETRY_TOKEN: '' }).push(snapshot(), { 'X-Telemetry-Token': '' })).status).toBe(401);
    expect((await memoria({ ASTRAL_TELEMETRY_TOKEN: 'short' }).push(snapshot(), { 'X-Telemetry-Token': 'short' })).status).toBe(401);
    expect(good.r2.files.size).toBe(0);
  });

  it('refuses a bearer token that a website brings, and takes it from the Windows app’s own page', async () => {
    const it_ = memoria();
    const bearer = { Authorization: `Bearer ${(await it_.signIn()).split('=')[1]!}` };
    for (const Origin of ['https://elsewhere.example', HERE, 'null']) {
      expect((await it_.push(snapshot(), { ...bearer, Origin })).status, Origin).toBe(403);
      expect((await it_.call('/api/desktop/status', { headers: { ...bearer, Origin } })).status, Origin).toBe(403);
    }
    expect(it_.r2.files.size).toBe(0);
    expect((await it_.push(snapshot(), { ...bearer, Origin: 'http://tauri.localhost' })).status).toBe(200);
    expect((await it_.call('/api/desktop/status', { headers: bearer })).status).toBe(200);
  });

  it('answers 503 without storage and 400 for what is not a snapshot', async () => {
    expect((await memoria({ MEMORIA_R2: undefined }).push()).status).toBe(503);
    const it_ = memoria();
    const big = JSON.stringify({ ...snapshot(), padding: 'é '.repeat(MAX_SNAPSHOT_BYTES / 3) });
    expect(big.length).toBeLessThan(MAX_SNAPSHOT_BYTES);
    for (const body of ['not JSON', '[]', big, { ...snapshot(), schema_version: '2.0.0' }, { ...snapshot(), overall: 'fine' }, { ...snapshot(), node: 'n'.repeat(33) }, { ...snapshot(), reported_at: 'yesterday' }, { ...snapshot(), incidents: undefined }]) {
      expect((await it_.push(body)).status).toBe(400);
    }
    expect((await it_.push(snapshot(), { 'X-Telemetry-Token': TOKEN, 'Content-Type': 'text/plain' })).status).toBe(400);
    expect(it_.r2.files.size).toBe(0);
  });

  it('refuses paths, addresses and tokens in any free text, and drops unknown fields', () => {
    const bad = [
      'C:\\Temp\\notes.txt', 'D:/work/file', '\\\\server\\share', '%USERPROFILE%', '/home/user/x', 'see /etc/hosts', '~/notes', 'file:///tmp/a', 'at:/var/log', 'a/b/c/d',
      'mail someone@example.com', 'https://user:pass@example.com/', 'https://example.com/?token=abc', 'sk-abcdefgh12345678', `gh${'p_'}abcdefgh1234`, 'Bearer abcdefgh123', 'password: hunter2',
      'eyJhbGciOiJIUzI1NiJ9abc', 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4', `Ab1-${'xY9_'.repeat(8)}`, 'two\nlines', 'x'.repeat(201),
    ];
    for (const text of bad) {
      const s = snapshot();
      s.services.router.detail = text;
      expect(readSnapshot(s), text).toBeNull();
      const t = snapshot();
      t.incidents = [{ id: 'one', service: 'router', severity: 'warning', state: 'open', message: text, started_at: t.reported_at, resolved_at: null }];
      expect(readSnapshot(t), text).toBeNull();
    }
    expect(readSnapshot({ ...snapshot(), node: '/srv/x' })).toBeNull();

    const fine = snapshot() as unknown as Record<string, unknown> & AstralTelemetrySnapshot;
    fine.services.bridge.detail = 'Restarted 2/3 times, health check at https://example.com answered 502 after 10 ms';
    fine.incidents = [{ id: '0b9f1c2e-1111-4222-8333-944455556666', service: 'cortex', severity: 'warning', state: 'recovered', message: 'Verification was slow', started_at: fine.reported_at, resolved_at: fine.reported_at }];
    fine.extra = 'dropped';
    (fine.services.cortex as unknown as Record<string, unknown>).path = '/home/user';
    const out = readSnapshot(fine)!;
    expect(out.incidents).toHaveLength(1);
    expect(JSON.stringify(out)).not.toContain('dropped');
    expect(JSON.stringify(out)).not.toContain('/home/');

    const sources = (by_source: Record<string, number>) => {
      const s = snapshot();
      s.services.ingest.by_source = by_source;
      return readSnapshot(s);
    };
    expect(sources(Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`s${i}`, i])))).not.toBeNull();
    expect(sources(Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`s${i}`, i])))).toBeNull();
    expect(sources({ 'Not ok': 1 })).toBeNull();
    expect(sources({ ok: -1 })).toBeNull();
  });
});

describe('GET /api/telemetry', () => {
  it('is for the signed-in owner, GET only', async () => {
    const it_ = memoria();
    const out = await it_.call('/api/telemetry');
    expect(out.status).toBe(401);
    expect(out.headers.get('Cache-Control')).toBe('no-store, private');
    expect((await it_.call('/api/telemetry', { headers: { 'X-Telemetry-Token': TOKEN } })).status).toBe(401);
    const cookie = await it_.signIn();
    expect((await it_.call('/api/telemetry', { method: 'POST', headers: { Cookie: cookie, Origin: HERE } })).status).toBe(405);
    expect(isLiveOnly('/api/telemetry')).toBe(true);
  });

  it('tells never reported from live, and from gone quiet past 3 minutes', async () => {
    const it_ = memoria();
    const cookie = await it_.signIn();
    expect(await it_.read(cookie)).toEqual({ reported: false, received_at: null, age_ms: null, quiet_after_ms: 3 * MINUTE, pc_online: false, overall: null, snapshot: null, incidents: [] });
    await it_.push();
    later(3 * MINUTE);
    expect(await it_.read(cookie)).toMatchObject({ reported: true, pc_online: true, overall: 'healthy', age_ms: 3 * MINUTE, incidents: [] });
    later(1);
    const before = [...it_.r2.files.values()].map((f) => f.etag);
    const quiet = await it_.read(cookie);
    expect(quiet).toMatchObject({ pc_online: false, overall: 'outage' });
    expect(quiet.snapshot!.services.bridge.status).toBe('down');
    expect(quiet.snapshot!.services.router.status).toBe('down');
    expect(quiet.incidents).toEqual([expect.objectContaining({ service: 'pc', state: 'open', message: 'PC has stopped reporting', started_at: new Date(START).toISOString() })]);
    // Reading writes nothing.
    expect([...it_.r2.files.values()].map((f) => f.etag)).toEqual(before);
    // It comes back: the silence is in the log, closed, though the timer never saw it.
    await it_.push();
    expect((await it_.read(cookie)).incidents).toEqual([expect.objectContaining({ service: 'pc', state: 'recovered', resolved_at: new Date().toISOString() })]);
  });

  it('notices within a minute that a PC went off when it says it reports every 20 seconds', async () => {
    const it_ = memoria();
    const cookie = await it_.signIn();
    const beat = (every: string) => it_.push(snapshot(), { 'X-Telemetry-Token': TOKEN, 'X-Telemetry-Every': every });
    await beat('20');
    later(MINUTE);
    expect(await it_.read(cookie)).toMatchObject({ pc_online: true, quiet_after_ms: MINUTE });
    later(1);
    expect(await it_.read(cookie)).toMatchObject({ pc_online: false, overall: 'outage', incidents: [expect.objectContaining({ service: 'pc', state: 'open' })] });
    // A short gap leaves nothing behind once the PC is heard again.
    await beat('20');
    expect(await it_.read(cookie)).toMatchObject({ pc_online: true, incidents: [] });
    // Nonsense, or a PC that says nothing, gets the 3 minutes.
    for (const every of ['0', '4', '61', '1e1', '-20', 'soon']) {
      await beat(every);
      expect(await it_.read(cookie)).toMatchObject({ quiet_after_ms: 3 * MINUTE });
    }
    await beat('60');
    expect(await it_.read(cookie)).toMatchObject({ quiet_after_ms: 3 * MINUTE });
  });

  it('logs each service going down and coming back, newest first', async () => {
    const it_ = memoria();
    const cookie = await it_.signIn();
    await it_.push(snapshot('down'));
    later(MINUTE);
    expect(await (await it_.push(snapshot('down', 'down'))).json()).toMatchObject({ state_changed: true });
    later(MINUTE);
    await it_.push(snapshot('up', 'down'));
    const { incidents } = await it_.read(cookie);
    expect(incidents.map((i) => [i.service, i.state])).toEqual([['router', 'open'], ['bridge', 'recovered']]);
  });
});

describe('the timer', () => {
  it('sends one email for an outage and one for the recovery', async () => {
    const it_ = await withMail();
    await it_.push();
    await it_.tick();
    later(4 * MINUTE);
    await it_.tick();
    await it_.tick();
    later(5 * MINUTE);
    await it_.tick();
    expect(outages()).toHaveLength(1);
    expect(outages()[0]!.to).toEqual(['owner@example.com']);
    expect((await it_.read(it_.cookie)).incidents.filter((i) => i.service === 'pc')).toHaveLength(1);
    await it_.push();
    await it_.tick();
    await it_.tick();
    expect(recoveries()).toHaveLength(1);
    expect(mails).toHaveLength(2);
    // Counted by the cap the codes use.
    expect(it_.kv.get('mail:day')).toEqual({ period: '2026-12-28', count: 2 });
    expect(it_.kv.get('mail:month')).toEqual({ period: '2026-12', count: 2 });
  });

  it('keeps 30 minutes between outage emails and 6 alert emails a day', async () => {
    const it_ = await withMail();
    const flap = async () => {
      await it_.push(snapshot('down'));
      await it_.tick();
      later(MINUTE);
      await it_.push();
      await it_.tick();
      later(MINUTE);
    };
    for (let i = 0; i < 10; i += 1) await flap();
    expect([outages().length, recoveries().length]).toEqual([1, 1]);
    for (let i = 0; i < 100; i += 1) await flap();
    expect(mails).toHaveLength(6);
    later(24 * 60 * MINUTE);
    await flap();
    expect(mails).toHaveLength(8);
  });

  it('stops at half of the day’s emails, so codes keep their share', async () => {
    const it_ = await withMail();
    it_.kv.put('mail:day', { period: '2026-12-28', count: LIMITS.emailsADay / 2 });
    await it_.push(snapshot('down'));
    await it_.tick();
    expect(mails).toHaveLength(0);
    expect(new Codes(it_.kv).spendEmail()).toBe(true);
  });

  it('tries a failed outage email again on later runs, three times in all, counting each before it goes', async () => {
    const it_ = await withMail();
    const counted: unknown[] = [];
    resend = () => {
      counted.push(JSON.parse(it_.r2.files.get('desktop-state/alert-state.json')!.text).sent);
      return new Response('', { status: 500 });
    };
    await it_.push(snapshot('down'));
    for (let i = 0; i < 6; i += 1) {
      await it_.tick();
      later(5 * MINUTE);
    }
    expect(counted).toEqual([1, 2, 3]);
    expect(it_.kv.get('mail:day')).toEqual({ period: '2026-12-28', count: 3 });
    // None went, so there is nothing to call off.
    await it_.push();
    await it_.tick();
    expect(mails).toHaveLength(3);
  });

  it('gives the all-clear after an outage email that went at the second try', async () => {
    const it_ = await withMail();
    resend = () => { throw new Error('cut off'); };
    await it_.push(snapshot('down'));
    await it_.tick();
    resend = () => new Response('{}');
    later(5 * MINUTE);
    await it_.tick();
    later(5 * MINUTE);
    await it_.tick();
    await it_.push();
    await it_.tick();
    expect([outages().length, recoveries().length]).toEqual([2, 1]);
  });

  it('keeps the last alert of the day for the all-clear', async () => {
    for (const [already, expected] of [[4, [1, 1]], [5, [0, 0]]] as const) {
      mails = [];
      const it_ = await withMail();
      it_.r2.files.set('desktop-state/alert-state.json', { text: JSON.stringify({ outage: null, lastOutageMail: 0, day: '2026-12-28', sent: already }), etag: 'before' });
      await it_.push(snapshot('down'));
      await it_.tick();
      await it_.push();
      await it_.tick();
      expect([outages().length, recoveries().length], `after ${already}`).toEqual(expected);
    }
  });

  it('keeps a place for the all-clear in the share of the day’s emails too', async () => {
    const half = LIMITS.emailsADay / 2;
    const full = await withMail();
    full.kv.put('mail:day', { period: '2026-12-28', count: half - 1 });
    await full.push(snapshot('down'));
    await full.tick();
    expect(mails).toHaveLength(0);

    const it_ = await withMail();
    it_.kv.put('mail:day', { period: '2026-12-28', count: half - 2 });
    await it_.push(snapshot('down'));
    await it_.tick();
    // Codes go on being sent while the PC is down.
    it_.kv.put('mail:day', { period: '2026-12-28', count: half + 20 });
    await it_.push();
    await it_.tick();
    expect([outages().length, recoveries().length]).toEqual([1, 1]);
  });

  it('holds an all-clear that the full day has no room for, and sends it the next day', async () => {
    const it_ = await withMail();
    await it_.push(snapshot('down'));
    await it_.tick();
    it_.kv.put('mail:day', { period: '2026-12-28', count: LIMITS.emailsADay });
    await it_.push();
    await it_.tick();
    expect(recoveries()).toHaveLength(0);
    later(24 * 60 * MINUTE);
    await it_.push();
    await it_.tick();
    await it_.tick();
    expect(recoveries()).toHaveLength(1);
  });

  it('tries a failed all-clear again, three times in all, inside the shared cap', async () => {
    for (const [failures, attempts] of [[2, 3], [9, 3]] as const) {
      mails = [];
      resend = () => new Response('{}');
      vi.setSystemTime(START);
      const it_ = await withMail();
      await it_.push(snapshot('down'));
      await it_.tick();
      let failed = 0;
      resend = () => new Response('', { status: (failed += 1) <= failures ? 500 : 200 });
      for (let i = 0; i < 6; i += 1) {
        later(5 * MINUTE);
        await it_.push();
        await it_.tick();
      }
      expect(recoveries(), `${failures} failures`).toHaveLength(attempts);
      expect(it_.kv.get('mail:day')).toEqual({ period: '2026-12-28', count: 1 + attempts });
      // Done with, so the next outage is told of.
      later(40 * MINUTE);
      await it_.push(snapshot('down'));
      await it_.tick();
      expect(outages()).toHaveLength(2);
    }
  });

  it('never sends an all-clear again after a run cut off while sending it', async () => {
    const it_ = await withMail();
    await it_.push(snapshot('down'));
    await it_.tick();
    let written = '';
    resend = () => {
      written = it_.r2.files.get('desktop-state/alert-state.json')!.text;
      return new Response('{}');
    };
    await it_.push();
    await it_.tick();
    // As after a crash just there.
    it_.r2.files.set('desktop-state/alert-state.json', { text: written, etag: 'crashed' });
    later(5 * MINUTE);
    await it_.push();
    await it_.tick();
    expect(recoveries()).toHaveLength(1);
    later(40 * MINUTE);
    await it_.push(snapshot('down'));
    await it_.tick();
    expect(outages()).toHaveLength(2);
  });

  it('writes the email down before it sends it', async () => {
    const it_ = await withMail();
    let written = '';
    resend = () => {
      written = it_.r2.files.get('desktop-state/alert-state.json')!.text;
      return new Response('{}');
    };
    await it_.push(snapshot('down'));
    await it_.tick();
    expect(JSON.parse(written)).toMatchObject({ outage: { mail: 'trying' }, sent: 1 });
    // As after a crash just there.
    it_.r2.files.set('desktop-state/alert-state.json', { text: written, etag: 'crashed' });
    later(40 * MINUTE);
    await it_.tick();
    expect(mails).toHaveLength(1);
  });

  it('does nothing for a PC that never reported, sends nothing without settings or in mock mode, and never throws', async () => {
    const never = await withMail();
    await never.tick();
    expect(never.r2.files.size).toBe(0);
    for (const missing of ['RESEND_API_KEY', 'MEMORIA_EMAIL_FROM', 'MEMORIA_ALERT_EMAIL']) {
      const it_ = await withMail();
      delete it_.all[missing];
      await it_.push(snapshot('down'));
      await expect(it_.tick()).resolves.toBeUndefined();
      expect((await it_.read(it_.cookie)).incidents[0]).toMatchObject({ service: 'bridge', state: 'open' });
    }
    const mock = await withMail();
    mock.all.MEMORIA_EMAIL_MODE = 'mock';
    await mock.push(snapshot('down'));
    await mock.tick();
    expect(mails).toHaveLength(0);
    await expect(memoria({ MEMORIA_R2: undefined }).tick()).resolves.toBeUndefined();
    const broken = memoria({ MEMORIA_R2: { get: async () => { throw new Error('down'); } } });
    await expect(broken.tick()).resolves.toBeUndefined();
  });
});

/** Runs `other` in full just before the next write of `file`: after the writer read it, before it writes. */
function between(r2: ReturnType<typeof bucket>, file: string, other: () => Promise<unknown>) {
  const put = r2.put.bind(r2);
  let done = false;
  r2.put = async (key, value, options) => {
    if (!done && key === `desktop-state/${file}`) {
      done = true;
      await other();
    }
    return put(key, value, options);
  };
}

const log = async (r2: R2BucketLike) => (await view(r2, Date.now())).incidents.map((i) => `${i.service} ${i.state}`).sort();

describe('a push and the timer at once', () => {
  it('a push that lands while the timer writes the outage log keeps its change', async () => {
    const it_ = memoria();
    await it_.push();
    later(4 * MINUTE);
    between(it_.r2, 'telemetry-incidents.json', () => it_.push(snapshot('down')));
    await watch(it_.all as unknown as AlertEnv, async () => true);
    expect(await log(it_.r2)).toEqual(['bridge open', 'pc recovered']);
  });

  it('a push that lands while another writes the outage log keeps both', async () => {
    const it_ = memoria();
    await it_.push();
    between(it_.r2, 'telemetry-incidents.json', async () => {
      later(1000);
      await it_.push(snapshot('down', 'down'));
    });
    await it_.push(snapshot('down'));
    expect(await log(it_.r2)).toEqual(['bridge open', 'router open']);
  });

  it('an older push never replaces a newer snapshot', async () => {
    const it_ = memoria();
    await it_.push();
    between(it_.r2, 'telemetry.json', async () => {
      later(1000);
      await it_.push(snapshot('down'));
    });
    await it_.push();
    expect((await view(it_.r2, Date.now())).snapshot!.services.bridge.status).toBe('down');
  });

  it('two timers send one email', async () => {
    const it_ = await withMail();
    await it_.push(snapshot('down'));
    between(it_.r2, 'alert-state.json', () => it_.tick());
    await it_.tick();
    expect(mails).toHaveLength(1);
  });
});
