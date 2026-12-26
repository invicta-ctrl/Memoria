// The rules for the one account, its sessions, its wrong tries and its profile. Kept apart from the Durable Object
// that stores it all, so it can be tested without one. Nothing here is asynchronous: hashes are made by the caller,
// so two requests can never interleave between a check and the write that depends on it.
import type { Profile } from '../src/core/profile';

export interface Store {
  get<T>(key: string): T | undefined;
  put<T>(key: string, value: T): void;
  delete(key: string): unknown;
  list<T>(options: { prefix: string }): Iterable<[string, T]>;
}

interface Account {
  username: string;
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

export interface NewKey { salt: string; keyHash: string; recoveryHash: string }
export type Outcome = { ok: true } | { ok: false; reason: 'exists' | 'none' | 'wrong' } | { ok: false; reason: 'wait'; seconds: number };

const MINUTE = 60_000;
export const SESSION_DAYS = 30;
const SESSION_MS = SESSION_DAYS * 24 * 60 * MINUTE;
/** Wrong tries from one address, and from everywhere, before the next one has to wait. */
export const LIMITS = { address: { tries: 5, window: 15 * MINUTE }, all: { tries: 60, window: 60 * MINUTE } };

export class Owner {
  constructor(private readonly store: Store, private readonly now: () => number = Date.now) {}

  get account(): { username: string; salt: string } | null {
    const account = this.store.get<Account>('account');
    return account ? { username: account.username, salt: account.salt } : null;
  }

  /** Works once. After that there is an account, and only its owner gets in. */
  create(username: string, key: NewKey, session: string): Outcome {
    if (this.store.get('account')) return { ok: false, reason: 'exists' };
    this.store.put<Account>('account', { username, ...key });
    this.open(session);
    return { ok: true };
  }

  signIn(username: string, keyHash: string, session: string, address: string): Outcome {
    const account = this.store.get<Account>('account');
    if (!account) return { ok: false, reason: 'none' };
    const right = account.username === username && account.keyHash === keyHash;
    return this.attempt(right, address, () => this.open(session));
  }

  /** A new password with the recovery code. Every device has to sign in again, and the code is replaced. */
  recover(recoveryHash: string, key: NewKey, session: string, address: string): Outcome {
    const account = this.store.get<Account>('account');
    if (!account) return { ok: false, reason: 'none' };
    return this.attempt(account.recoveryHash === recoveryHash, address, () => {
      for (const [id] of [...this.store.list({ prefix: 'session:' })]) this.store.delete(id);
      this.store.put<Account>('account', { username: account.username, ...key });
      this.open(session);
    });
  }

  isSignedIn(session: string): boolean {
    return (this.store.get<number>(`session:${session}`) ?? 0) > this.now();
  }

  signOut(session: string): void {
    this.store.delete(`session:${session}`);
  }

  get profile(): SavedProfile {
    return this.store.get<SavedProfile>('profile') ?? { profile: null, confirmed: false };
  }

  set profile(value: SavedProfile) {
    this.store.put('profile', value);
  }

  private open(session: string): void {
    for (const [id, until] of [...this.store.list<number>({ prefix: 'session:' })]) if (until <= this.now()) this.store.delete(id);
    this.store.put(`session:${session}`, this.now() + SESSION_MS);
  }

  private attempt(right: boolean, address: string, enter: () => void): Outcome {
    const mine = this.recent(`wrong:${address}`, LIMITS.address.window);
    const all = this.recent('wrong-all', LIMITS.all.window);
    // A right password also waits, or the wait would tell a guesser which one was right.
    const wait = Math.max(this.waitFor(mine, LIMITS.address), this.waitFor(all, LIMITS.all));
    if (wait > 0) return { ok: false, reason: 'wait', seconds: Math.ceil(wait / 1000) };
    if (right) {
      this.store.delete(`wrong:${address}`);
      enter();
      return { ok: true };
    }
    for (const [id, times] of [...this.store.list<number[]>({ prefix: 'wrong:' })]) if ((times.at(-1) ?? 0) + LIMITS.address.window <= this.now()) this.store.delete(id);
    this.store.put(`wrong:${address}`, [...mine, this.now()]);
    this.store.put('wrong-all', [...all, this.now()]);
    return { ok: false, reason: 'wrong' };
  }

  private recent(id: string, window: number): number[] {
    return (this.store.get<number[]>(id) ?? []).filter((at) => at + window > this.now());
  }

  private waitFor(times: number[], { tries, window }: { tries: number; window: number }): number {
    return times.length < tries ? 0 : (times.at(-tries) as number) + window - this.now();
  }
}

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
