// The lock in front of Memoria. Every request comes here first (run_worker_first in wrangler.jsonc). Without a valid
// session only the sign-in page, the files it names, the manifest and the icons are served.
import { DurableObject } from 'cloudflare:workers';
import { CODE, EMAIL, LIMITS, MOCK_CODE, tidyEmail, type AccountState, type CodeSent, type CodeUse, type DeviceKind } from '../src/core/account-api';
import { parseProfileFile, readProfile } from '../src/core/profile';
import { Allowance } from './ai';
import { Cards, serveCards } from './cards';
import { codeHash, Codes, newCode } from './codes';
import { changedMail, codeMail, codesOffMail, deviceMail, erasedMail, mailMode, sendMail, type EmailEnv } from './email';
import { handleDesktopRequest } from './desktop';
import { hubIdOf } from './hub-id';
import { PcMaps, Reach, serveMap } from './pc';
import { addressOf, Owner, PAIR_MINUTES, SESSION_DAYS, type Claims, type NewKey, type Outcome } from './owner';
import { DEVICE, serveExchange, SESSION_HEADER, Shared, type Sql } from './sync';
import { serveTelemetry, watch } from './telemetry';
import { transcribe } from './transcribe';

interface Env extends EmailEnv {
  ASSETS: Fetcher;
  OWNER: DurableObjectNamespace<OwnerObject>;
  /** Workers AI. The app works without it. */
  AI?: Ai;
  /** A secret: the text of a prepared profile, shown in the setup until the owner has saved one. Never in the repository. */
  PROFILE_DRAFT?: string;
  /** A claim the owner sets on the Worker when the one shown at an erase was lost. 32 characters or more. */
  MEMORIA_CLAIM?: string;
  /** Private R2 bucket holding the single active Windows installer + latest.json. */
  MEMORIA_R2?: R2Bucket;
  /** Shared publish token for GitHub Actions desktop releases. */
  DESKTOP_PUBLISH_TOKEN?: string;
  /** A secret for the PC's telemetry alone. */
  ASTRAL_TELEMETRY_TOKEN?: string;
  /** A secret: where outage alerts go. */
  MEMORIA_ALERT_EMAIL?: string;
}

/** Marks the line a PC holds open, beside the hash of its token. A device's line has its session alone. */
const PC_LINE = 'pc-line';
const SESSION = '__Host-memoria';
/** Not a secret: this browser has signed in before, so it runs a release that knows about signing in. */
const KNOWN = '__Host-memoria-known';
const DAY = 24 * 60 * 60;
const MAX_BODY = 256 * 1024;
/** The Windows app's own page, as Tauri serves it there (src-tauri/tauri.conf.json). No other origin stands for it. */
const DESKTOP_ORIGIN = 'http://tauri.localhost';
const USES: CodeUse[] = ['create', 'signin', 'recover', 'add'];
const KINDS: DeviceKind[] = ['pc', 'phone', 'tablet'];

/** What an address is counted by, so that one that was only typed is not kept. */
const nameless = (email: string) => codeHash('', 'signin', email, '');

/** One object holds the account, so its first creation, its tries and its sessions are decided in one place. */
export class OwnerObject extends DurableObject<Env> {
  private readonly owner = new Owner(this.ctx.storage.kv);
  private readonly codes = new Codes(this.ctx.storage.kv);
  private readonly allowance = new Allowance(this.ctx.storage.kv);
  /** The copy that the owner's devices share. */
  private readonly shared: Shared;
  /** What stays on the PC, as light cards. */
  private readonly cards: Cards;
  /** The light map of what is on the PC. */
  private readonly maps: PcMaps;
  /** The PC itself, while it is on. */
  private readonly pc = new Reach<WebSocket>(
    () => this.ctx.getWebSockets(PC_LINE).filter((line) => line.readyState === WebSocket.OPEN && this.ctx.getTags(line).some((tag) => tag !== PC_LINE && this.owner.isHub(tag))),
    (line) => this.ctx.getWebSocketAutoResponseTimestamp(line)?.getTime() ?? null,
  );

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const sql: Sql = {
      all: (query, ...values) => ctx.storage.sql.exec(query, ...values).toArray(),
      atomic: (work) => ctx.storage.transactionSync(work),
    };
    this.shared = new Shared(sql);
    this.cards = new Cards(sql, this.shared);
    this.maps = new PcMaps(sql, this.shared);
    // Answered without waking the object, so that a phone can tell a dead connection from a quiet one.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  /** What the Worker passes on unread, after its own checks of who sends it. */
  override fetch(request: Request) {
    const path = new URL(request.url).pathname;
    if (path === '/api/sync') return serveExchange(request, { scopeOf: (session) => this.owner.scopeOf(session), shared: this.shared, taken: (head, device) => this.tell(head, device) });
    if (path === '/api/cards') return serveCards(request, { scopeOf: (session) => this.owner.scopeOf(session), cards: this.cards });
    if (path === '/api/map') return serveMap(request, { scopeOf: (session) => this.owner.scopeOf(session), maps: this.maps });
    if (path === '/api/hub/live') return this.pcLine(request);
    if (path === '/api/pc') return this.askPc(request);
    if (path === '/api/sync/live') return this.live(request);
    return transcribe(request, this.env.AI as Parameters<typeof transcribe>[1], this.allowance);
  }

  /** A connection that only ever says that something changed. It sleeps with the object. */
  private live(request: Request): Response {
    const session = request.headers.get(SESSION_HEADER) ?? '';
    const device = new URL(request.url).searchParams.get('device') ?? '';
    if (!this.owner.isSignedIn(session)) return refuse(401, 'Sign in first.');
    if (!DEVICE.test(device)) return refuse(400, 'That could not be read.');
    const { 0: client, 1: server } = new WebSocketPair();
    // Tagged with its session, so that signing out closes it.
    this.ctx.acceptWebSocket(server, [session]);
    server.serializeAttachment(device);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** The line of a PC that lets the phone in. One each: an older one of the same PC is a connection that was lost. */
  private pcLine(request: Request): Response {
    const hub = request.headers.get(SESSION_HEADER) ?? '';
    if (!this.owner.isHub(hub)) return refuse(401, 'Not paired.');
    this.hangUp(hub);
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [PC_LINE, hub]);
    this.pc.opened(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Is the PC on, or a question to it, for a device that is signed in now. */
  private async askPc(request: Request): Promise<Response> {
    const ask = request.method === 'GET' ? null : await body(request);
    if (!this.owner.isSignedIn(request.headers.get(SESSION_HEADER) ?? '')) return refuse(401, 'Sign in first.');
    if (request.method === 'GET') return json({ on: this.pc.on });
    const said = await this.pc.ask(ask);
    // The PC may take a while, and this device may have been signed out meanwhile.
    return this.owner.isSignedIn(request.headers.get(SESSION_HEADER) ?? '') ? said : refuse(401, 'Sign in first.');
  }

  private isPc(socket: WebSocket) { return this.ctx.getTags(socket).includes(PC_LINE); }
  /** The PC answers. Nothing is expected from a device, so what one says is dropped. */
  override webSocketMessage(socket: WebSocket, message: string | ArrayBuffer) { if (this.isPc(socket)) this.pc.said(socket, message); }
  override webSocketClose(socket: WebSocket) { if (this.isPc(socket)) this.pc.gone(socket); }
  override webSocketError(socket: WebSocket) { if (this.isPc(socket)) this.pc.gone(socket); }
  /** The lines of the owner's devices, without the PC's. */
  private get deviceLines() { return this.ctx.getWebSockets().filter((socket) => !this.isPc(socket)); }

  private tell(head: number, sender: string) {
    for (const socket of this.deviceLines) {
      try {
        // A session can also end by running out, or by being pushed out by newer ones.
        if (!this.ctx.getTags(socket).every((session) => this.owner.isSignedIn(session))) socket.close(4001, 'Signed out');
        else if (socket.deserializeAttachment() !== sender) socket.send(String(head));
      } catch {
        // A connection that has just gone does not stop the others from hearing.
      }
    }
  }

  private hangUp(session?: string) {
    for (const socket of this.ctx.getWebSockets(session)) {
      try {
        socket.close(4001, 'Signed out');
      } catch {
        // Gone already.
      }
    }
  }

  state(session: string | null): Omit<AccountState, 'emailOn'> {
    const account = this.owner.account;
    const signedIn = session !== null && this.owner.isSignedIn(session);
    return {
      setUp: account !== null,
      signedIn,
      salt: account?.salt ?? null,
      username: signedIn ? account?.username || null : null,
      email: signedIn ? account?.email ?? null : null,
      pcReady: this.shared.pcReady || this.owner.hubOn,
      claimNeeded: this.owner.claimNeeded,
    };
  }
  isSignedIn(session: string) { return this.owner.isSignedIn(session); }
  isHub(token: string) { return this.owner.isHub(token); }
  hubSeen(token: string, ready: boolean) { this.owner.hubSeen(token, ready); }
  pairHub(...args: Parameters<Owner['pair']>) { return this.owner.pair(...args); }
  /** False when the session has ended since the Worker looked. */
  pairCode(session: string, codeHash: string) {
    if (!this.owner.isSignedIn(session)) return false;
    this.owner.pairCode(codeHash);
    return true;
  }
  hubs(session: string) { return this.owner.isSignedIn(session) ? this.owner.hubs : null; }
  removeHub(session: string, id: string) {
    if (!this.owner.isSignedIn(session)) return false;
    this.owner.removeHub(id);
    // What it told of itself goes with it. Another PC sends its own within the hour.
    this.maps.erase();
    for (const line of this.ctx.getWebSockets(PC_LINE)) {
      if (this.ctx.getTags(line).some((tag) => tag !== PC_LINE && this.owner.isHub(tag))) continue;
      this.pc.gone(line);
      line.close(4001, 'Removed');
    }
    return true;
  }
  /** The PC app's heartbeat, for a session that still holds. */
  pcSeen(session: string) { if (this.owner.isSignedIn(session)) this.shared.pcSeen(); }
  /** False when there is no room for this alert email in the day or the month. */
  spendAlertEmail(allClear: boolean) { return this.codes.spendAlert(allClear); }
  async create(username: string, key: NewKey, session: string, claimHash: string): Promise<Outcome> {
    const claims = await this.claims(claimHash);
    return this.owner.create(username, key, session, undefined, claims);
  }

  private async claims(given: string): Promise<Claims> {
    const secret = plainCode(this.env.MEMORIA_CLAIM ?? '');
    return { given, secret: secret.length >= 32 ? await sha256(secret) : null };
  }

  /** Whether the next account may be made with this claim: always, unless this Memoria was erased. */
  async claim(claimHash: string, address: string): Promise<Outcome> {
    return this.owner.claim(await this.claims(claimHash), address);
  }

  /**
   * Erases the account and everything it holds, all or nothing: one transaction, so that no stop halfway leaves a
   * Memoria with neither an account nor a claim. Only the claim and the names of the erased copies stay.
   */
  reset(session: string, keyHash: string, claimHash: string, address: string): Outcome | { ok: false; reason: 'signed-out' } | { ok: true; email: string | null } {
    if (!this.owner.isSignedIn(session)) return { ok: false, reason: 'signed-out' };
    const outcome = this.owner.tried(() => this.owner.keyIs(keyHash), address, () => undefined);
    if (!outcome.ok) return outcome;
    const email = this.owner.account?.email ?? null;
    this.ctx.storage.transactionSync(() => {
      // Read before anything goes: the list is kept in the copy that is emptied.
      const erased = [...this.shared.erased, this.shared.epoch].slice(-20);
      this.owner.erase(claimHash);
      this.shared.erase(erased);
      this.cards.erase();
      this.maps.erase();
    });
    this.hangUp();
    return { ok: true, email };
  }

  /** A prepared profile is for the first account only, never for the one made after an erase. */
  isPrepared() { return this.shared.erased.length === 0; }
  describe(...args: Parameters<Owner['describe']>) { this.owner.describe(...args); }
  useLink(...args: Parameters<Owner['useLink']>) { return this.owner.useLink(...args); }
  makeLink(session: string, codeHash: string, id: string) { return this.owner.isSignedIn(session) ? this.owner.makeLink(codeHash, id) : null; }
  linkState(session: string, id: string) { return this.owner.isSignedIn(session) ? this.owner.linkState(id) : null; }
  devices(session: string) { return this.owner.isSignedIn(session) ? this.owner.devices(session) : null; }
  removeDevice(session: string, id: string) {
    if (!this.owner.isSignedIn(session)) return false;
    this.owner.removeDevice(id);
    for (const socket of this.deviceLines) {
      if (!this.ctx.getTags(socket).every((held) => this.owner.isSignedIn(held))) socket.close(4001, 'Signed out');
    }
    return true;
  }
  addHub(session: string, token: string, name: string) {
    return this.owner.isSignedIn(session) ? this.owner.addHub(token, name) : null;
  }
  signIn(...args: Parameters<Owner['signIn']>) { return this.owner.signIn(...args); }
  recover(...args: Parameters<Owner['recover']>) { return this.ended(this.owner.recover(...args)); }

  /**
   * Counts the request, keeps the code if it is to be sent, and says whether to send it. For signing in and
   * recovering, nothing in the answer depends on whose address was given.
   */
  async requestCode(use: CodeUse, email: string, code: string, client: string, session: string): Promise<{ state: 'exists' } | { state: 'signed-out' } | { state: 'wait'; seconds: number } | { state: 'ok'; send: boolean }> {
    const salt = crypto.randomUUID();
    const hash = await codeHash(salt, use, email, code);
    const who = await nameless(email);
    // Nothing from here on waits, so two requests cannot both pass a limit, and a session that ended is seen.
    if (use === 'add' && !this.owner.isSignedIn(session)) return { state: 'signed-out' };
    const account = this.owner.account;
    if (use === 'create' && account) return { state: 'exists' };
    const seconds = this.codes.ask(client, use);
    if (seconds) return { state: 'wait', seconds };
    const secret = use === 'signin' || use === 'recover';
    const room = this.codes.room(use);
    const send = room && (!secret || (account?.email === email && !this.codes.blocked(who))) && !this.codes.onItsWay(use, email, session);
    if (send) {
      this.codes.keep(use, email, salt, hash, session);
      this.codes.spendEmail();
    }
    return { state: 'ok', send };
  }

  /** For the owner alone, who has the claim or is signed in: a code that could not be sent does not count. */
  codeFailed(use: CodeUse, email: string, client: string) {
    if (use === 'add' || this.owner.claimNeeded) this.codes.giveBack(client, use, email);
  }

  /** Makes the hash of a given code first. What it returns uses the code up, inside the caller's synchronous part. */
  private async proof(use: CodeUse, email: string, code: string, session?: string): Promise<() => boolean> {
    const hash = await codeHash(this.codes.salt(use, email) ?? '', use, email, code);
    const check = () => this.codes.check(use, email, hash, session);
    if (use !== 'signin' && use !== 'recover') return check;
    const who = await nameless(email);
    return () => this.codes.guess(who, use, email, check);
  }

  /** A code for an account not made yet, changed for a ticket. */
  async verify(email: string, code: string, ticket: string, address: string): Promise<Outcome> {
    const proof = await this.proof('create', email, code);
    if (this.owner.account) return { ok: false, reason: 'exists' };
    return this.owner.tried(proof, address, () => this.codes.ticket(ticket, email));
  }

  async createByTicket(email: string, ticket: string, key: NewKey, session: string, claimHash: string): Promise<Outcome> {
    const claims = await this.claims(claimHash);
    // Nothing waits from here on.
    if (this.owner.account) return { ok: false, reason: 'exists' };
    if (!this.codes.useTicket(ticket, email)) return { ok: false, reason: 'wrong' };
    return this.owner.create('', key, session, email, claims);
  }

  async signInByCode(email: string, code: string, session: string, address: string) {
    const proof = await this.proof('signin', email, code);
    return this.owner.signInByCode(email, proof, session, address);
  }

  async recoverByCode(email: string, code: string, key: NewKey, session: string, address: string) {
    const proof = await this.proof('recover', email, code);
    return this.ended(this.owner.recoverByCode(email, proof, key, session, address));
  }

  setRecovery(session: string, keyHash: string, recoveryHash: string, address: string): Outcome | { ok: false; reason: 'signed-out' } {
    return this.owner.isSignedIn(session) ? this.owner.setRecovery(keyHash, recoveryHash, address) : { ok: false, reason: 'signed-out' };
  }

  /** `old`: the address that was replaced, to be told, with that email already counted. */
  async setEmail(session: string, email: string, code: string, keyHash: string, address: string): Promise<Outcome | { ok: true; old: string } | { ok: false; reason: 'signed-out' }> {
    const proof = await this.proof('add', email, code, session);
    // Looked at again, with nothing waiting between it and the write.
    if (!this.owner.isSignedIn(session)) return { ok: false, reason: 'signed-out' };
    const old = this.owner.account?.email;
    const outcome = this.owner.setEmail(email, keyHash, proof, address);
    if (!outcome.ok) return outcome;
    this.codes.forget();
    return old && old !== email && this.codes.spendEmail() ? { ok: true, old } : outcome;
  }

  /** Where to tell of a new sign-in, counted as sent. null: there is no address, or enough was said today. */
  newDevice(): string | null {
    const email = this.owner.account?.email;
    return email && this.codes.spendNotice() ? email : null;
  }

  /** Where to say that codes are off for the day, once, with that email counted. null: they are not, or it was said. */
  async codesOff(): Promise<string | null> {
    const email = this.owner.account?.email;
    if (!email) return null;
    const who = await nameless(email);
    return this.codes.blocked(who) && this.codes.spendBlockedNotice() ? email : null;
  }

  /** A recovery ends every session, and every code and ticket still waiting. */
  private ended(outcome: Outcome): Outcome {
    if (outcome.ok) {
      this.codes.forget();
      this.hangUp();
    }
    return outcome;
  }
  signOut(session: string) {
    this.owner.signOut(session);
    this.codes.forgetSession(session);
    this.hangUp(session);
  }
  getProfile() { return this.owner.profile; }
  /** False when the session has ended since the Worker looked. */
  setProfile(session: string, value: Owner['profile']) {
    if (!this.owner.isSignedIn(session)) return false;
    this.owner.profile = value;
    return true;
  }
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

/** The request with the session the Worker has checked, in place of any such header the browser sent. */
function withSession(request: Request, session: string): Request {
  const headers = new Headers(request.headers);
  headers.set(SESSION_HEADER, session);
  return new Request(request, { headers });
}

function problem(outcome: Exclude<Outcome, { ok: true }>, wrong: string): Response {
  if (outcome.reason === 'wait') {
    const minutes = Math.ceil(outcome.seconds / 60);
    return json({ message: `Too many wrong tries. Wait ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}, then try again.` }, 429, { 'Retry-After': String(outcome.seconds) });
  }
  if (outcome.reason === 'exists') return refuse(409, 'Memoria already has an owner. Sign in instead.');
  if (outcome.reason === 'none') return refuse(409, 'Memoria has no owner yet. Reload to set it up.');
  return refuse(401, wrong);
}

/** A pairing code: three groups of four, in the recovery code's letters. */
const newPairingCode = () => [...random(12)].map((b, i) => (i && i % 4 === 0 ? '-' : '') + ALPHABET[b % 32]).join('');
const HUB_NAME = /^[^\p{C}]{1,40}$/u;

const claimHash = (claim: unknown) => sha256(plainCode(typeof claim === 'string' ? claim.slice(0, 200) : ''));
const newClaim = () => [...random(32)].map((b, i) => (i && i % 4 === 0 ? '-' : '') + ALPHABET[b % 32]).join('');
const CLAIM = /^[2-9A-HJ-NP-Z]{32}$/;
const CLAIM_WRONG = 'That claim code is not right. It was shown when this Memoria was erased.';
const deviceName = (device: unknown) => {
  const name = (device as { name?: unknown } | null)?.name;
  return typeof name === 'string' ? name.replace(/\p{C}/gu, '').slice(0, 40) || 'A device' : 'A device';
};

/** Trades a pairing code for a hub's own token. Only its hash is kept here. No cookie is set. */
async function pairHub(sent: Record<string, unknown>, owner: DurableObjectStub<OwnerObject>, address: string): Promise<{ response: Response; paired: boolean }> {
  const name = typeof sent.name === 'string' ? sent.name.trim() : '';
  if (typeof sent.pair !== 'string' || sent.pair.length > 40 || !HUB_NAME.test(name)) return { response: unread(), paired: false };
  const token = base64url(random(32));
  const id = await sha256(token);
  const outcome = await owner.pairHub(await sha256(plainCode(sent.pair)), id, name, address);
  if (outcome.ok) return { response: json({ token, id: hubIdOf(id) }), paired: true };
  const response = outcome.reason === 'full' ? refuse(409, 'Five hubs are paired already. Remove one in Core first.') : problem(outcome, 'That code is not right or has run out.');
  return { response, paired: false };
}

/** Who sends a request: which session it carries, and whether it may change anything. */
interface Caller {
  /** The hash of the token in the cookie, or in the desktop app's Authorization header. */
  session: string | null;
  /** From Memoria's own page, or from the desktop app, which no website can pose as. */
  trusted: boolean;
  /** The desktop app, which is given its token in the answer instead of a cookie. */
  desktop: boolean;
  /** A program that says it is a hub, with no cookie and no page's Origin: all that pairing asks of where it comes from. */
  hub: boolean;
}

const readEmail = (value: unknown): string | null => {
  const email = typeof value === 'string' && value.length <= 320 ? tidyEmail(value) : '';
  return EMAIL.test(email) ? email : null;
};
const readKind = (device: unknown): DeviceKind | null => KINDS.find((kind) => kind === (device as { kind?: unknown } | null)?.kind) ?? null;
const unread = () => refuse(400, 'That could not be read. Reload and try again.');
const noEmail = () => refuse(501, 'Email is not set up here.');

/** How long a wait is, in the words of a person. */
const span = (seconds: number): string => {
  const [n, unit] = seconds < 100 ? [seconds, 'second'] : seconds < 5400 ? [Math.ceil(seconds / 60), 'minute'] : seconds < 172_800 ? [Math.ceil(seconds / 3600), 'hour'] : [Math.ceil(seconds / 86_400), 'day'];
  return `${n} ${unit}${n === 1 ? '' : 's'}`;
};

/** Asks for a code. For signing in and recovering, the answer is the same whosever address it is. */
async function emailCode(request: Request, env: Env, ctx: ExecutionContext, owner: DurableObjectStub<OwnerObject>, session: string | null): Promise<Response> {
  const sent = await body(request);
  const use = USES.find((u) => u === sent?.use);
  if (!sent || !use) return unread();
  if (use === 'add' && !(session && (await owner.isSignedIn(session)))) return refuse(401, 'Sign in first.');
  const mode = mailMode(env, new URL(request.url).hostname);
  if (!mode) return noEmail();
  const email = readEmail(sent.email);
  if (!email) return refuse(400, 'That does not look like an email address.');
  if (use === 'create') {
    const claimed = await owner.claim(await claimHash(sent.claim), addressOf(request.headers.get('CF-Connecting-IP')));
    if (!claimed.ok) return problem(claimed, CLAIM_WRONG);
  }
  const code = mode === 'mock' ? MOCK_CODE : newCode();
  const client = addressOf(request.headers.get('CF-Connecting-IP'));
  const asked = await owner.requestCode(use, email, code, client, session ?? '');
  if (asked.state === 'signed-out') return refuse(401, 'Sign in first.');
  if (asked.state === 'exists') return problem({ ok: false, reason: 'exists' }, '');
  // Whoever has the claim needs no email to make the account.
  const without = use === 'create' && (await owner.state(null)).claimNeeded ? ' Or go on without email.' : '';
  if (asked.state === 'wait') return json({ message: `${asked.seconds <= LIMITS.codeAgain ? 'A code was asked for a moment ago.' : 'No more codes for now.'} Try again in ${span(asked.seconds)}.${without}` }, 429, { 'Retry-After': String(asked.seconds) });
  if (asked.send && mode === 'live') {
    const delivery = sendMail(env, email, codeMail(code, LIMITS.codeMinutes));
    // Not waited for where waiting, or failing, would say that the address is the owner's.
    if (use === 'signin' || use === 'recover') ctx.waitUntil(delivery);
    else if (!(await delivery)) {
      await owner.codeFailed(use, email, client);
      return refuse(503, `The email service did not take a message to that address, so no code is on its way.${without || ' Try again in a minute.'}`);
    }
  }
  return json({ state: 'SENT', again: LIMITS.codeAgain } satisfies CodeSent);
}

const WRONG_CODE = 'That code is not right or has run out.';

async function api(request: Request, env: Env, ctx: ExecutionContext, path: string, owner: DurableObjectStub<OwnerObject>, { session, trusted, desktop, hub }: Caller): Promise<Response> {
  const route = `${request.method} ${path}`;
  const url = new URL(request.url);
  // Only ever read, by the signed-in owner. It has its own headers, so it answers before the rules below.
  if (path === '/api/telemetry') return serveTelemetry(request, env.MEMORIA_R2, !!session && (await owner.isSignedIn(session)));
  // A page on another site cannot act as the owner.
  if (request.method !== 'GET' && request.method !== 'HEAD' && !trusted) return refuse(403, 'That request did not come from Memoria.');
  const address = addressOf(request.headers.get('CF-Connecting-IP'));
  const mode = mailMode(env, url.hostname);

  if (route === 'GET /api/account') return json({ ...(await owner.state(session)), emailOn: mode !== null } satisfies AccountState);
  if (route === 'POST /api/email/code') return emailCode(request, env, ctx, owner, session);

  if (route === 'POST /api/email/verify') {
    const sent = await body(request);
    const email = readEmail(sent?.email);
    if (!sent || !email || !matches(sent.code, CODE) || sent.use !== 'create') return unread();
    if (!mode) return noEmail();
    const ticket = base64url(random(32));
    const outcome = await owner.verify(email, sent.code, await sha256(ticket), address);
    return outcome.ok ? json({ ticket }) : problem(outcome, WRONG_CODE);
  }

  if (route === 'POST /api/account' || route === 'POST /api/session' || route === 'POST /api/recover') {
    const sent = await body(request);
    if (!sent) return unread();
    if (path === '/api/session' && sent.pair !== undefined) {
      if (!hub) return refuse(403, 'That request did not come from a hub.');
      const { response, paired } = await pairHub(sent, owner, address);
      // Said like a new sign-in: something new can reach the owner's notes.
      if (paired) {
        ctx.waitUntil((async () => {
          const to = await owner.newDevice();
          if (to && mode === 'live') await sendMail(env, to, deviceMail('pc', new Date()));
        })().catch(() => undefined));
      }
      return response;
    }
    const token = base64url(random(32));
    const id = await sha256(token);
    const username = typeof sent.username === 'string' ? sent.username.trim().toLowerCase() : '';
    // An emailed code stands where a password or the recovery code would.
    const byEmail = sent.email !== undefined;
    const email = readEmail(sent.email);
    if (byEmail && !email) return unread();
    let outcome: Outcome;
    let recovery: string | undefined;
    let wrong = 'That name and passphrase do not match.';
    if (path === '/api/session') {
      if (sent.link !== undefined) {
        wrong = 'That code is not right or has run out.';
        outcome = await owner.useLink(await sha256(plainCode(String(sent.link).slice(0, 40))), id, address);
      } else if (byEmail) {
        if (!mode) return noEmail();
        if (!matches(sent.code, CODE)) return unread();
        wrong = WRONG_CODE;
        outcome = await owner.signInByCode(email!, sent.code, id, address);
      } else {
        if (!matches(sent.key, KEY)) return unread();
        outcome = await owner.signIn(username, await sha256(sent.key), id, address);
      }
    } else {
      if (!matches(sent.salt, SALT) || !matches(sent.key, KEY)) return unread();
      recovery = newRecoveryCode();
      const key = { salt: sent.salt, keyHash: await sha256(sent.key), recoveryHash: await sha256(plainCode(recovery)) };
      if (path === '/api/account') {
        const claim = await claimHash(sent.claim);
        const claimed = await owner.claim(claim, address);
        if (!claimed.ok) return problem(claimed, CLAIM_WRONG);
        // A verified address, unless email is off or the claim, which only the owner has, says enough.
        const now = await owner.state(null);
        if (mode && (byEmail || !now.claimNeeded)) {
          if (!byEmail || typeof sent.ticket !== 'string') return now.setUp ? problem({ ok: false, reason: 'exists' }, '') : refuse(400, 'Confirm your email address first.');
          wrong = 'That took too long. Ask for a new code.';
          outcome = await owner.createByTicket(email!, await sha256(sent.ticket), key, id, claim);
        } else {
          if (!USERNAME.test(username)) return refuse(400, 'Use 3 to 32 letters, numbers, dots, dashes or underscores.');
          wrong = CLAIM_WRONG;
          outcome = await owner.create(username, key, id, claim);
        }
      } else if (byEmail) {
        if (!mode) return noEmail();
        if (!matches(sent.code, CODE)) return unread();
        wrong = WRONG_CODE;
        outcome = await owner.recoverByCode(email!, sent.code, key, id, address);
      } else {
        wrong = 'That recovery code is not right.';
        outcome = await owner.recover(await sha256(plainCode(String(sent.code ?? ''))), key, id, address);
      }
    }
    if (!outcome.ok) {
      // Asked whoever's address was tried: only the owner's can have used up the day. Not waited for.
      if (byEmail) {
        ctx.waitUntil((async () => {
          const to = await owner.codesOff();
          if (to && mode === 'live') await sendMail(env, to, codesOffMail());
        })().catch(() => undefined));
      }
      return problem(outcome, wrong);
    }
    await owner.describe(id, readKind(sent.device) ?? 'pc', deviceName(sent.device));
    // Never for the device that makes the account. Not waited for, and nothing is said when it fails.
    if (path !== '/api/account') {
      const kind = readKind(sent.device);
      ctx.waitUntil((async () => {
        const to = await owner.newDevice();
        if (to && mode === 'live') await sendMail(env, to, deviceMail(kind, new Date()));
      })().catch(() => undefined));
    }
    const answer = recovery ? { recovery } : {};
    if (desktop) return json({ ...answer, token });
    const response = json(answer);
    response.headers.append('Set-Cookie', setCookie(SESSION, token, SESSION_DAYS * DAY));
    response.headers.append('Set-Cookie', setCookie(KNOWN, '1', 400 * DAY));
    return response;
  }

  // Before the lock below, which only a session passes: the object decides what this token may sync, if anything.
  if ((route === 'POST /api/sync' || route === 'POST /api/cards' || route === 'GET /api/cards' || route === 'POST /api/map' || route === 'GET /api/map') && session) return owner.fetch(withSession(request, session));
  // The PC opens this one itself. Only a paired hub passes, and no browser can send what makes a request a hub's.
  if (route === 'GET /api/hub/live') {
    if (!hub || !session) return refuse(403, 'That request did not come from a hub.');
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return refuse(426, 'This address is for a live connection.');
    return owner.fetch(withSession(request, session));
  }

  if (!session || !(await owner.isSignedIn(session))) return refuse(401, 'Sign in first.');

  if (route === 'POST /api/reset') {
    const sent = await body(request);
    if (!sent || !matches(sent.key, KEY)) return unread();
    // The page brings the claim it has kept already, so that an answer lost on the way locks nobody out.
    const brought = typeof sent.claim === 'string' ? plainCode(sent.claim) : null;
    if (brought !== null && !CLAIM.test(brought)) return unread();
    const claim = brought ? brought.match(/.{4}/g)!.join('-') : newClaim();
    const done = await owner.reset(session, await sha256(sent.key), await sha256(plainCode(claim)), address);
    if (!done.ok) return done.reason === 'signed-out' ? refuse(401, 'Sign in first.') : problem(done, 'That passphrase is not right.');
    // What the PC reported is the owner's too. A failure here keeps nobody from starting over.
    await env.MEMORIA_R2?.delete(['desktop-state/pc-status.json', 'desktop-state/telemetry.json', 'desktop-state/telemetry-incidents.json']).catch(() => undefined);
    // A warning where email is on, in case it was not the owner.
    if ('email' in done && done.email && mode === 'live') ctx.waitUntil(sendMail(env, done.email, erasedMail(new Date())).then(() => undefined, () => undefined));
    return json({ claim }, 200, { 'Set-Cookie': setCookie(SESSION, '', 0) });
  }
  if (route === 'POST /api/hubs/self') {
    // Only native code: a page must never be able to take a token away with it.
    if (!desktop) return refuse(403, 'That request did not come from the PC.');
    const sent = await body(request);
    const name = typeof sent?.name === 'string' ? sent.name.trim() : '';
    if (!HUB_NAME.test(name)) return unread();
    const token = base64url(random(32));
    const hash = await sha256(token);
    const added = await owner.addHub(session, hash, name);
    if (!added) return refuse(401, 'Sign in first.');
    return added.ok ? json({ token, id: hubIdOf(hash) }) : refuse(409, 'Five hubs are paired already. Remove one in Core first.');
  }
  if (route === 'POST /api/links') {
    const code = newPairingCode();
    const id = hubIdOf(base64url(random(16)));
    const until = await owner.makeLink(session, await sha256(plainCode(code)), id);
    return until ? json({ id, code, url: `${url.origin}/signin#link=${plainCode(code)}`, expiresAt: until }) : refuse(401, 'Sign in first.');
  }
  if (request.method === 'GET' && path.startsWith('/api/links/')) {
    const state = await owner.linkState(session, path.slice('/api/links/'.length));
    return state ? json(state) : refuse(401, 'Sign in first.');
  }
  if (route === 'GET /api/devices') {
    const devices = await owner.devices(session);
    return devices ? json({ devices }) : refuse(401, 'Sign in first.');
  }
  if (request.method === 'DELETE' && path.startsWith('/api/devices/')) {
    return (await owner.removeDevice(session, path.slice('/api/devices/'.length))) ? json({}) : refuse(401, 'Sign in first.');
  }
  if (route === 'POST /api/hubs') {
    const code = newPairingCode();
    if (!(await owner.pairCode(session, await sha256(plainCode(code))))) return refuse(401, 'Sign in first.');
    return json({ code, expiresAt: Date.now() + PAIR_MINUTES * 60_000 });
  }
  if (route === 'GET /api/hubs') {
    const hubs = await owner.hubs(session);
    return hubs ? json({ hubs }) : refuse(401, 'Sign in first.');
  }
  if (request.method === 'DELETE' && path.startsWith('/api/hubs/')) {
    return (await owner.removeHub(session, path.slice('/api/hubs/'.length))) ? json({}) : refuse(401, 'Sign in first.');
  }

  // The app asks with HEAD whether its sign-in still holds.
  if (route === 'HEAD /api/session' || route === 'GET /api/session') return json({});
  // Passed on unread: reading it is the work the Durable Object has the time for.
  if (route === 'PUT /api/email') {
    const sent = await body(request);
    const email = readEmail(sent?.email);
    if (!sent || !email || !matches(sent.code, CODE) || !matches(sent.key, KEY)) return unread();
    if (!mode) return noEmail();
    const outcome = await owner.setEmail(session, email, sent.code, await sha256(sent.key), address);
    if (!outcome.ok) return outcome.reason === 'signed-out' ? refuse(401, 'Sign in first.') : problem(outcome, 'That code or passphrase is not right.');
    // Waited for, so that the app does not say the old address was told when it was not.
    const told = 'old' in outcome && (mode === 'mock' || (await sendMail(env, outcome.old, changedMail(new Date()))));
    return json({ told });
  }
  if (route === 'PUT /api/recovery') {
    const sent = await body(request);
    if (!sent || !matches(sent.key, KEY)) return unread();
    const recovery = newRecoveryCode();
    const outcome = await owner.setRecovery(session, await sha256(sent.key), await sha256(plainCode(recovery)), address);
    if (!outcome.ok) return outcome.reason === 'signed-out' ? refuse(401, 'Sign in first.') : problem(outcome, 'That passphrase is not right.');
    return json({ recovery });
  }
  // A question is a POST, so that the Origin rule above holds for it and no address holds what was asked.
  if (route === 'GET /api/pc' || route === 'POST /api/pc') return owner.fetch(withSession(request, session));
  if (route === 'POST /api/transcribe') return owner.fetch(request);
  if (route === 'GET /api/sync/live') {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return refuse(426, 'This address is for a live connection.');
    // A WebSocket opens with a GET, so the Origin rule for writes above does not reach it.
    if (!trusted) return refuse(403, 'That request did not come from Memoria.');
    return owner.fetch(withSession(request, session));
  }
  if (route === 'DELETE /api/session') {
    await owner.signOut(session);
    return json({}, 200, { 'Set-Cookie': setCookie(SESSION, '', 0) });
  }
  if (route === 'GET /api/profile') {
    const saved = await owner.getProfile();
    const draft = env.PROFILE_DRAFT && (await owner.isPrepared()) ? parseProfileFile(env.PROFILE_DRAFT) : null;
    return json({ ...saved, profile: saved.profile ?? draft });
  }
  if (route === 'PUT /api/profile') {
    const sent = await body(request);
    const profile = sent && readProfile(sent.profile);
    if (!profile || typeof sent.confirmed !== 'boolean') return refuse(400, 'That profile could not be read.');
    return (await owner.setProfile(session, { profile, confirmed: sent.confirmed })) ? json({}) : refuse(401, 'Sign in first.');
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
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    const owner = env.OWNER.get(env.OWNER.idFromName('owner'));
    const token = cookie(request, SESSION);
    const session = token && (await sha256(token));
    if (path === '/api' || path.startsWith('/api/')) {
      const origin = request.headers.get('Origin');
      const bearer = request.headers.get('Authorization')?.match(/^Bearer(?:\s+(.*))?$/i);
      const app = origin === null || origin === DESKTOP_ORIGIN;
      // A browser sends its Origin with every request of this kind, so a website cannot bring a token along.
      if (bearer && !app) return refuse(403, 'That request did not come from Memoria.');
      // Desktop updater, CI publish and telemetry routes run before the general Origin rule: no browser sends one there.
      if (path.startsWith('/api/desktop/')) return handleDesktopRequest(request, env, owner);
      const plain = app && !request.headers.has('Cookie');
      const desktop = plain && request.headers.get('X-Memoria-Client') === 'desktop';
      // A hub sends no Origin at all. A browser cannot send this header to another site without asking first.
      const hub = origin === null && !request.headers.has('Cookie') && request.headers.get('X-Memoria-Client') === 'hub';
      const answer = api(request, env, ctx, path, owner, {
        session: bearer ? (matches(bearer[1], KEY) ? await sha256(bearer[1]) : null) : session,
        trusted: origin === url.origin || desktop || hub || (plain && !!bearer),
        desktop,
        hub,
      });
      // A write is kept running to its end though the client has gone, so that the notice it owes still goes out.
      if (request.method !== 'GET' && request.method !== 'HEAD') ctx.waitUntil(answer.catch(() => undefined));
      return answer;
    }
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

  /** Every 5 minutes (wrangler.jsonc): is the PC still there? */
  async scheduled(_event, env) {
    try {
      const owner = env.OWNER.get(env.OWNER.idFromName('owner'));
      await watch(env, async (allClear) => owner.spendAlertEmail(allClear));
    } catch {
      // The next run tries again. Nothing is logged.
    }
  },
} satisfies ExportedHandler<Env>;
