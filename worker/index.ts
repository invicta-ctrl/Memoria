// The lock in front of Memoria. Every request comes here first (run_worker_first in wrangler.jsonc). Without a valid
// session only the sign-in page, the files it names, the manifest and the icons are served.
import { DurableObject } from 'cloudflare:workers';
import { parseProfileFile, readProfile } from '../src/core/profile';
import { Allowance, type Model } from './ai';
import { addressOf, Owner, SESSION_DAYS, type Outcome } from './owner';
import { revise } from './revise';
import { transcribe } from './transcribe';

interface Env {
  ASSETS: Fetcher;
  OWNER: DurableObjectNamespace<OwnerObject>;
  /** Workers AI. The app works without it. */
  AI?: Ai;
  /** A secret: the text of a prepared profile, shown in the setup until the owner has saved one. Never in the repository. */
  PROFILE_DRAFT?: string;
}

const SESSION = '__Host-memoria';
/** Not a secret: this browser has signed in before, so it runs a release that knows about signing in. */
const KNOWN = '__Host-memoria-known';
const DAY = 24 * 60 * 60;
const MAX_BODY = 256 * 1024;

/** One object holds the account, so its first creation, its tries and its sessions are decided in one place. */
export class OwnerObject extends DurableObject<Env> {
  private readonly owner = new Owner(this.ctx.storage.kv);
  private readonly allowance = new Allowance(this.ctx.storage.kv);

  /** Only the two uses of AI come here, after the Worker has checked who sends them: told apart by their path. */
  override fetch(request: Request) {
    const work = new URL(request.url).pathname === '/api/transcribe' ? transcribe : revise;
    return work(request, this.env.AI as Model | undefined, this.allowance);
  }

  state(session: string | null) {
    const account = this.owner.account;
    const signedIn = session !== null && this.owner.isSignedIn(session);
    return { setUp: account !== null, signedIn, salt: account?.salt ?? null, username: signedIn ? account?.username ?? null : null };
  }
  isSignedIn(session: string) { return this.owner.isSignedIn(session); }
  create(...args: Parameters<Owner['create']>) { return this.owner.create(...args); }
  signIn(...args: Parameters<Owner['signIn']>) { return this.owner.signIn(...args); }
  recover(...args: Parameters<Owner['recover']>) { return this.owner.recover(...args); }
  signOut(session: string) { this.owner.signOut(session); }
  getProfile() { return this.owner.profile; }
  setProfile(value: Owner['profile']) { this.owner.profile = value; }
}

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const random = (bytes: number) => crypto.getRandomValues(new Uint8Array(bytes));
const sha256 = async (text: string) => base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));

/** 100 random bits as five groups of four, without letters that look alike. */
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const newRecoveryCode = () => [...random(20)].map((b, i) => (i && i % 4 === 0 ? '-' : '') + ALPHABET[b % 32]).join('');
const plainCode = (code: string) => code.toUpperCase().replace(/[^0-9A-Z]/g, '');

const json = (body: unknown, status = 200, headers: HeadersInit = {}) => {
  const response = Response.json(body, { status, headers });
  response.headers.set('Cache-Control', 'no-store');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  return response;
};
const refuse = (status: number, message: string) => json({ message }, status);

const cookie = (request: Request, name: string) =>
  request.headers.get('Cookie')?.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1) || null;
const setCookie = (name: string, value: string, seconds: number) => `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;

const SALT = /^[A-Za-z0-9_-]{22}$/;
const KEY = /^[A-Za-z0-9_-]{43}$/;
const USERNAME = /^[a-z0-9._-]{3,32}$/;

async function body(request: Request): Promise<Record<string, unknown> | null> {
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) return null;
  if (Number(request.headers.get('Content-Length') ?? Infinity) > MAX_BODY) return null;
  try {
    const value: unknown = await request.json();
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const matches = (value: unknown, pattern: RegExp): value is string => typeof value === 'string' && pattern.test(value);

function problem(outcome: Exclude<Outcome, { ok: true }>, wrong: string): Response {
  if (outcome.reason === 'wait') {
    const minutes = Math.ceil(outcome.seconds / 60);
    return json({ message: `Too many wrong tries. Wait ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}, then try again.` }, 429, { 'Retry-After': String(outcome.seconds) });
  }
  if (outcome.reason === 'exists') return refuse(409, 'Memoria already has an owner. Sign in instead.');
  if (outcome.reason === 'none') return refuse(409, 'Memoria has no owner yet. Reload to set it up.');
  return refuse(401, wrong);
}

async function api(request: Request, path: string, owner: DurableObjectStub<OwnerObject>, session: string | null, draft?: string): Promise<Response> {
  const route = `${request.method} ${path}`;
  // A page on another site cannot act as the owner.
  if (request.method !== 'GET' && request.method !== 'HEAD' && request.headers.get('Origin') !== new URL(request.url).origin) return refuse(403, 'That request did not come from Memoria.');

  if (route === 'GET /api/account') return json(await owner.state(session));

  if (route === 'POST /api/account' || route === 'POST /api/session' || route === 'POST /api/recover') {
    const sent = await body(request);
    if (!sent || !matches(sent.key, KEY)) return refuse(400, 'That could not be read. Reload and try again.');
    const token = base64url(random(32));
    const [keyHash, id] = await Promise.all([sha256(sent.key), sha256(token)]);
    const address = addressOf(request.headers.get('CF-Connecting-IP'));
    const username = typeof sent.username === 'string' ? sent.username.trim().toLowerCase() : '';
    let outcome: Outcome;
    let recovery: string | undefined;
    if (path === '/api/session') outcome = await owner.signIn(username, keyHash, id, address);
    else {
      if (!matches(sent.salt, SALT)) return refuse(400, 'That could not be read. Reload and try again.');
      recovery = newRecoveryCode();
      const key = { salt: sent.salt, keyHash, recoveryHash: await sha256(plainCode(recovery)) };
      if (path === '/api/account') {
        if (!USERNAME.test(username)) return refuse(400, 'Use 3 to 32 letters, numbers, dots, dashes or underscores.');
        outcome = await owner.create(username, key, id);
      } else outcome = await owner.recover(await sha256(plainCode(String(sent.code ?? ''))), key, id, address);
    }
    if (!outcome.ok) return problem(outcome, path === '/api/session' ? 'That username and password do not match.' : 'That recovery code is not right.');
    const response = json(recovery ? { recovery } : {});
    response.headers.append('Set-Cookie', setCookie(SESSION, token, SESSION_DAYS * DAY));
    response.headers.append('Set-Cookie', setCookie(KNOWN, '1', 400 * DAY));
    return response;
  }

  if (!session || !(await owner.isSignedIn(session))) return refuse(401, 'Sign in first.');

  // The app asks with HEAD whether its sign-in still holds.
  if (route === 'HEAD /api/session' || route === 'GET /api/session') return json({});
  // Passed on unread: reading it is the work the Durable Object has the time for.
  if (route === 'POST /api/revise' || route === 'POST /api/transcribe') return owner.fetch(request);
  if (route === 'DELETE /api/session') {
    await owner.signOut(session);
    return json({}, 200, { 'Set-Cookie': setCookie(SESSION, '', 0) });
  }
  if (route === 'GET /api/profile') {
    const saved = await owner.getProfile();
    return json({ ...saved, profile: saved.profile ?? (draft ? parseProfileFile(draft) : null) });
  }
  if (route === 'PUT /api/profile') {
    const sent = await body(request);
    const profile = sent && readProfile(sent.profile);
    if (!profile || typeof sent.confirmed !== 'boolean') return refuse(400, 'That profile could not be read.');
    await owner.setProfile({ profile, confirmed: sent.confirmed });
    return json({});
  }
  return refuse(404, 'There is nothing here.');
}

/**
 * A browser that opened Memoria before it had its own sign-in still runs that release's service worker, which answers
 * every page from its cache and would never show the sign-in. It asks for /sw.js, gets this, and starts clean.
 */
const RETIRE = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  for (const key of await caches.keys()) await caches.delete(key);
  await self.registration.unregister();
  // Not awaited: a page cannot load while its worker is still starting.
  for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate(client.url);
})()));`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const owner = env.OWNER.get(env.OWNER.idFromName('owner'));
    const token = cookie(request, SESSION);
    const session = token && (await sha256(token));

    if (path === '/api' || path.startsWith('/api/')) return api(request, path, owner, session, env.PROFILE_DRAFT);
    if (path === '/mcp' || path.startsWith('/mcp/')) return refuse(404, 'There is nothing here.');
    if (request.method !== 'GET' && request.method !== 'HEAD') return refuse(405, 'That is not allowed.');
    if (path === '/signin' || path === '/manifest.webmanifest') return env.ASSETS.fetch(request);
    if (session && (await owner.isSignedIn(session))) return env.ASSETS.fetch(request);

    if (path.startsWith('/icons/')) {
      const icon = await env.ASSETS.fetch(request);
      // A name that does not exist gets the app's page, which is not for everyone.
      if (icon.status === 304 || icon.headers.get('Content-Type')?.startsWith('image/')) return icon;
    }

    if (path.startsWith('/assets/')) {
      const page = await (await env.ASSETS.fetch(new URL('/signin', url))).text();
      if (page.includes(`"${path}"`)) return env.ASSETS.fetch(request);
    }
    if (path === '/sw.js' && !cookie(request, KNOWN)) return new Response(RETIRE, { headers: { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' } });
    // The browser carries #/focus over to the sign-in page by itself. Anything that is not a page is refused, so the
    // service worker can never save the sign-in page as the app.
    if (request.headers.get('Sec-Fetch-Mode') === 'navigate') return new Response(null, { status: 303, headers: { Location: '/signin', 'Cache-Control': 'no-store' } });
    return refuse(401, 'Sign in first.');
  },
} satisfies ExportedHandler<Env>;
