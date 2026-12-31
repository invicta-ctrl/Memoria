// The rules for the one account, its sessions, its wrong tries and its profile. Kept apart from the Durable Object
// that stores it all, so it can be tested without one. Nothing here is asynchronous: hashes are made by the caller,
// so two requests can never interleave between a check and the write that depends on it.
import type { HubInfo } from '../src/core/account-api';
import { hubIdOf } from './hub-id';
import type { Profile } from '../src/core/profile';
import type { Scope } from '../src/core/shared';

export interface Store {
  get<T>(key: string): T | undefined;
  put<T>(key: string, value: T): void;
  delete(key: string): unknown;
  list<T>(options: { prefix: string }): Iterable<[string, T]>;
}

interface Account {
  /** The older way to sign in by name; empty for an account made with an email address. */
  username: string;
  /** Verified by a code. */
  email?: string;
  /** For the browser's slow hash of the password. Not a secret. */
  salt: string;
  /** SHA-256 of what the browser made from the password. Neither can be sent back in its place. */
  keyHash: string;
  recoveryHash: string;
}

export interface SavedProfile {
  profile: Profile | null;
  /** The owner has finished or skipped the setup. */
  confirmed: boolean;
}

/** A program on the PC that exchanges knowledge. Kept under the hash of its token, which the server never has. */
interface Hub {
  name: string;
  createdAt: number;
  /** When it last synced or said it is on. */
  lastSeenAt: number | null;
  /** When it last said Cortex is ready, or null where the last it said is that it is not. */
  readyAt: number | null;
}
/** A hub not seen for this long ends, so that a token taken and left unused does not stay good for ever. */
export const HUB_IDLE_DAYS = 30;
/** A heartbeat readies the PC for this long. A hub sends one every two minutes. */
export const HUB_READY_MINUTES = 10;
export const PAIR_MINUTES = 10;
export const MAX_HUBS = 5;
/** A hub is named in Core, and removed, by the start of its token's hash: enough to tell five apart, useless alone. */

/** A link code for a phone lasts this long. */
export const LINK_MINUTES = 5;
/** What a session said it is when it was opened. */
export interface Device { kind: string; name: string; at: number }

/** Hashes: the claim that was sent, and one the owner set on the Worker for a claim that was lost. */
export interface Claims { given: string; secret: string | null }
export interface NewKey { salt: string; keyHash: string; recoveryHash: string }
export type Outcome = { ok: true } | { ok: false; reason: 'exists' | 'none' | 'wrong' } | { ok: false; reason: 'wait'; seconds: number };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
export const SESSION_DAYS = 30;
const SESSION_MS = SESSION_DAYS * 24 * 60 * MINUTE;
/** Wrong tries from one address, and from everywhere, before the next one has to wait. */
export const LIMITS = { address: { tries: 5, window: 15 * MINUTE }, all: { tries: 60, window: 60 * MINUTE } };

export class Owner {
  constructor(private readonly store: Store, private readonly now: () => number = Date.now) {}

  get account(): { username: string; email: string | null; salt: string } | null {
    const account = this.store.get<Account>('account');
    return account ? { username: account.username, email: account.email ?? null, salt: account.salt } : null;
  }

  /**
   * Works once. After that there is an account, and only its owner gets in. `claims`: the claims that came with the
   * request, looked at here again, because an erase may have come between the first look and this.
   */
  create(username: string, key: NewKey, session: string, email?: string, claims: Claims = { given: '', secret: null }): Outcome {
    if (this.store.get('account')) return { ok: false, reason: 'exists' };
    if (!this.claimIs(claims)) return { ok: false, reason: 'wrong' };
    this.store.put<Account>('account', { username, ...(email ? { email } : {}), ...key });
    this.store.delete('claim');
    this.open(session);
    return { ok: true };
  }

  /** `name` is the verified address or the older username. */
  signIn(name: string, keyHash: string, session: string, address: string): Outcome {
    const account = this.store.get<Account>('account');
    if (!account) return { ok: false, reason: 'none' };
    const right = () => name !== '' && (account.username === name || account.email === name) && account.keyHash === keyHash;
    return this.attempt(right, address, () => this.open(session));
  }

  /** With an emailed code in place of the password. `proof` uses the code up, and runs only if no wait is due. */
  signInByCode(email: string, proof: () => boolean, session: string, address: string): Outcome {
    const account = this.store.get<Account>('account');
    if (!account) return { ok: false, reason: 'none' };
    return this.attempt(() => proof() && account.email === email, address, () => this.open(session));
  }

  /** A new password with the recovery code. Every device has to sign in again, and the code is replaced. */
  recover(recoveryHash: string, key: NewKey, session: string, address: string): Outcome {
    const account = this.store.get<Account>('account');
    if (!account) return { ok: false, reason: 'none' };
    return this.attempt(() => account.recoveryHash === recoveryHash, address, () => this.replaceKey(account, key, session));
  }

  /** The same with an emailed code. */
  recoverByCode(email: string, proof: () => boolean, key: NewKey, session: string, address: string): Outcome {
    const account = this.store.get<Account>('account');
    if (!account) return { ok: false, reason: 'none' };
    return this.attempt(() => proof() && account.email === email, address, () => this.replaceKey(account, key, session));
  }

  /** A signed-in owner's new address: proved by a code sent to it, and by the passphrase asked for again. */
  setEmail(email: string, keyHash: string, proof: () => boolean, address: string): Outcome {
    const account = this.store.get<Account>('account');
    if (!account) return { ok: false, reason: 'none' };
    return this.attempt(() => account.keyHash === keyHash && proof(), address, () => this.store.put<Account>('account', { ...account, email }));
  }

  /** A new recovery code for a signed-in owner, in place of the old one: the passphrase is asked for again. */
  setRecovery(keyHash: string, recoveryHash: string, address: string): Outcome {
    const account = this.store.get<Account>('account');
    if (!account) return { ok: false, reason: 'none' };
    return this.attempt(() => account.keyHash === keyHash, address, () => this.store.put<Account>('account', { ...account, recoveryHash }));
  }

  /** Any other code. A wrong one counts with the sign-in's wrong tries. */
  tried(proof: () => boolean, address: string, enter: () => void): Outcome {
    return this.attempt(proof, address, enter);
  }

  isSignedIn(session: string): boolean {
    return (this.store.get<number>(`session:${session}`) ?? 0) > this.now();
  }

  /**
   * What a token may sync: everything for a session of the owner's devices, knowledge for a paired hub. It is decided
   * by where the token's hash is kept, never by anything a request says.
   */
  scopeOf(session: string): Scope | null {
    if (this.isSignedIn(session)) return 'pocket';
    const hub = this.hub(session);
    if (!hub) return null;
    // Written once an hour at most: it syncs twice a minute, and only the days count.
    if (this.now() - (hub.lastSeenAt ?? 0) >= HOUR) this.store.put<Hub>(`hub:${session}`, { ...hub, lastSeenAt: this.now() });
    return 'knowledge';
  }

  isHub(token: string): boolean {
    return this.hub(token) !== undefined;
  }

  private hub(token: string): Hub | undefined {
    const hub = this.store.get<Hub>(`hub:${token}`);
    if (!hub || !this.idle(hub)) return hub;
    this.store.delete(`hub:${token}`);
    return undefined;
  }

  private idle(hub: Hub): boolean {
    return this.now() - (hub.lastSeenAt ?? hub.createdAt) >= HUB_IDLE_DAYS * DAY;
  }

  /** The hubs still paired, by the key each is kept under. Those gone idle are dropped on the way. */
  private paired(): [string, Hub][] {
    return [...this.store.list<Hub>({ prefix: 'hub:' })].filter(([key, hub]) => !this.idle(hub) || (this.store.delete(key), false));
  }

  /* Starting over */

  /** After an erase, the next account is made only with the claim that was shown then. */
  get claimNeeded(): boolean {
    return !this.store.get('account') && this.store.get('claim') !== undefined;
  }

  /** The first look at a claim, where wrong ones are counted. */
  claim(claims: Claims, address: string): Outcome {
    if (!this.claimNeeded) return { ok: true };
    return this.attempt(() => this.claimIs(claims), address, () => undefined, 'claim');
  }

  private claimIs({ given, secret }: Claims): boolean {
    return !this.claimNeeded || given === this.store.get('claim') || given === secret;
  }

  keyIs(keyHash: string): boolean {
    return this.store.get<Account>('account')?.keyHash === keyHash;
  }

  /** Forgets everything kept here and leaves the claim. The caller makes it one transaction with the rest. */
  erase(claimHash: string): void {
    for (const [key] of [...this.store.list({ prefix: '' })]) this.store.delete(key);
    this.store.put('claim', claimHash);
  }

  /* Linking a phone, and the devices that are signed in */

  /** A new link code, which ends the one before. Only its hash is kept. `id` is what its maker asks after. */
  makeLink(codeHash: string, id: string): number {
    const until = this.now() + LINK_MINUTES * MINUTE;
    this.store.put('link', { id, hash: codeHash, until });
    this.store.delete('linked');
    return until;
  }

  /** Signs in with a link code, once. Wrong codes are counted apart from every other kind of try. */
  useLink(codeHash: string, session: string, address: string): Outcome {
    if (!this.store.get('account')) return { ok: false, reason: 'none' };
    const link = this.store.get<{ id: string; hash: string; until: number }>('link');
    const right = () => !!link && link.until > this.now() && link.hash === codeHash;
    return this.attempt(right, address, () => {
      this.open(session);
      this.store.delete('link');
      this.store.put('linked', { id: link!.id, session });
    }, 'linkwrong');
  }

  linkState(id: string): { state: 'waiting' | 'gone' } | { state: 'linked'; device: { id: string; name: string; kind: string } } {
    const link = this.store.get<{ id: string; until: number }>('link');
    if (link?.id === id && link.until > this.now()) return { state: 'waiting' };
    const linked = this.store.get<{ id: string; session: string }>('linked');
    const device = linked?.id === id ? this.devices('').find((d) => d.id === hubIdOf(linked.session)) : undefined;
    return device ? { state: 'linked', device: { id: device.id, name: device.name, kind: device.kind } } : { state: 'gone' };
  }

  /** Keeps what a new session says it is, for the list in Core. */
  describe(session: string, kind: string, name: string): void {
    if (this.isSignedIn(session)) this.store.put<Device>(`device:${session}`, { kind, name, at: this.now() });
  }

  /** The signed-in devices, newest first. `session` is the one that asks. */
  devices(session: string): (Device & { id: string; current: boolean })[] {
    return [...this.store.list<number>({ prefix: 'session:' })]
      .filter(([, until]) => until > this.now())
      .map(([key]) => {
        const token = key.slice('session:'.length);
        const said = this.store.get<Device>(`device:${token}`) ?? { kind: 'pc', name: 'A device', at: 0 };
        return { id: hubIdOf(token), ...said, current: token === session };
      })
      .sort((a, b) => b.at - a.at);
  }

  removeDevice(id: string): void {
    // It may have made a code just before, for a phone or for a PC program.
    this.store.delete('link');
    this.store.delete('pair');
    for (const [key] of [...this.store.list({ prefix: 'session:' })]) if (hubIdOf(key.slice('session:'.length)) === id) this.signOut(key.slice('session:'.length));
  }

  /** A hub for a signed-in session, without a code. */
  addHub(token: string, name: string): { ok: boolean } {
    if (this.hubs.length >= MAX_HUBS) return { ok: false };
    this.store.put<Hub>(`hub:${token}`, { name, createdAt: this.now(), lastSeenAt: null, readyAt: null });
    return { ok: true };
  }

  /** A new pairing code, which ends the one before. Only its hash is kept. */
  pairCode(codeHash: string): void {
    this.store.put('pair', { hash: codeHash, until: this.now() + PAIR_MINUTES * MINUTE });
  }

  /** Trades a pairing code, once, for a hub's token. Wrong codes count with the sign-in's wrong tries. */
  pair(codeHash: string, token: string, name: string, address: string): Outcome | { ok: false; reason: 'full' } {
    if (!this.store.get('account')) return { ok: false, reason: 'none' };
    const right = () => {
      const code = this.store.get<{ hash: string; until: number }>('pair');
      return !!code && code.until > this.now() && code.hash === codeHash;
    };
    let full = false;
    const outcome = this.attempt(right, address, () => {
      // Kept for another try, once one of the others is removed.
      if ((full = this.hubs.length >= MAX_HUBS)) return;
      this.store.delete('pair');
      this.store.put<Hub>(`hub:${token}`, { name, createdAt: this.now(), lastSeenAt: null, readyAt: null });
    }, 'pairwrong');
    return full ? { ok: false, reason: 'full' } : outcome;
  }

  get hubs(): HubInfo[] {
    return this.paired().map(([key, { readyAt: _, ...hub }]) => ({ id: hubIdOf(key.slice(4)), ...hub })).sort((a, b) => a.createdAt - b.createdAt);
  }

  /** The hub's heartbeat. */
  hubSeen(token: string, ready: boolean): void {
    const hub = this.hub(token);
    if (hub) this.store.put<Hub>(`hub:${token}`, { ...hub, lastSeenAt: this.now(), readyAt: ready ? this.now() : null });
  }

  /** A paired hub has lately said that Cortex is ready. One that was removed no longer counts. */
  get hubOn(): boolean {
    return this.paired().some(([, hub]) => hub.readyAt !== null && this.now() - hub.readyAt < HUB_READY_MINUTES * MINUTE);
  }

  removeHub(id: string): void {
    for (const [key] of [...this.store.list({ prefix: 'hub:' })]) if (hubIdOf(key.slice(4)) === id) this.store.delete(key);
  }

  signOut(session: string): void {
    this.store.delete(`device:${session}`);
    this.store.delete(`session:${session}`);
  }

  get profile(): SavedProfile {
    return this.store.get<SavedProfile>('profile') ?? { profile: null, confirmed: false };
  }

  set profile(value: SavedProfile) {
    this.store.put('profile', value);
  }

  private open(session: string): void {
    for (const [id, until] of [...this.store.list<number>({ prefix: 'session:' })]) if (until <= this.now()) this.signOut(id.slice('session:'.length));
    this.store.put(`session:${session}`, this.now() + SESSION_MS);
  }

  private replaceKey(account: Account, key: NewKey, session: string): void {
    // Every device signs in again, and every hub pairs again.
    for (const prefix of ['session:', 'device:', 'hub:']) for (const [id] of [...this.store.list({ prefix })]) this.store.delete(id);
    for (const waiting of ['pair', 'link', 'linked']) this.store.delete(waiting);
    this.store.put<Account>('account', { ...account, ...key });
    this.open(session);
  }

  /** `count`: which tries these are counted with. Pairing's own, so that no one is locked out of signing in by it. */
  private attempt(right: () => boolean, address: string, enter: () => void, count: 'wrong' | 'pairwrong' | 'linkwrong' | 'claim' = 'wrong'): Outcome {
    const mine = this.recent(`${count}:${address}`, LIMITS.address.window);
    const all = this.recent(`${count}-all`, LIMITS.all.window);
    // A right password also waits, or the wait would tell a guesser which one was right. A claim and a link code are
    // random and far too long to guess, so a right one never waits: a stranger's tries cannot hold the owner out.
    const random = count === 'claim' || count === 'linkwrong';
    if (random && right()) {
      enter();
      return { ok: true };
    }
    const wait = Math.max(this.waitFor(mine, LIMITS.address), this.waitFor(all, LIMITS.all));
    if (wait > 0) return { ok: false, reason: 'wait', seconds: Math.ceil(wait / 1000) };
    if (right()) {
      this.store.delete(`${count}:${address}`);
      enter();
      return { ok: true };
    }
    // Old rows go with the first wrong try of a day, not with every one. The limit for all holds how many a day makes.
    if (dayOf(this.store.get<number[]>(`${count}-all`)?.at(-1)) !== dayOf(this.now())) {
      for (const [id, times] of [...this.store.list<number[]>({ prefix: `${count}:` })]) if ((times.at(-1) ?? 0) + LIMITS.address.window <= this.now()) this.store.delete(id);
    }
    this.store.put(`${count}:${address}`, [...mine, this.now()]);
    this.store.put(`${count}-all`, [...all, this.now()]);
    return { ok: false, reason: 'wrong' };
  }

  private recent(id: string, window: number): number[] {
    return (this.store.get<number[]>(id) ?? []).filter((at) => at + window > this.now());
  }

  private waitFor(times: number[], { tries, window }: { tries: number; window: number }): number {
    return times.length < tries ? 0 : (times.at(-tries) as number) + window - this.now();
  }
}

const dayOf = (at: number | undefined) => Math.floor((at ?? -1) / 86_400_000);

/** Where wrong tries are counted. A home or phone gets a whole /64 of IPv6 addresses, so they count as one. */
export function addressOf(ip: string | null): string {
  if (!ip) return 'unknown';
  if (!ip.includes(':')) return ip;
  const [head = '', tail] = ip.split('::');
  const start = head.split(':').filter(Boolean);
  const end = (tail ?? '').split(':').filter(Boolean);
  const full = tail === undefined ? start : [...start, ...Array<string>(Math.max(0, 8 - start.length - end.length)).fill('0'), ...end];
  return full.slice(0, 4).map((part) => part.replace(/^0+(?=.)/, '').toLowerCase()).join(':');
}
