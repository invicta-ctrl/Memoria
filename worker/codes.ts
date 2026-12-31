// The rules for emailed codes, their tickets and how many emails may go out. Kept like owner.ts: no network, the
// clock handed in, and nothing asynchronous among the rules, so a check and the write after it never come apart.
import { LIMITS, type CodeUse } from '../src/core/account-api';
import type { Store } from './owner';

interface Held {
  salt: string;
  hash: string;
  until: number;
  tries: number;
  /** For 'add': the session that asked, which alone may use it. */
  session?: string;
}
interface Ticket { email: string; until: number }
/** How many in one UTC day or month. */
interface Count { period: string; count: number }
interface Asked extends Count { last: number }

const MINUTE = 60_000;
export const NOTICES_A_DAY = 3;
/** Wrong sign-in and recovery codes for one address in a UTC day, before no more are looked at or sent. */
export const WRONG_CODES_A_DAY = 10;
/** Of the day's codes, how many only a signed-in owner's new address can have. */
export const KEPT_FOR_ADD = 4;
/**
 * Network addresses counted in a day. Later ones are not counted by address and leave no row, so a flood cannot fill the
 * database and cannot make a new connection wait; the limits for all of them together still hold.
 */
export const NEW_ASKERS_A_DAY = 300;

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
   * Counts one request from a network address, or says how many seconds until it may make one. Counted whether or not
   * anything is sent, and before anyone looks whose address it names, so that the answers say nothing about that. A
   * request that is refused writes nothing.
   */
  ask(client: string, use: CodeUse): number {
    // For 'create' and 'add' the address is no secret, so a full day can be said.
    if ((use === 'create' || use === 'add') && !this.room(use)) return this.untilTomorrow();
    const day = this.day();
    const key = this.keyOf(client);
    const held = this.store.get<Asked>(key);
    // A signed-in owner always gets a row: a flood does not hold back a new address.
    const uncounted = !held && use !== 'add' && this.counted('asked-made', day) >= NEW_ASKERS_A_DAY;
    const early = (held?.last ?? -Infinity) + LIMITS.codeAgain * 1000 - this.now();
    if (early > 0) return Math.ceil(early / 1000);
    const count = held?.period === day ? held.count : 0;
    if (count >= LIMITS.codesADayEach) return this.untilTomorrow();
    const full = this.emailWait();
    if (full) return full;
    if (uncounted) return 0;
    this.clean(day);
    if (!held) this.count('asked-made', day);
    this.store.put<Asked>(key, { period: day, count: count + 1, last: this.now() });
    return 0;
  }

  /**
   * An email that was not taken uses up none of the codes: the next may be asked for at once. The email itself stays
   * counted, which is what ends a run of failures. Only for someone known to be the owner.
   */
  giveBack(client: string, use: CodeUse, email: string): void {
    this.store.delete(`code:${use}:${email}`);
    const day = this.day();
    for (const key of ['codes:day', this.keyOf(client)]) {
      const held = this.store.get<Count>(key);
      if (held?.period === day && held.count > 0) this.store.put<Asked>(key, { period: day, count: held.count - 1, last: 0 });
    }
  }

  /** One IPv6 connection can be given a whole /48 of networks, so it counts as one. */
  private keyOf(client: string): string {
    return `asked:${client.includes(':') ? client.split(':').slice(0, 3).join(':') : client}`;
  }

  /** Earlier days' rows go once a day, not on every request. */
  private clean(day: string): void {
    if (this.store.get<string>('asked-cleaned') === day) return;
    for (const [key, held] of [...this.store.list<Asked>({ prefix: 'asked:' })]) if (held.period !== day && held.last + LIMITS.codeAgain * 1000 <= this.now()) this.store.delete(key);
    this.store.put('asked-cleaned', day);
  }

  /** Whether the day still has a code for this use. Only codes that are sent count, so a stranger's guesses do not. */
  room(use: CodeUse): boolean {
    return this.counted('codes:day', this.day()) < LIMITS.codesADay - (use === 'add' ? 0 : KEPT_FOR_ADD);
  }

  /** A code made less than a minute ago is still on its way, and no second email follows it, whoever asks. */
  onItsWay(use: CodeUse, email: string, session: string): boolean {
    const held = this.live(use, email);
    return !!held && held.session === (use === 'add' ? session : undefined) && held.until - (LIMITS.codeMinutes * 60 - LIMITS.codeAgain) * 1000 > this.now();
  }

  /** Counts one email before it is sent, and never gives it back. False: the day or the month is full. */
  spendEmail(): boolean {
    if (this.emailWait()) return false;
    this.count('mail:day', this.day());
    this.count('mail:month', this.month());
    return true;
  }

  /**
   * Counts an alert email. Outage emails stop one short of half the day's cap, so codes keep their share. The all-clear
   * that one of them is owed may go as long as the day and the month have room at all.
   */
  spendAlert(allClear: boolean): boolean {
    return (allClear || this.counted('mail:day', this.day()) < LIMITS.emailsADay / 2 - 1) && this.spendEmail();
  }

  /** Counts a new-device email, of which there are only a few a day. */
  spendNotice(): boolean {
    if (this.counted('notice:day', this.day()) >= NOTICES_A_DAY || !this.spendEmail()) return false;
    this.count('notice:day', this.day());
    return true;
  }

  /** Counts a code that is to be sent. A new one takes the place of an older one for the same address and use. */
  keep(use: CodeUse, email: string, salt: string, hash: string, session: string): void {
    this.purge();
    this.count('codes:day', this.day());
    this.store.put<Held>(`code:${use}:${email}`, { salt, hash, until: this.now() + LIMITS.codeMinutes * MINUTE, tries: 0, ...(use === 'add' ? { session } : {}) });
  }

  /** After a recovery or a change of address, nothing that was waiting is good any more. */
  forget(): void {
    for (const prefix of ['code:', 'ticket:']) for (const [key] of [...this.store.list({ prefix })]) this.store.delete(key);
  }

  /** The codes a session asked for go with it. */
  forgetSession(session: string): void {
    for (const [key, held] of [...this.store.list<Held>({ prefix: 'code:add:' })]) if (held.session === session) this.store.delete(key);
  }

  salt(use: CodeUse, email: string): string | null {
    return this.live(use, email)?.salt ?? null;
  }

  /** True once for the right code. Too many wrong tries end it. */
  check(use: CodeUse, email: string, hash: string, session?: string): boolean {
    const held = this.live(use, email);
    if (!held || held.session !== session) return false;
    const key = `code:${use}:${email}`;
    if (equal(held.hash, hash)) {
      this.store.delete(key);
      return true;
    }
    if (held.tries + 1 >= LIMITS.codeTries) this.store.delete(key);
    else this.store.put<Held>(key, { ...held, tries: held.tries + 1 });
    return false;
  }

  /**
   * The day's limit on guessing, for signing in and recovering. `who` is the hash of the address typed, the owner's or
   * not, so that both are answered alike. A row is made only for a wrong try against a code that was waiting, so only
   * for the owner's address, and it goes the next day.
   */
  guess(who: string, use: CodeUse, email: string, right: () => boolean): boolean {
    // With no code waiting nothing is compared, so the try could never succeed and uses up nothing.
    if (this.blocked(who) || !this.live(use, email)) return false;
    if (right()) return true;
    const day = this.day();
    if (this.store.get<string>('bad-cleaned') !== day) {
      for (const [key, { period }] of [...this.store.list<Count>({ prefix: 'bad:' })]) if (period !== day) this.store.delete(key);
      this.store.put('bad-cleaned', day);
    }
    this.count(`bad:${who}`, day);
    return false;
  }

  blocked(who: string): boolean {
    return this.counted(`bad:${who}`, this.day()) >= WRONG_CODES_A_DAY;
  }

  /** Counts the one email a day that says codes are off. False: it has gone, or the emails are spent. */
  spendBlockedNotice(): boolean {
    if (this.counted('blocked-told', this.day()) || !this.spendEmail()) return false;
    this.count('blocked-told', this.day());
    return true;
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
