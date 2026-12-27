// The Worker's own routes, run as deployed over a stand-in Durable Object: who may ask, what each answers, and that
// the mock code is no good anywhere but on this machine. No network: Resend is a stubbed fetch.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIMITS, MOCK_CODE, type DeviceKind } from '../../src/core/account-api';
import { memory, sqlite } from './helpers';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    constructor(public ctx: unknown, public env: unknown) {}
  },
}));

// Named in a variable, so that the typecheck does not take the Worker's Cloudflare types into the app's.
const WORKER = '../../worker/index';
interface Handler { fetch(request: Request, env: object, ctx: object): Promise<Response> }
const load = (await import(/* @vite-ignore */ WORKER)) as { default: Handler; OwnerObject: new (ctx: object, env: object) => object };

const EMAIL = 'ana@example.com';
const OTHER = 'eve@example.com';
const KEY = 'k'.repeat(43);
const SALT = 's'.repeat(22);
const HERE = 'http://127.0.0.1:8800';
const LIVE = 'https://memoria.example.com';
const LIVE_ENV = { RESEND_API_KEY: 're_made_up', MEMORIA_EMAIL_FROM: 'Memoria <memoria@example.com>' };
const MOCK_ENV = { MEMORIA_EMAIL_MODE: 'mock' };

interface Sent { to: string[]; subject: string; text: string; from: string }
let mails: Sent[] = [];
let headers: Record<string, string>[] = [];
let answers = 200;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 27, 10) });
  vi.stubGlobal('WebSocketRequestResponsePair', class {});
  mails = [];
  headers = [];
  answers = 200;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    expect(url).toBe('https://api.resend.com/emails');
    mails.push(JSON.parse(init.body as string) as Sent);
    headers.push(init.headers as Record<string, string>);
    return new Response('{"id":"made-up"}', { status: answers });
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const later = (seconds: number) => vi.setSystemTime(Date.now() + seconds * 1000);

interface Ask {
  body?: unknown;
  /** null sends none. */
  origin?: string | null;
  cookie?: string;
  headers?: Record<string, string>;
  method?: string;
}

/** A Memoria of its own at `base`, with these variables. */
function memoria(env: Record<string, string> = MOCK_ENV, base = HERE) {
  const db = sqlite();
  const ctx = {
    storage: {
      kv: memory(),
      sql: { exec: (query: string, ...values: (string | number | null)[]) => ({ toArray: () => db.all(query, ...values) }) },
      transactionSync: <T>(work: () => T) => db.atomic(work),
    },
    setWebSocketAutoResponse: () => {},
    getWebSockets: () => [],
  };
  const all: Record<string, unknown> = { ...env, ASSETS: { fetch: async () => new Response('page') } };
  const object = new load.OwnerObject(ctx, all) as { fetch(request: Request): Promise<Response> };
  all.OWNER = { idFromName: () => 'owner', get: () => object };
  const waiting: Promise<unknown>[] = [];
  const running = { waitUntil: (work: Promise<unknown>) => void waiting.push(work) };

  const ask = async (path: string, { body, origin = base, cookie, headers: extra, method = body === undefined ? 'GET' : 'POST' }: Ask = {}) => {
    const sent = body === undefined ? undefined : JSON.stringify(body);
    const response = await load.default.fetch(new Request(base + path, {
      method,
      headers: {
        ...(origin === null ? {} : { Origin: origin }),
        ...(cookie ? { Cookie: cookie } : {}),
        ...(sent === undefined ? {} : { 'Content-Type': 'application/json', 'Content-Length': String(sent.length) }),
        ...extra,
      },
      ...(sent === undefined ? {} : { body: sent }),
    }), all, running);
    await Promise.all(waiting.splice(0));
    const set = response.headers.getSetCookie();
    const json = response.headers.get('Content-Type')?.includes('json') ? ((await response.json()) as Record<string, unknown>) : {};
    return { status: response.status, body: json, retry: Number(response.headers.get('Retry-After') ?? 0), cookie: set.map((c) => c.split(';')[0]).join('; '), response };
  };
  const code = (email: string, use: string, more: Ask = {}) => ask('/api/email/code', { body: { email, use }, ...more });
  const last = () => /code is (\d{6})/.exec(mails.at(-1)?.text ?? '')?.[1] ?? MOCK_CODE;
  /** Makes the account by emailed code and gives the cookie, a minute later so that another code may be asked for. */
  const own = async (kind: DeviceKind = 'pc') => {
    expect((await code(EMAIL, 'create')).status).toBe(200);
    const { body } = await ask('/api/email/verify', { body: { email: EMAIL, code: last(), use: 'create' } });
    const made = await ask('/api/account', { body: { email: EMAIL, ticket: body.ticket, key: KEY, salt: SALT, device: { kind, name: 'x' } } });
    expect(made.status).toBe(200);
    later(LIMITS.codeAgain);
    return { cookie: made.cookie, recovery: made.body.recovery as string };
  };
  return { ask, code, last, own, kv: ctx.storage.kv, env: all };
}

describe('the mock code', () => {
  it('works on this machine, and sends nothing', async () => {
    for (const base of [HERE, 'http://localhost:8800']) {
      const app = memoria(MOCK_ENV, base);
      expect((await app.ask('/api/account')).body).toMatchObject({ emailOn: true });
      expect((await app.code(EMAIL, 'create')).body).toEqual({ state: 'SENT', again: 60 });
      expect((await app.ask('/api/email/verify', { body: { email: EMAIL, code: MOCK_CODE, use: 'create' } })).status).toBe(200);
    }
    expect(mails).toEqual([]);
  });

  it('is never the code on a real host, whatever the variables say', async () => {
    const hosts = [LIVE, 'https://memoria.workers.example', 'https://127.0.0.1.example.com', 'https://localhost.example.com', 'http://[::1]:8800'];
    const variables = [MOCK_ENV, { ...MOCK_ENV, RESEND_API_KEY: '' }, { ...MOCK_ENV, MEMORIA_EMAIL_FROM: LIVE_ENV.MEMORIA_EMAIL_FROM }, { ...MOCK_ENV, ...LIVE_ENV }];
    // A made code could by chance be the mock one; this makes it another.
    vi.spyOn(crypto, 'getRandomValues').mockImplementation(((array: Uint32Array) => array.fill(7)) as never);
    for (const base of hosts) {
      for (const env of variables) {
        mails = [];
        const app = memoria(env, base);
        const asked = await app.code(EMAIL, 'create');
        expect(asked.status).toBe('RESEND_API_KEY' in env && env.RESEND_API_KEY ? 200 : 501);
        if (asked.status === 200) expect(app.last()).toBe('000007');
        const tried = await app.ask('/api/email/verify', { body: { email: EMAIL, code: MOCK_CODE, use: 'create' } });
        expect(tried.body.ticket).toBeUndefined();
      }
    }
    vi.restoreAllMocks();
  });

  it('is off on this machine where a key is set, and sends nothing while the mode says mock', async () => {
    const app = memoria({ ...MOCK_ENV, ...LIVE_ENV });
    expect((await app.ask('/api/account')).body).toMatchObject({ emailOn: false });
    expect((await app.code(EMAIL, 'create')).status).toBe(501);
    expect(mails).toEqual([]);
  });

  it('is not needed for email to be off: a key without a sender is not enough', async () => {
    const app = memoria({ RESEND_API_KEY: 're_made_up' }, LIVE);
    expect((await app.ask('/api/account')).body).toMatchObject({ emailOn: false });
    expect((await app.code(EMAIL, 'create')).status).toBe(501);
    expect((await app.ask('/api/email/verify', { body: { email: EMAIL, code: '123456', use: 'create' } })).status).toBe(501);
    expect((await app.ask('/api/session', { body: { email: EMAIL, code: '123456' } })).status).toBe(501);
  });
});

describe('a sent email', () => {
  it('goes to Resend once, with its own key against doubles, and nothing of it is logged', async () => {
    const logged = (['log', 'info', 'warn', 'error', 'debug'] as const).map((name) => vi.spyOn(console, name).mockImplementation(() => {}));
    const app = memoria(LIVE_ENV, LIVE);
    await app.code(' Ana@Example.com ', 'create');
    answers = 403;
    later(60);
    await app.code(EMAIL, 'create');
    expect(mails.map((m) => [m.from, m.to])).toEqual([[LIVE_ENV.MEMORIA_EMAIL_FROM, [EMAIL]], [LIVE_ENV.MEMORIA_EMAIL_FROM, [EMAIL]]]);
    expect(headers[0]).toMatchObject({ Authorization: 'Bearer re_made_up', 'User-Agent': 'memoria' });
    expect(headers[0]!['Idempotency-Key']).not.toBe(headers[1]!['Idempotency-Key']);
    for (const log of logged) expect(log).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('that could not go is 503, and still counts', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    answers = 500;
    expect((await app.code(EMAIL, 'create')).status).toBe(503);
    expect((await app.code(EMAIL, 'create')).status).toBe(429);
    vi.mocked(fetch).mockRejectedValueOnce(new DOMException('slow', 'TimeoutError'));
    later(60);
    expect((await app.code(EMAIL, 'create')).status).toBe(503);
    expect(app.kv.get('mail:day')).toMatchObject({ count: 2 });
  });
});

describe('codes', () => {
  const verify = (app: ReturnType<typeof memoria>, code: string, email = EMAIL, more: Ask = {}) => app.ask('/api/email/verify', { body: { email, code, use: 'create' }, ...more });
  const wrong = (code: string) => (code === '000000' ? '111111' : '000000');

  it('work once, for their own address', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    await app.code(EMAIL, 'create');
    const code = app.last();
    expect((await verify(app, code, OTHER)).status).toBe(401);
    const [one, two] = await Promise.all([verify(app, code), verify(app, code)]);
    expect([one.status, two.status].sort()).toEqual([200, 401]);
    expect((await verify(app, code)).status).toBe(401);
    expect(JSON.stringify([...app.kv.map])).not.toContain(code);
  });

  it('run out after ten minutes', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    await app.code(EMAIL, 'create');
    later(LIMITS.codeMinutes * 60);
    expect((await verify(app, app.last())).status).toBe(401);
  });

  it('are dead after five wrong tries, and a new one replaces the old', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    await app.code(EMAIL, 'create');
    const first = app.last();
    later(60);
    await app.code(EMAIL, 'create');
    const code = app.last();
    if (first !== code) expect((await verify(app, first)).status).toBe(401);
    // Each from another address, so that the sign-in's own wait stays out of it.
    for (let i = 0; i < LIMITS.codeTries; i += 1) expect((await verify(app, wrong(code), EMAIL, { headers: { 'CF-Connecting-IP': `203.0.113.${i}` } })).status).toBe(401);
    expect((await verify(app, code, EMAIL, { headers: { 'CF-Connecting-IP': '203.0.113.200' } })).status).toBe(401);
  });

  it('count wrong ones with the sign-in’s wrong tries', async () => {
    const app = memoria();
    await app.own();
    for (let i = 0; i < 5; i += 1) await app.ask('/api/session', { body: { email: EMAIL, code: '000000' } });
    const waited = await app.ask('/api/session', { body: { username: EMAIL, key: KEY } });
    expect(waited.status).toBe(429);
    expect(waited.retry).toBeGreaterThan(0);
  });

  it('may be asked for once a minute and twenty times a day', async () => {
    const app = memoria();
    expect((await app.code(EMAIL, 'create')).status).toBe(200);
    later(59);
    expect(await app.code(OTHER, 'create')).toMatchObject({ status: 429, retry: 1 });
    later(1);
    for (let i = 1; i < LIMITS.codesADay; i += 1) {
      expect((await app.code(EMAIL, 'create')).status).toBe(200);
      later(60);
    }
    const full = await app.code(EMAIL, 'create');
    expect(full.status).toBe(429);
    expect(full.retry).toBeGreaterThan(3600);
    later(full.retry);
    expect((await app.code(EMAIL, 'create')).status).toBe(200);
  });

  it('stop at the day’s and the month’s emails, also when sending fails', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    answers = 500;
    const today = () => new Date().toISOString().slice(0, 10);
    app.kv.put('mail:day', { period: today(), count: LIMITS.emailsADay - 1 });
    expect((await app.code(EMAIL, 'create')).status).toBe(503);
    later(60);
    expect((await app.code(EMAIL, 'create')).status).toBe(429);
    expect(mails).toHaveLength(1);
    app.kv.put('mail:day', { period: today(), count: 0 });
    app.kv.put('mail:month', { period: today().slice(0, 7), count: LIMITS.emailsAMonth });
    const month = await app.code(EMAIL, 'create');
    expect(month.status).toBe(429);
    expect(month.retry).toBeGreaterThan(86_400);
    expect(mails).toHaveLength(1);
    later(month.retry);
    answers = 200;
    expect((await app.code(EMAIL, 'create')).status).toBe(200);
  });
});

describe('the account by email', () => {
  it('is made once with a ticket that works once, and only with one', async () => {
    const app = memoria();
    const account = (more: object) => app.ask('/api/account', { body: { key: KEY, salt: SALT, ...more } });
    expect((await account({ username: 'ana' })).status).toBe(400);
    await app.code(EMAIL, 'create');
    const { body } = await app.ask('/api/email/verify', { body: { email: EMAIL, code: MOCK_CODE, use: 'create' } });
    expect((await account({ email: OTHER, ticket: body.ticket })).status).toBe(401);
    later(LIMITS.ticketMinutes * 60);
    expect((await account({ email: EMAIL, ticket: body.ticket })).status).toBe(401);
    await app.code(EMAIL, 'create');
    const fresh = await app.ask('/api/email/verify', { body: { email: EMAIL, code: MOCK_CODE, use: 'create' } });
    const made = await account({ email: EMAIL, ticket: fresh.body.ticket });
    expect(made.status).toBe(200);
    expect((await account({ email: EMAIL, ticket: fresh.body.ticket })).status).toBe(409);
    later(60);
    expect((await app.code(OTHER, 'create')).status).toBe(409);
    expect((await app.ask('/api/account', { cookie: made.cookie })).body).toEqual({ setUp: true, signedIn: true, salt: SALT, username: null, email: EMAIL, pcReady: false, emailOn: true });
    expect((await app.ask('/api/account')).body).toMatchObject({ username: null, email: null });
    expect((await app.ask('/api/session', { body: { username: EMAIL.toUpperCase(), key: KEY } })).status).toBe(200);
    expect((await app.ask('/api/session', { body: { username: '', key: KEY } })).status).toBe(401);
  });

  it('keeps a username account signing in by name, and gives it an address', async () => {
    const app = memoria({}, LIVE);
    const made = await app.ask('/api/account', { body: { username: 'Tester', key: KEY, salt: SALT } });
    expect(made.status).toBe(200);
    // The same Memoria, with email switched on later.
    Object.assign(app.env, LIVE_ENV);
    const on = app;
    expect((await on.ask('/api/session', { body: { username: 'tester', key: KEY } })).status).toBe(200);
    expect((await on.code(EMAIL, 'add')).status).toBe(401);
    expect((await on.code(EMAIL, 'add', { cookie: made.cookie })).status).toBe(200);
    const put = (code: string, cookie?: string) => on.ask('/api/email', { method: 'PUT', body: { email: EMAIL, code }, cookie });
    expect((await put(on.last())).status).toBe(401);
    expect((await put(on.last() === '000000' ? '111111' : '000000', made.cookie)).status).toBe(401);
    expect((await put(on.last(), made.cookie)).status).toBe(200);
    expect((await on.ask('/api/account', { cookie: made.cookie })).body).toMatchObject({ username: 'tester', email: EMAIL });
    expect((await on.ask('/api/session', { body: { username: EMAIL, key: KEY } })).status).toBe(200);
    expect((await on.ask('/api/session', { body: { username: 'tester', key: KEY } })).status).toBe(200);
  });

  it('says nothing about whose address it is', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    await app.own();
    mails = [];
    for (const use of ['signin', 'recover']) {
      for (const email of [EMAIL, OTHER]) {
        // A failing sender must not tell them apart either.
        answers = 500;
        const asked = await app.code(email, use);
        expect([asked.status, asked.body]).toEqual([200, { state: 'SENT', again: 60 }]);
        expect((await app.code(email, use)).status).toBe(429);
        later(60);
      }
    }
    expect(mails.map((m) => m.to)).toEqual([[EMAIL], [EMAIL]]);
    expect([...app.kv.map.keys()].filter((k) => k.includes(OTHER))).toEqual([]);
  });

  it('signs a second device in by code, and recovers by code by signing every other device out', async () => {
    const app = memoria();
    const pc = await app.own();
    await app.code(EMAIL, 'signin');
    const phone = await app.ask('/api/session', { body: { email: EMAIL, code: MOCK_CODE, device: { kind: 'phone', name: 'x' } } });
    expect(phone.status).toBe(200);
    expect((await app.ask('/api/session', { body: { email: EMAIL, code: MOCK_CODE } })).status).toBe(401);
    later(60);
    await app.code(EMAIL, 'recover');
    // A code to sign in is no code to recover.
    expect((await app.ask('/api/session', { body: { email: EMAIL, code: MOCK_CODE } })).status).toBe(401);
    const back = await app.ask('/api/recover', { body: { email: EMAIL, code: MOCK_CODE, key: 'n'.repeat(43), salt: SALT } });
    expect(back.status).toBe(200);
    expect(back.body.recovery).not.toBe(pc.recovery);
    for (const cookie of [pc.cookie, phone.cookie]) expect((await app.ask('/api/session', { cookie })).status).toBe(401);
    expect((await app.ask('/api/session', { cookie: back.cookie })).status).toBe(200);
  });

  it('tells the owner of new sign-ins, a few a day, never of the first device', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    await app.own();
    expect(mails).toHaveLength(1);
    for (let i = 0; i < 5; i += 1) expect((await app.ask('/api/session', { body: { username: EMAIL, key: KEY, device: { kind: 'phone', name: '<b>x</b>' } } })).status).toBe(200);
    const notices = mails.slice(1);
    expect(notices).toHaveLength(3);
    expect(notices[0]!.text).toContain('A phone signed in to your Memoria on 27 December 2026');
    for (const notice of notices) expect(notice.text).not.toMatch(/<b>|example\.com|127\.0|203\./);
  });

  it('refuses writes from anywhere else', async () => {
    const app = memoria();
    for (const origin of ['https://elsewhere.example.com', 'null', null]) {
      expect((await app.code(EMAIL, 'create', { origin })).status).toBe(403);
      expect((await app.ask('/api/email/verify', { body: {}, origin })).status).toBe(403);
      expect((await app.ask('/api/email', { method: 'PUT', body: {}, origin })).status).toBe(403);
    }
  });
});

describe('the desktop app', () => {
  const desktop = { 'X-Memoria-Client': 'desktop' };
  const token = async (app: ReturnType<typeof memoria>, origin: string | null = null) => {
    const answer = await app.ask('/api/session', { body: { username: EMAIL, key: KEY }, origin, headers: desktop });
    expect([answer.status, answer.cookie]).toEqual([200, '']);
    return answer.body.token as string;
  };

  it('is given a token and no cookie, and no website is', async () => {
    const app = memoria();
    await app.own();
    for (const origin of [null, 'tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost']) expect(await token(app, origin)).toMatch(/^[\w-]{43}$/);
    const browser = await app.ask('/api/session', { body: { username: EMAIL, key: KEY }, headers: desktop });
    expect([browser.body.token, browser.cookie.startsWith('__Host-memoria=')]).toEqual([undefined, true]);
    expect((await app.ask('/api/session', { body: { username: EMAIL, key: KEY }, origin: 'https://elsewhere.example.com', headers: desktop })).status).toBe(403);
    expect((await app.ask('/api/session', { body: { username: EMAIL, key: KEY }, origin: null })).status).toBe(403);
  });

  it('is let in by its token as by a cookie, from no website', async () => {
    const app = memoria();
    await app.own();
    const sent = await token(app);
    const auth = { Authorization: `Bearer ${sent}` };
    expect((await app.ask('/api/session', { origin: null, headers: auth })).status).toBe(200);
    expect((await app.ask('/api/session', { origin: 'tauri://localhost', headers: auth })).status).toBe(200);
    const sync = { device: 'device-one', epoch: null, since: 0, version: 8 };
    expect((await app.ask('/api/sync', { body: sync, origin: null, headers: auth })).status).toBe(200);
    const live = await app.ask('/api/sync/live?device=device-one', { origin: 'https://elsewhere.example.com', headers: { ...auth, Upgrade: 'websocket' } });
    expect(live.status).toBe(403);
    for (const origin of ['https://elsewhere.example.com', HERE, 'null']) {
      expect((await app.ask('/api/session', { origin, headers: auth })).status, origin).toBe(403);
      expect((await app.ask('/api/sync', { body: sync, origin, headers: auth })).status, origin).toBe(403);
    }
    for (const Authorization of ['Bearer ', 'Bearer made-up', `Bearer ${'a'.repeat(43)}`]) {
      expect((await app.ask('/api/sync', { body: sync, origin: null, headers: { Authorization } })).status).toBe(401);
    }
    // With a cookie beside it, the rule for writes is the browser's.
    expect((await app.ask('/api/sync', { body: sync, origin: null, headers: auth, cookie: 'other=1' })).status).toBe(403);
    // A page is not served for a token.
    expect((await app.ask('/', { origin: null, headers: auth })).status).toBe(401);
    expect((await app.ask('/api/session', { method: 'DELETE', origin: null, headers: auth })).status).toBe(200);
    expect((await app.ask('/api/session', { origin: null, headers: auth })).status).toBe(401);
  });
});

describe('the PC', () => {
  it('is ready once it has synced, and a phone’s sync does not count', async () => {
    const app = memoria();
    const { cookie } = await app.own('phone');
    const ready = async () => (await app.ask('/api/account')).body.pcReady;
    const exchange = (kind: string | undefined, push?: object) => app.ask('/api/sync', { cookie, body: { device: 'device-one', epoch: null, since: 0, version: 8, ...(kind ? { kind } : {}), ...(push ? { push } : {}) } });
    const rows = { seq: 0, rows: [{ c: 'notes', p: 0, v: JSON.stringify({ id: 'note-1' }) }] };
    expect((await exchange('pc')).status).toBe(200);
    expect(await ready()).toBe(false);
    expect((await exchange('phone', rows)).status).toBe(200);
    await exchange(undefined);
    expect(await ready()).toBe(false);
    expect((await exchange('toaster')).status).toBe(400);
    expect((await exchange('pc')).status).toBe(200);
    expect(await ready()).toBe(true);
  });
});
