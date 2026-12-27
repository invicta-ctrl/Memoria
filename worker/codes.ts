// The rules for emailed codes, their tickets and how many emails may go out. Kept like owner.ts: no network, the
// clock handed in, and nothing asynchronous among the rules, so a check and the write after it never come apart.
import { LIMITS, type CodeUse } from '../src/core/account-api';
import type { Store } from './owner';

interface Held { salt: string; hash: string; until: number; tries: number }
interface Ticket { email: string; until: number }
/** How many in one UTC day or month. */
interface Count { period: string; count: number }

const MINUTE = 60_000;
export const NOTICES_A_DAY = 3;

/** Six digits, each number as likely as any other. */
export function newCode(): string {
  const [n] = crypto.getRandomValues(new Uint32Array(1));
  return n! < 4_294_000_000 ? String(n! % 1_000_000).padStart(6, '0') : newCode();
}

/** What is kept of a code: bound to the address, the use and a salt, so it is no good anywhere else. */
export async function codeHash(salt: string, use: CodeUse, email: string, code: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([salt, use, email, code])));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Looks at every character, so that the time does not say how many were right. */
function equal(a: string, b: string): boolean {
  let different = a.length ^ b.length;
  for (let i = 0; i < a.length; i += 1) different |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return different === 0;
}

export class Codes {
  constructor(private readonly store: Store, private readonly now: () => number = Date.now) {}

  /**
   * Counts one request for a code, or says how many seconds until it may be made. Counted whether or not anything is
   * sent, so that the answers do not say whose address it was.
   */
  ask(): number {
    const last = this.store.get<number>('codes:last') ?? -Infinity;
    const early = last + LIMITS.codeAgain * 1000 - this.now();
    if (early > 0) return Math.ceil(early / 1000);
    if (this.counted('codes:day', this.day()) >= LIMITS.codesADay) return this.untilTomorrow();
    const full = this.emailWait();
    if (full) return full;
    this.store.put('codes:last', this.now());
    this.count('codes:day', this.day());
    return 0;
  }

  /** Counts one email before it is sent, and never gives it back. False: the day or the month is full. */
  spendEmail(): boolean {
    if (this.emailWait()) return false;
    this.count('mail:day', this.day());
    this.count('mail:month', this.month());
    return true;
  }

  /** Counts a new-device email, of which there are only a few a day. */
  spendNotice(): boolean {
    if (this.counted('notice:day', this.day()) >= NOTICES_A_DAY || !this.spendEmail()) return false;
    this.count('notice:day', this.day());
    return true;
  }

  /** A new code takes the place of an older one for the same address and use. */
  keep(use: CodeUse, email: string, salt: string, hash: string): void {
    this.purge();
    this.store.put<Held>(`code:${use}:${email}`, { salt, hash, until: this.now() + LIMITS.codeMinutes * MINUTE, tries: 0 });
  }

  salt(use: CodeUse, email: string): string | null {
    return this.live(use, email)?.salt ?? null;
  }

  /** True once for the right code. Too many wrong tries end it. */
  check(use: CodeUse, email: string, hash: string): boolean {
    const held = this.live(use, email);
    if (!held) return false;
    const key = `code:${use}:${email}`;
    if (equal(held.hash, hash)) {
      this.store.delete(key);
      return true;
    }
    if (held.tries + 1 >= LIMITS.codeTries) this.store.delete(key);
    else this.store.put<Held>(key, { ...held, tries: held.tries + 1 });
    return false;
  }

  /** `id` is the hash of the ticket, not the ticket. */
  ticket(id: string, email: string): void {
    this.store.put<Ticket>(`ticket:${id}`, { email, until: this.now() + LIMITS.ticketMinutes * MINUTE });
  }

  /** True once, for the address it was made for. */
  useTicket(id: string, email: string): boolean {
    const held = this.store.get<Ticket>(`ticket:${id}`);
    if (!held || held.email !== email || held.until <= this.now()) return false;
    this.store.delete(`ticket:${id}`);
    return true;
  }

  private live(use: CodeUse, email: string): Held | null {
    const held = this.store.get<Held>(`code:${use}:${email}`);
    return held && held.until > this.now() ? held : null;
  }

  private purge(): void {
    for (const prefix of ['code:', 'ticket:']) {
      for (const [key, { until }] of [...this.store.list<{ until: number }>({ prefix })]) if (until <= this.now()) this.store.delete(key);
    }
  }

  private emailWait(): number {
    if (this.counted('mail:month', this.month()) >= LIMITS.emailsAMonth) {
      const now = new Date(this.now());
      return Math.ceil((Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1) - this.now()) / 1000);
    }
    return this.counted('mail:day', this.day()) >= LIMITS.emailsADay ? this.untilTomorrow() : 0;
  }

  private untilTomorrow(): number {
    return Math.ceil((86_400_000 - (this.now() % 86_400_000)) / 1000);
  }

  private day(): string {
    return new Date(this.now()).toISOString().slice(0, 10);
  }

  private month(): string {
    return this.day().slice(0, 7);
  }

  private counted(key: string, period: string): number {
    const held = this.store.get<Count>(key);
    return held?.period === period ? held.count : 0;
  }

  private count(key: string, period: string): void {
    this.store.put<Count>(key, { period, count: this.counted(key, period) + 1 });
  }
}
