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
/** What the tests call on the object itself, to end a session in the middle of one of its steps. */
interface Door {
  fetch(request: Request): Promise<Response>;
  signOut(session: string): void;
  claim(claimHash: string, address: string): Promise<{ ok: boolean }>;
  setEmail(session: string, email: string, code: string, keyHash: string, address: string): Promise<{ ok: boolean; reason?: string }>;
  requestCode(use: string, email: string, code: string, client: string, session: string): Promise<{ state: string }>;
}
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
/** From the network address numbered `i`. */
const from = (i: number) => ({ headers: { 'CF-Connecting-IP': `198.51.100.${i}` } });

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
  const kv = memory();
  const ctx = {
    storage: {
      kv,
      sql: { exec: (query: string, ...values: (string | number | null)[]) => ({ toArray: () => db.all(query, ...values) }) },
      // As the Durable Object's: the key-value store is part of the same database, so both are undone together.
      transactionSync: <T>(work: () => T) => {
        const before = new Map(kv.map);
        try {
          return db.atomic(work);
        } catch (error) {
          kv.map.clear();
          for (const [key, value] of before) kv.map.set(key, value);
          throw error;
        }
      },
    },
    setWebSocketAutoResponse: () => {},
    getWebSockets: () => [],
  };
  const all: Record<string, unknown> = { ...env, ASSETS: { fetch: async () => new Response('page') } };
  const object = new load.OwnerObject(ctx, all) as Door;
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
  return { ask, code, last, own, kv: ctx.storage.kv, env: all, object, waiting };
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
    await app.code(' ANA@example.com ', 'create');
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

  it('may be asked for once a minute and six times a day from one network address', async () => {
    const app = memoria();
    expect((await app.code(EMAIL, 'create', from(1))).status).toBe(200);
    later(59);
    expect(await app.code(OTHER, 'create', from(1))).toMatchObject({ status: 429, retry: 1 });
    later(1);
    for (let i = 1; i < LIMITS.codesADayEach; i += 1) {
      expect((await app.code(EMAIL, 'create', from(1))).status).toBe(200);
      later(60);
    }
    const full = await app.code(EMAIL, 'create', from(1));
    expect(full.status).toBe(429);
    expect(full.retry).toBeGreaterThan(3600);
    expect((await app.code(EMAIL, 'create', from(2))).status).toBe(200);
    later(full.retry);
    expect((await app.code(EMAIL, 'create', from(1))).status).toBe(200);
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
    expect((await app.ask('/api/account', { cookie: made.cookie })).body).toEqual({ setUp: true, signedIn: true, salt: SALT, username: null, email: EMAIL, pcReady: false, claimNeeded: false, emailOn: true });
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
    const put = (code: string, cookie?: string) => on.ask('/api/email', { method: 'PUT', body: { email: EMAIL, code, key: KEY }, cookie });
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

  it('opens the PC gate by its heartbeat, which no cookie, made-up token or website can send', async () => {
    const app = memoria();
    const { cookie } = await app.own('phone');
    const sent = await token(app);
    const ready = async () => (await app.ask('/api/account')).body.pcReady;
    const beat = (more: Ask) => app.ask('/api/desktop/heartbeat', { origin: null, body: { platform: 'windows', appVersion: '0.1.0' }, ...more });
    // A browser's cookie is not the app's token, and a website cannot bring a token along.
    expect((await beat({ origin: HERE, cookie })).status).toBe(401);
    expect((await beat({ headers: { Authorization: `Bearer ${'a'.repeat(43)}` } })).status).toBe(401);
    expect((await beat({ origin: 'https://elsewhere.example.com', headers: { Authorization: `Bearer ${sent}` } })).status).toBe(403);
    expect(await ready()).toBe(false);
    expect((await beat({ headers: { Authorization: `Bearer ${sent}` } })).status).toBe(200);
    expect(await ready()).toBe(true);
  });

  it('is given a token and no cookie, and no website is', async () => {
    const app = memoria();
    await app.own();
    for (const origin of [null, 'http://tauri.localhost']) expect(await token(app, origin)).toMatch(/^[\w-]{43}$/);
    // Only the origin the Windows app really has: not the other schemes, and not the same name on another port.
    for (const origin of ['tauri://localhost', 'https://tauri.localhost', 'http://tauri.localhost:8080', 'http://localhost:5173']) {
      expect((await app.ask('/api/session', { body: { username: EMAIL, key: KEY }, origin, headers: desktop })).status, origin).toBe(403);
    }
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
    expect((await app.ask('/api/session', { origin: 'http://tauri.localhost', headers: auth })).status).toBe(200);
    expect((await app.ask('/api/session', { origin: 'tauri://localhost', headers: auth })).status).toBe(403);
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
  // The gate guides setup and is no lock: a PC is often only a browser, which has a cookie and no app's token.
  it('is ready after a sync from a browser on a PC, signed in by its cookie alone', async () => {
    const app = memoria();
    const { cookie } = await app.own('phone');
    const rows = { seq: 0, rows: [{ c: 'notes', p: 0, v: JSON.stringify({ id: 'note-1' }) }] };
    const sent = await app.ask('/api/sync', { cookie, body: { device: 'browser-one', epoch: null, since: 0, version: 8, kind: 'pc', push: rows } });
    expect(sent.status).toBe(200);
    expect((await app.ask('/api/account')).body.pcReady).toBe(true);
  });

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

const hashed = async (text: string) => {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return btoa(String.fromCharCode(...digest)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
};
const sessionOf = (cookie: string) => hashed(/__Host-memoria=([^;]+)/.exec(cookie)![1]!);
const NEW = 'new@example.com';
const hex = async (parts: string[]) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(parts))))].map((b) => b.toString(16).padStart(2, '0')).join('');
const put = (app: ReturnType<typeof memoria>, cookie: string, more: object = {}) => app.ask('/api/email', { method: 'PUT', body: { email: NEW, code: app.last(), key: KEY, ...more }, cookie });
/** Another device of the owner, signed in with the passphrase. */
const another = async (app: ReturnType<typeof memoria>) => (await app.ask('/api/session', { body: { username: EMAIL, key: KEY } })).cookie;

describe('changing the address', () => {
  it('asks for the passphrase again, with one message for whichever is wrong', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    const { cookie } = await app.own();
    await app.code(NEW, 'add', { cookie });
    const code = app.last();
    const noKey = await put(app, cookie, { code, key: undefined });
    const badKey = await put(app, cookie, { code, key: 'x'.repeat(43) });
    const badCode = await put(app, cookie, { code: code === '000000' ? '111111' : '000000' });
    expect([noKey.status, badKey.status, badCode.status]).toEqual([400, 401, 401]);
    expect(badKey.body).toEqual(badCode.body);
    expect((await app.ask('/api/account', { cookie })).body.email).toBe(EMAIL);
    // Counted like wrong passwords: five, and the sign-in waits.
    for (let i = 0; i < 3; i += 1) await put(app, cookie, { code, key: 'x'.repeat(43) });
    expect((await put(app, cookie, { code })).status).toBe(429);
  });

  it('tells the older address, and not the new one in it', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    const { cookie } = await app.own();
    await app.code(NEW, 'add', { cookie });
    const code = app.last();
    mails = [];
    expect((await put(app, cookie, { code })).status).toBe(200);
    expect(mails.map((m) => m.to)).toEqual([[EMAIL]]);
    expect(mails[0]!.text).toContain('was changed');
    expect(mails[0]!.text + mails[0]!.subject).not.toContain(NEW);
  });
});

describe('a session that ends meanwhile', () => {
  it('does not change the address', async () => {
    const app = memoria();
    const { cookie } = await app.own();
    await app.code(NEW, 'add', { cookie });
    const session = await sessionOf(cookie);
    const changing = app.object.setEmail(session, NEW, MOCK_CODE, await hashed(KEY), 'x');
    app.object.signOut(session);
    expect(await changing).toEqual({ ok: false, reason: 'signed-out' });
    expect(app.kv.get('account')).toMatchObject({ email: EMAIL });
  });

  it('gets no code for a new address', async () => {
    const app = memoria();
    const { cookie } = await app.own();
    const session = await sessionOf(cookie);
    const asking = app.object.requestCode('add', NEW, MOCK_CODE, 'x', session);
    app.object.signOut(session);
    expect(await asking).toEqual({ state: 'signed-out' });
    expect([...app.kv.map.keys()].filter((k) => k.startsWith('code:'))).toEqual([]);
  });

  it('does not save the profile', async () => {
    const app = memoria();
    const { cookie } = await app.own();
    const session = await sessionOf(cookie);
    const text = JSON.stringify({ profile: { name: 'Late', groups: [], facts: [] }, confirmed: true });
    // Signed out while the body is on its way, after the Worker has looked at the session.
    const body = new ReadableStream({ pull: (to) => { app.object.signOut(session); to.enqueue(new TextEncoder().encode(text)); to.close(); } }, { highWaterMark: 0 });
    const request = new Request(`${HERE}/api/profile`, { method: 'PUT', body, duplex: 'half', headers: { Origin: HERE, Cookie: cookie, 'Content-Type': 'application/json', 'Content-Length': String(text.length) } } as RequestInit);
    expect((await load.default.fetch(request, app.env, { waitUntil: () => {} })).status).toBe(401);
    expect(app.kv.get('profile')).toBeUndefined();
  });

  it('takes its waiting codes with it, and another session cannot use them', async () => {
    const app = memoria();
    const { cookie } = await app.own();
    const other = await another(app);
    await app.code(NEW, 'add', { cookie });
    expect((await put(app, other)).status).toBe(401);
    await app.ask('/api/session', { method: 'DELETE', cookie });
    expect([...app.kv.map.keys()].filter((k) => k.startsWith('code:'))).toEqual([]);
  });

  it('a recovery and a change of address delete every waiting code and ticket', async () => {
    const waiting = (app: ReturnType<typeof memoria>) => [...app.kv.map.keys()].filter((k) => k.startsWith('code:') || k.startsWith('ticket:'));
    const app = memoria();
    const { cookie, recovery } = await app.own();
    await app.code(EMAIL, 'signin', from(1));
    app.kv.put('ticket:left', { email: NEW, until: Date.now() + 60_000 });
    expect((await app.ask('/api/recover', { body: { code: recovery, key: KEY, salt: SALT } })).status).toBe(200);
    expect(waiting(app)).toEqual([]);
    const fresh = await another(app);
    await app.code(EMAIL, 'recover', from(2));
    await app.code(NEW, 'add', { cookie: fresh, ...from(3) });
    expect((await put(app, fresh)).status).toBe(200);
    expect(waiting(app)).toEqual([]);
    expect(cookie).not.toBe(fresh);
  });
});

describe('a stranger', () => {
  const sentTo = (email: string) => mails.filter((m) => m.to[0] === email).length;

  it('asking a hundred times from many addresses leaves the owner able to get a code', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    await app.own();
    mails = [];
    for (let i = 0; i < 100; i += 1) await app.code(i % 2 ? EMAIL : OTHER, 'signin', from(i));
    // One email to the owner for the whole burst, and the owner is not made to wait on another connection.
    expect(sentTo(EMAIL)).toBe(1);
    expect((await app.code(EMAIL, 'signin', from(200))).status).toBe(200);
    later(60);
    expect((await app.code(EMAIL, 'signin', from(200))).status).toBe(200);
    expect(sentTo(EMAIL)).toBe(2);
    expect(mails).toHaveLength(2);
  });

  it('asking about other addresses uses up none of the owner’s codes', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    await app.own();
    mails = [];
    for (let i = 0; i < 100; i += 1) {
      await app.code(`someone${i}@example.com`, 'signin', from(i));
      later(1);
    }
    expect((await app.code(EMAIL, 'signin', from(200))).status).toBe(200);
    expect(mails.map((m) => m.to)).toEqual([[EMAIL]]);
  });

  it('who spends the day’s codes leaves some for a new address, and the answers say nothing', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    const { cookie } = await app.own();
    mails = [];
    const answers: unknown[] = [];
    for (let i = 0; i < 30; i += 1) {
      const asked = await app.code(EMAIL, 'signin', from(i));
      answers.push([asked.status, asked.body]);
      later(60);
    }
    expect(new Set(answers.map((a) => JSON.stringify(a))).size).toBe(1);
    const other = await app.code(OTHER, 'signin', from(100));
    expect([other.status, other.body]).toEqual(answers[0]);
    // The day's codes, less what making the account took and what is kept back.
    expect(sentTo(EMAIL)).toBe(LIMITS.codesADay - 1 - 4);
    expect((await app.code(NEW, 'add', { cookie, ...from(101) })).status).toBe(200);
    expect(sentTo(NEW)).toBe(1);
    // The passphrase is not held up by any of it.
    expect((await app.ask('/api/session', { body: { username: EMAIL, key: KEY } })).status).toBe(200);
  });
});

describe('a flood from many addresses', () => {
  /** Every row written, deleted or listed, as the free plan counts them. */
  function counting(app: ReturnType<typeof memoria>) {
    const used = { written: 0, listed: 0 };
    const { put: write, delete: drop, list } = app.kv;
    Object.assign(app.kv, {
      put: (key: string, value: unknown) => (used.written++, write(key, value)),
      delete: (key: string) => (used.written++, drop(key)),
      list: (options: { prefix: string }) => {
        const rows = [...list(options)];
        used.listed += rows.length;
        return rows;
      },
    });
    return used;
  }
  const at = (i: number) => ({ headers: { 'CF-Connecting-IP': `10.${i >> 16}.${(i >> 8) & 255}.${i & 255}` } });

  it('writes and lists only a bounded number of rows, and leaves the owner the passphrase and a new address', async () => {
    const app = memoria();
    const { cookie } = await app.own();
    const used = counting(app);
    for (let i = 0; i < 10_000; i += 1) {
      await app.code(`someone${i}@example.com`, 'signin', at(i));
      await app.ask('/api/session', { body: { username: EMAIL, key: 'x'.repeat(43) }, ...at(i) });
    }
    expect(used.written).toBeLessThan(1_500);
    expect(used.listed).toBeLessThan(1_000);
    expect([...app.kv.map.keys()].filter((k) => k.startsWith('asked'))).toHaveLength(302);
    // Past the day's rows, a new connection leaves nothing behind, and a refused request writes nothing.
    const before = used.written;
    for (let i = 0; i < 100; i += 1) {
      expect((await app.code(OTHER, 'signin', at(20_000 + i))).status).toBe(200);
      expect((await app.ask('/api/session', { body: { username: EMAIL, key: KEY }, ...at(20_000 + i) })).status).toBe(429);
    }
    expect(used.written).toBe(before);
    // A signed-in owner can still have a code for a new address, from a connection never seen before.
    expect((await app.code('new@example.com', 'add', { cookie, ...at(30_000) })).status).toBe(200);
    expect(app.kv.map.has('code:add:new@example.com')).toBe(true);
    later(3600);
    expect((await app.ask('/api/session', { body: { username: EMAIL, key: KEY }, ...at(30_001) })).status).toBe(200);
  }, 60_000);

  it('leaves the owner, on a connection never seen before, a sign-in code at the first try', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    await app.own();
    const used = counting(app);
    mails = [];
    for (let i = 0; i < 10_000; i += 1) expect((await app.code(`someone${i}@example.com`, 'signin', at(i))).status).toBe(200);
    expect((await app.code(EMAIL, 'signin', at(50_000))).status).toBe(200);
    expect(mails.map((m) => m.to)).toEqual([[EMAIL]]);
    expect(used.written).toBeLessThan(1_000);
  }, 60_000);

  it('counts a new IPv6 connection by its /48', async () => {
    const app = memoria();
    const v6 = (i: number) => ({ headers: { 'CF-Connecting-IP': `2001:db8:1:${i.toString(16)}::1` } });
    for (let i = 0; i < LIMITS.codesADayEach; i += 1) {
      expect((await app.code(EMAIL, 'create', v6(i))).status).toBe(200);
      later(60);
    }
    expect((await app.code(EMAIL, 'create', v6(100))).status).toBe(429);
    expect([...app.kv.map.keys()].filter((k) => k.startsWith('asked:'))).toEqual(['asked:2001:db8:1']);
    expect((await app.code(EMAIL, 'create', { headers: { 'CF-Connecting-IP': '2001:db8:2::1' } })).status).toBe(200);
  });

  it('cleans old rows once a day, not on every request', async () => {
    const app = memoria();
    for (let i = 0; i < 20; i += 1) await app.code(EMAIL, 'signin', at(i));
    later(86_400);
    const used = counting(app);
    await app.code(EMAIL, 'signin', at(100));
    expect([...app.kv.map.keys()].filter((k) => k.startsWith('asked:'))).toHaveLength(1);
    const listed = used.listed;
    for (let i = 101; i < 120; i += 1) await app.code(EMAIL, 'signin', at(i));
    expect(used.listed).toBe(listed);
  });
});

describe('the notice to the older address', () => {
  const changed = async (app: ReturnType<typeof memoria>, cookie: string, to = NEW) => {
    later(60);
    await app.code(to, 'add', { cookie });
    return app.ask('/api/email', { method: 'PUT', body: { email: to, code: app.last(), key: KEY }, cookie });
  };

  it('is said to be handed over only when it was', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    const { cookie } = await app.own();
    expect((await changed(app, cookie)).body).toEqual({ told: true });
    // The sender refuses the notice, though the code went.
    later(60);
    await app.code('third@example.com', 'add', { cookie });
    const code = app.last();
    answers = 500;
    expect((await app.ask('/api/email', { method: 'PUT', body: { email: 'third@example.com', code, key: KEY }, cookie })).body).toEqual({ told: false });
  });

  it('is not said to be handed over when the day’s emails are spent', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    const { cookie } = await app.own();
    await app.code(NEW, 'add', { cookie });
    const code = app.last();
    app.kv.put('mail:day', { period: new Date().toISOString().slice(0, 10), count: LIMITS.emailsADay });
    mails = [];
    expect((await app.ask('/api/email', { method: 'PUT', body: { email: NEW, code, key: KEY }, cookie })).body).toEqual({ told: false });
    expect(mails).toEqual([]);
    expect((await app.ask('/api/account', { cookie })).body.email).toBe(NEW);
  });
});

describe('guessing codes', () => {
  /** A wrong code, from a network address of its own, so that only the day's count stands in the way. */
  const guess = (app: ReturnType<typeof memoria>, email: string, i: number, path = '/api/session') =>
    app.ask(path, { body: { email, code: '000000', key: KEY, salt: SALT }, ...from(i) });
  const signsIn = async (app: ReturnType<typeof memoria>, code: string) => (await app.ask('/api/session', { body: { email: EMAIL, code }, ...from(200) })).status;

  async function guessed(times: number, email = EMAIL) {
    const app = memoria(LIVE_ENV, LIVE);
    const { recovery } = await app.own();
    for (let i = 0; i < times; i += 1) {
      // A code dies after five wrong tries, so new ones are asked for now and then: the two kinds share the day's limit.
      if (i % 4 === 0) {
        await app.code(EMAIL, 'signin', from(100 + i));
        await app.code(EMAIL, 'recover', from(150 + i));
        later(61);
      }
      expect((await guess(app, email, i, i % 2 ? '/api/recover' : '/api/session')).status).toBe(401);
    }
    later(61);
    mails = [];
    await app.code(EMAIL, 'signin', from(201));
    return { app, recovery };
  }

  it('leaves a right code good after nine wrong ones', async () => {
    const { app } = await guessed(9);
    expect(mails).toHaveLength(1);
    expect(await signsIn(app, app.last())).toBe(200);
  });

  it('stops checking and sending after ten, until the next day, and leaves the passphrase and the recovery code', async () => {
    const { app, recovery } = await guessed(10);
    // Answered the same, and nothing went out.
    expect(mails).toEqual([]);
    later(61);
    expect((await app.code(EMAIL, 'recover', from(202))).body).toEqual({ state: 'SENT', again: 60 });
    expect(mails).toEqual([]);
    // Even the right code, had there been one, is not looked at.
    app.kv.put(`code:signin:${EMAIL}`, { salt: 's', hash: await hex(['s', 'signin', EMAIL, '123456']), until: Date.now() + 60_000, tries: 0 });
    expect(await signsIn(app, '123456')).toBe(401);
    expect((await app.ask('/api/session', { body: { username: EMAIL, key: KEY }, ...from(203) })).status).toBe(200);
    expect((await app.ask('/api/recover', { body: { code: recovery, key: KEY, salt: SALT }, ...from(204) })).status).toBe(200);
    later(86_400);
    await app.code(EMAIL, 'signin', from(205));
    expect(await signsIn(app, app.last())).toBe(200);
  });

  it('counts only a try that a waiting code was compared with', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    await app.own();
    // No code is waiting, for the owner's address or another: nothing is used up and nothing is written.
    for (let i = 0; i < 12; i += 1) await guess(app, i % 2 ? OTHER : EMAIL, i);
    expect([...app.kv.map.keys()].filter((k) => k.startsWith('bad:'))).toEqual([]);
    mails = [];
    await app.code(EMAIL, 'signin', from(201));
    expect(await signsIn(app, app.last())).toBe(200);
  });

  it('keeps one row, without the address, for the one that had a code', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    await app.own();
    await app.code(EMAIL, 'signin', from(100));
    await guess(app, EMAIL, 1);
    await guess(app, OTHER, 2);
    const rows = [...app.kv.map.keys()].filter((k) => k.startsWith('bad:'));
    expect(rows).toHaveLength(1);
    expect(rows.join()).not.toContain('@');
  });

  it('answers the owner’s address and another alike, before the limit and after it', async () => {
    const { app } = await guessed(10);
    const seen = async (email: string, i: number) => {
      later(61);
      const tried = await guess(app, email, i);
      const asked = await app.code(email, 'signin', from(i + 50));
      return [tried, asked].map((r) => ({ status: r.status, body: r.body, headers: [...r.response.headers] }));
    };
    expect(await seen(EMAIL, 60)).toEqual(await seen(OTHER, 61));
  });

  it('tells the owner once a day that codes are off', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    await app.own();
    mails = [];
    for (let i = 0; i < 14; i += 1) {
      if (i % 4 === 0) {
        await app.code(EMAIL, 'signin', from(100 + i));
        later(61);
      }
      await guess(app, EMAIL, i);
    }
    const told = mails.filter((m) => !m.text.includes('Your code is'));
    expect(told).toHaveLength(1);
    expect(told[0]!.to).toEqual([EMAIL]);
    expect(told[0]!.text).toContain('Too many wrong codes were tried');
    expect(told[0]!.text).toContain('off until tomorrow');
    expect(told[0]!.text).toContain('passphrase');
  });

  it('does not tell past the day’s emails', async () => {
    const { app } = await guessed(9);
    app.kv.put('mail:day', { period: new Date().toISOString().slice(0, 10), count: LIMITS.emailsADay });
    mails = [];
    await guess(app, EMAIL, 70);
    expect(mails).toEqual([]);
  });
});

describe('a client that goes away', () => {
  /** How much is keeping the Worker running at the moment the object is asked to make the change. */
  const heldAt = (app: ReturnType<typeof memoria>, method: 'setEmail' | 'recover' | 'signIn') => {
    const object = app.object as unknown as Record<string, (...args: unknown[]) => unknown>;
    const real = object[method]!.bind(object);
    const seen = { held: -1 };
    object[method] = (...args) => ((seen.held = app.waiting.length), real(...args));
    return seen;
  };

  it('cannot stop the old address being told: the change and the notice are kept running together', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    const { cookie } = await app.own();
    await app.code(NEW, 'add', { cookie });
    const code = app.last();
    const seen = heldAt(app, 'setEmail');
    mails = [];
    await app.ask('/api/email', { method: 'PUT', body: { email: NEW, code, key: KEY }, cookie });
    expect(seen.held).toBeGreaterThan(0);
    expect(mails.map((m) => m.to)).toEqual([[EMAIL]]);
  });

  it('cannot stop the notice after a recovery or a sign-in either', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    const { recovery } = await app.own();
    const signing = heldAt(app, 'signIn');
    await app.ask('/api/session', { body: { username: EMAIL, key: KEY } });
    expect(signing.held).toBeGreaterThan(0);
    const recovering = heldAt(app, 'recover');
    mails = [];
    await app.ask('/api/recover', { body: { code: recovery, key: KEY, salt: SALT } });
    expect(recovering.held).toBeGreaterThan(0);
    expect(mails).toHaveLength(1);
  });
});

describe('the words in the emails', () => {
  it('say passphrase, as the app does', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    await app.own();
    mails = [];
    await app.ask('/api/session', { body: { username: EMAIL, key: KEY } });
    expect(mails[0]!.text).toContain('passphrase');
    expect(mails[0]!.text).not.toMatch(/password/i);
  });
});

/* Starting over, and linking */

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
/** A request from native code: no Origin. */
const asPc = (token?: string): Ask => ({ origin: null, headers: { 'X-Memoria-Client': 'desktop', ...(token ? bearer(token) : {}) } });
const asHub = (token?: string): Ask => ({ origin: null, headers: token ? bearer(token) : { 'X-Memoria-Client': 'hub' } });
const account = { email: EMAIL, key: KEY, salt: SALT, device: { kind: 'pc', name: 'x' } };
const exchange = (app: ReturnType<typeof memoria>, body: object, more: Ask) => app.ask('/api/sync', { body: { device: 'device-old-1', epoch: null, since: 0, version: 10, ...body }, ...more });
const pairHub = async (app: ReturnType<typeof memoria>, cookie: string) => {
  const paired = await app.ask('/api/hubs', { body: {}, cookie });
  return (await app.ask('/api/session', { body: { pair: paired.body.code, name: 'Made-up Brain' }, ...asHub() })).body.token as string;
};

/** Erases a Memoria that has an account, and gives the claim. */
async function erase(app: ReturnType<typeof memoria>, cookie: string) {
  const done = await app.ask('/api/reset', { body: { key: KEY }, cookie });
  expect(done.status).toBe(200);
  later(LIMITS.codeAgain);
  return done.body.claim as string;
}
/** A ticket for a new account, as far as the server goes with this claim. */
async function ticket(app: ReturnType<typeof memoria>, claim?: string, more: Ask = {}) {
  const sent = await app.ask('/api/email/code', { body: { email: EMAIL, use: 'create', ...(claim === undefined ? {} : { claim }) }, ...more });
  if (sent.status !== 200) return { status: sent.status, ticket: undefined };
  later(LIMITS.codeAgain);
  const checked = await app.ask('/api/email/verify', { body: { email: EMAIL, code: app.last(), use: 'create' }, ...more });
  return { status: checked.status, ticket: checked.body.ticket as string };
}

describe('starting over', () => {
  const row = { c: 'notes', p: 1, v: JSON.stringify({ id: 'note-old', blocks: [] }) };

  it('takes the passphrase again, and then nothing is left: no account, session, hub or shared row', async () => {
    const app = memoria();
    const { cookie } = await app.own();
    expect((await exchange(app, { push: { seq: 1, rows: [row] } }, { cookie })).body).toMatchObject({ applied: true });
    const hub = await pairHub(app, cookie);
    expect((await app.ask('/api/reset', { body: { key: 'w'.repeat(43) }, cookie })).status).toBe(401);
    expect((await app.ask('/api/reset', { body: { key: KEY } })).status).toBe(401);
    expect((await app.ask('/api/reset', { body: { key: KEY }, origin: 'https://elsewhere.example', cookie })).status).toBe(403);
    expect((await app.ask('/api/account', { cookie })).body).toMatchObject({ setUp: true });

    const claim = await erase(app, cookie);
    expect(claim).toMatch(/^([2-9A-HJ-NP-Z]{4}-){7}[2-9A-HJ-NP-Z]{4}$/);
    expect(JSON.stringify([...app.kv.map])).not.toContain(claim.replaceAll('-', ''));
    expect([...app.kv.map.keys()]).toEqual(['claim']);
    expect((await app.ask('/api/account', { cookie })).body).toMatchObject({ setUp: false, signedIn: false, claimNeeded: true, pcReady: false });
    expect((await app.ask('/api/profile', { cookie })).status).toBe(401);
    expect((await exchange(app, {}, asHub(hub))).status).toBe(401);
  });

  it('keeps the claim the page made before it asked, so that a lost answer locks nobody out', async () => {
    const app = memoria();
    const { cookie } = await app.own();
    const mine = 'K7MQ-2XHD-9PRT-AAAA-BBBB-CCCC-DDDD-2345';
    for (const claim of ['short', 'A'.repeat(33), `${'A'.repeat(31)}1`, '']) expect((await app.ask('/api/reset', { body: { key: KEY, claim }, cookie })).status).toBe(400);
    expect((await app.ask('/api/account', { cookie })).body).toMatchObject({ setUp: true });
    expect((await app.ask('/api/reset', { body: { key: KEY, claim: mine }, cookie })).body).toEqual({ claim: mine });
    later(LIMITS.codeAgain);
    expect((await ticket(app, 'A'.repeat(32), from(9))).status).toBe(401);
    expect((await ticket(app, mine)).status).toBe(200);
  });

  it('is all or nothing: a stop halfway leaves the account and everything in it', async () => {
    const app = memoria();
    const { cookie } = await app.own();
    await exchange(app, { push: { seq: 1, rows: [row] } }, { cookie });
    const put = app.kv.put;
    app.kv.put = (key, value) => {
      if (key === 'claim') throw new Error('stopped');
      put(key, value);
    };
    await expect(app.ask('/api/reset', { body: { key: KEY }, cookie })).rejects.toThrow('stopped');
    app.kv.put = put;
    expect((await app.ask('/api/account', { cookie })).body).toMatchObject({ setUp: true, signedIn: true, claimNeeded: false });
    expect((await exchange(app, {}, { cookie })).body).toMatchObject({ head: 1 });
  });

  it('lets no one make the next account without the claim, and slows down who guesses', async () => {
    const app = memoria();
    const claim = await erase(app, (await app.own()).cookie);
    expect((await ticket(app)).status).toBe(401);
    expect((await ticket(app, 'A'.repeat(32), from(9))).status).toBe(401);
    expect((await app.ask('/api/account', { body: { ...account, ticket: 'made-up' } })).status).toBe(401);
    expect((await app.ask('/api/account', { body: { ...account, username: 'eve' }, ...asPc() })).status).toBe(401);
    expect(mails).toEqual([]);
    for (let i = 0; i < 5; i += 1) await ticket(app, `wrong-${i}`, from(1));
    expect((await ticket(app, 'wrong-again', from(1))).status).toBe(429);
    // However many tries a stranger makes, the owner's right claim never waits.
    for (let i = 0; i < 70; i += 1) await ticket(app, `wrong-${i}`, from(20 + i));
    expect((await ticket(app, 'wrong-again', from(2))).status).toBe(429);

    const mine = await ticket(app, claim.toLowerCase().replaceAll('-', ''), from(2));
    expect(mine.status).toBe(200);
    // The ticket alone is not enough: the claim goes with the account too.
    expect((await app.ask('/api/account', { body: { ...account, ticket: mine.ticket }, ...from(2) })).status).toBe(429);
    expect((await app.ask('/api/account', { body: { ...account, ticket: mine.ticket, claim }, ...from(2) })).status).toBe(200);
    expect((await app.ask('/api/account')).body).toMatchObject({ setUp: true, claimNeeded: false });
  });

  it('lets the claim make the account without an email, and only the claim', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    const plain = { username: 'Ana', key: KEY, salt: SALT };
    // Never where there was no erase: the address is checked first, as before.
    expect((await app.ask('/api/account', { body: plain })).status).toBe(400);
    const first = await app.own();
    expect((await app.ask('/api/account', { body: plain, cookie: first.cookie })).status).toBe(400);
    const claim = await erase(app, first.cookie);
    for (const wrong of [undefined, '', 'made-up-claim']) expect((await app.ask('/api/account', { body: { ...plain, claim: wrong } })).status).toBe(401);
    expect((await app.ask('/api/account', { body: { ...plain, username: 'a b', claim } })).status).toBe(400);
    const made = await app.ask('/api/account', { body: { ...plain, claim }, ...from(2) });
    expect(made.status).toBe(200);
    expect((await app.ask('/api/account', { cookie: made.cookie })).body).toMatchObject({ setUp: true, signedIn: true, username: 'ana', email: null, claimNeeded: false });
    expect((await app.ask('/api/session', { body: { username: 'ana', key: KEY }, ...from(2) })).status).toBe(200);
    // The claim is used up.
    expect((await app.ask('/api/account', { body: { ...plain, claim }, ...from(2) })).status).toBe(409);
    // The address can be added afterwards.
    expect((await app.ask('/api/email/code', { body: { email: EMAIL, use: 'add' }, cookie: made.cookie, ...from(2) })).status).toBe(200);
    expect((await app.ask('/api/email', { method: 'PUT', body: { email: EMAIL, code: app.last(), key: KEY }, cookie: made.cookie, ...from(2) })).status).toBe(200);
  });

  it('does not count a code that could not be sent against whoever has the claim, and says how long a wait is', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    const claim = await erase(app, (await app.own()).cookie);
    const ask = (more: Ask = {}) => app.ask('/api/email/code', { body: { email: EMAIL, use: 'create', claim }, ...from(9), ...more });
    const emails = (app.kv.get('mail:day') as { count: number }).count;
    answers = 403;
    for (let i = 0; i < LIMITS.codesADayEach + 2; i += 1) {
      const failed = await ask();
      expect(failed.status).toBe(503);
      expect(failed.body.message).toContain('go on without email');
    }
    expect([...app.kv.map.keys()].filter((key) => key.startsWith('code:'))).toEqual([]);
    // The emails stay counted, which ends a run of failures.
    expect((app.kv.get('mail:day') as { count: number }).count).toBe(emails + LIMITS.codesADayEach + 2);
    answers = 200;
    expect((await ask()).status).toBe(200);
    const soon = await ask();
    expect([soon.status, soon.body.message]).toEqual([429, 'A code was asked for a moment ago. Try again in 60 seconds. Or go on without email.']);
    for (let i = 1; i < LIMITS.codesADayEach; i += 1) {
      later(LIMITS.codeAgain);
      expect((await ask()).status).toBe(200);
    }
    later(LIMITS.codeAgain);
    const full = await ask();
    expect(full.status).toBe(429);
    expect(full.body.message).toBe('No more codes for now. Try again in 14 hours. Or go on without email.');
    // A stranger without the claim changes nothing of it.
    expect((await ask({ body: { email: EMAIL, use: 'create' } })).status).toBe(401);
  });

  it('looks at the claim again as the account is made, for an erase that came in between', async () => {
    const off = { ...MOCK_ENV, MEMORIA_EMAIL_MODE: '' };
    const app = memoria(off);
    const maker = { username: 'ana', key: KEY, salt: SALT, device: { kind: 'pc', name: 'x' } };
    const first = await app.ask('/api/account', { body: maker });
    expect(first.status).toBe(200);
    // The stranger's first look at the claim passes, because there is an account; the erase lands before the second.
    const claim = app.object.claim.bind(app.object);
    let mine = '';
    app.object.claim = async (...args) => {
      const seen = await claim(...args);
      app.object.claim = claim;
      // The request this happens inside is among those `ask` would wait for.
      const outer = app.waiting.splice(0);
      mine = (await app.ask('/api/reset', { body: { key: KEY }, cookie: first.cookie })).body.claim as string;
      app.waiting.push(...outer);
      return seen;
    };
    expect((await app.ask('/api/account', { body: { ...maker, username: 'eve' } })).status).toBe(401);
    expect((await app.ask('/api/account')).body).toMatchObject({ setUp: false, claimNeeded: true });
    expect((await app.ask('/api/account', { body: { ...maker, claim: mine } })).status).toBe(200);
  });

  it('can be got back into by whoever can set a secret on the Worker, and by no short one', async () => {
    const secret = 'made-up-secret-of-the-owner-0123456789';
    const app = memoria({ ...MOCK_ENV, MEMORIA_CLAIM: secret });
    await erase(app, (await app.own()).cookie);
    const mine = await ticket(app, secret);
    expect((await app.ask('/api/account', { body: { ...account, ticket: mine.ticket, claim: secret } })).status).toBe(200);
    const short = memoria({ ...MOCK_ENV, MEMORIA_CLAIM: 'short' });
    await erase(short, (await short.own()).cookie);
    expect((await ticket(short, 'short')).status).toBe(401);
  });

  it('brings no prepared profile back', async () => {
    const app = memoria({ ...MOCK_ENV, PROFILE_DRAFT: JSON.stringify({ name: 'Prepared', facts: [] }) });
    const first = await app.own();
    expect((await app.ask('/api/profile', { cookie: first.cookie })).body).toMatchObject({ profile: { name: 'Prepared' } });
    const claim = await erase(app, first.cookie);
    const mine = await ticket(app, claim);
    const made = await app.ask('/api/account', { body: { ...account, ticket: mine.ticket, claim } });
    expect((await app.ask('/api/profile', { cookie: made.cookie })).body).toMatchObject({ profile: null });
  });

  it('warns the owner by email where email is on', async () => {
    const app = memoria(LIVE_ENV, LIVE);
    const { cookie } = await app.own();
    mails = [];
    await erase(app, cookie);
    expect(mails.map((mail) => [mail.to, mail.subject])).toEqual([[[EMAIL], 'Your Memoria was erased']]);
  });

  it('answers a device that synced with the erased copy without taking a thing from it', async () => {
    const app = memoria();
    const first = await app.own();
    const old = (await exchange(app, {}, { cookie: first.cookie })).body.epoch as string;
    const claim = await erase(app, first.cookie);
    const mine = await ticket(app, claim);
    const made = await app.ask('/api/account', { body: { ...account, ticket: mine.ticket, claim } });
    expect((await exchange(app, { epoch: old, push: { seq: 1, rows: [row] } }, { cookie: made.cookie })).body).toEqual({ state: 'erased' });
    expect((await exchange(app, {}, { cookie: made.cookie })).body).toMatchObject({ state: 'ok', head: 0 });
  });
});

describe('a hub made by the owner’s own session', () => {
  it('needs no code, and only native code gets one', async () => {
    const app = memoria();
    const { cookie } = await app.own();
    const signedIn = await app.ask('/api/session', { body: { username: EMAIL, key: KEY, device: { kind: 'pc', name: 'x' } }, ...asPc() });
    const token = signedIn.body.token as string;
    const made = await app.ask('/api/hubs/self', { body: { name: 'Astral Brain' }, ...asPc(token) });
    expect(made.status).toBe(200);
    expect((await exchange(app, {}, asHub(made.body.token as string))).status).toBe(200);
    expect((await app.ask('/api/hubs/self', { body: { name: 'A page' }, cookie })).status).toBe(403);
    expect((await app.ask('/api/hubs/self', { body: { name: 'A hub' }, ...asPc(made.body.token as string) })).status).toBe(401);
  });
});

describe('a link code for a phone', () => {
  const phone = { kind: 'phone', name: 'iPhone' };
  const linking = async () => {
    const app = memoria();
    const { cookie } = await app.own();
    const make = async () => (await app.ask('/api/links', { body: {}, cookie })).body as unknown as { id: string; code: string; url: string; expiresAt: number };
    const use = (link: string, more: Ask = {}) => app.ask('/api/session', { body: { link, device: phone }, ...more });
    return { app, cookie, make, use };
  };

  it('signs the phone in fully, once, and the maker hears of it and can remove it', async () => {
    const { app, cookie, make, use } = await linking();
    const link = await make();
    expect(link.url).toBe(`${HERE}/signin#link=${link.code.replaceAll('-', '')}`);
    expect(link.expiresAt).toBe(Date.now() + 5 * 60_000);
    expect((await app.ask(`/api/links/${link.id}`, { cookie })).body).toEqual({ state: 'waiting' });
    const linked = await use(link.code.toLowerCase());
    expect(linked.status).toBe(200);
    expect((await app.ask('/api/account', { cookie: linked.cookie })).body).toMatchObject({ signedIn: true });
    expect((await exchange(app, {}, { cookie: linked.cookie })).status).toBe(200);
    expect((await use(link.code)).status).toBe(401);
    const heard = (await app.ask(`/api/links/${link.id}`, { cookie })).body as unknown as { state: string; device: { id: string; name: string; kind: string } };
    expect(heard).toMatchObject({ state: 'linked', device: phone });
    expect((await app.ask('/api/devices', { cookie })).body).toMatchObject({ devices: expect.arrayContaining([expect.objectContaining({ id: heard.device.id, name: 'iPhone', kind: 'phone', current: false })]) });
    expect((await app.ask(`/api/devices/${heard.device.id}`, { method: 'DELETE', cookie })).status).toBe(200);
    expect((await app.ask('/api/account', { cookie: linked.cookie })).body).toMatchObject({ signedIn: false });
  });

  it('runs out in five minutes, and a new one ends the one before', async () => {
    const { app, cookie, make, use } = await linking();
    const first = await make();
    const second = await make();
    expect((await use(first.code)).status).toBe(401);
    expect((await app.ask(`/api/links/${first.id}`, { cookie })).body).toEqual({ state: 'gone' });
    later(5 * 60);
    expect((await use(second.code)).status).toBe(401);
    expect((await app.ask(`/api/links/${second.id}`, { cookie })).body).toEqual({ state: 'gone' });
  });

  it('goes with a device that is removed, and so does a code for a PC program', async () => {
    const { app, cookie, make, use } = await linking();
    const phoneCookie = (await use((await make()).code)).cookie;
    const { devices } = (await app.ask('/api/devices', { cookie })).body as unknown as { devices: { id: string; kind: string }[] };
    const link = (await app.ask('/api/links', { body: {}, cookie: phoneCookie })).body as unknown as { code: string };
    const pair = (await app.ask('/api/hubs', { body: {}, cookie: phoneCookie })).body as unknown as { code: string };
    expect((await app.ask(`/api/devices/${devices.find((d) => d.kind === 'phone')!.id}`, { method: 'DELETE', cookie })).status).toBe(200);
    expect((await use(link.code)).status).toBe(401);
    expect((await app.ask('/api/session', { body: { pair: pair.code, name: 'x' }, origin: null, headers: { 'X-Memoria-Client': 'hub' } })).status).toBe(401);
  });

  it('is made only by a signed-in owner, never by a hub, and is not guessed at', async () => {
    const { app, cookie, make, use } = await linking();
    expect((await app.ask('/api/links', { body: {} })).status).toBe(401);
    expect((await app.ask('/api/links', { body: {}, ...asHub(await pairHub(app, cookie)) })).status).toBe(401);
    const link = await make();
    expect((await use(link.code, { origin: 'https://elsewhere.example' })).status).toBe(403);
    for (let i = 0; i < 5; i += 1) expect((await use(`wrong-${i}`, from(3))).status).toBe(401);
    expect((await use('wrong-again', from(3))).status).toBe(429);
    // Neither the right code nor signing in from there is held up by it.
    expect((await use(link.code, from(3))).status).toBe(200);
    expect((await app.ask('/api/session', { body: { username: EMAIL, key: KEY, device: phone }, ...from(3) })).status).toBe(200);
  });
});

