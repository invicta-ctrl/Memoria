// What the sign-in, the first-time setup and the Worker say to each other. Types and limits only: it imports nothing
// that runs, so the app, the sign-in page and the Worker can all use it. Every error answer is { message } in words
// for the person. Nothing here says whether an address belongs to the owner.

export type DeviceKind = 'pc' | 'phone' | 'tablet';
/** What a device says of itself when it signs in, for the list of devices and the "new device" email. */
export interface DeviceInfo { kind: DeviceKind; name: string }

/** GET /api/account, open to anyone. */
export interface AccountState {
  /** Someone owns this Memoria already. */
  setUp: boolean;
  signedIn: boolean;
  /** For hashPassword. null until there is an account. */
  salt: string | null;
  /** Only told to someone signed in. */
  username: string | null;
  /** Only told to someone signed in: the verified address. */
  email: string | null;
  /** A PC has signed in and synced once. Nothing waits for it. */
  pcReady: boolean;
  /** Memoria was erased: only the claim shown then can make the next account. */
  claimNeeded?: boolean;
  /** Whether this server can send codes at all. Without it, a passphrase and a recovery code do. */
  emailOn: boolean;
}

/** create: before the account. signin and recover: for the owner. add: a signed-in owner's new address. */
export type CodeUse = 'create' | 'signin' | 'recover' | 'add';

/**
 * POST /api/email/code { email, use }: 200 CodeSent, the same whether or not the address is the owner's.
 * 429 too many (Retry-After), 501 email is off, 503 the email service did not take it. 'add' needs a session, else 401.
 */
export interface CodeSent { state: 'SENT'; /** Seconds until another may be asked for. */ again: number }

/** POST /api/email/verify { email, code, use: 'create' }: 200 { ticket }, one use, 15 minutes. 401 wrong, old or used. */
export interface Ticket { ticket: string }

/**
 * POST /api/account { email, ticket, key, salt, device } or, only while email is off or with the claim of an erased
 * Memoria, { username, key, salt, device }:
 * 200 { recovery }.
 * POST /api/session { username, key, device }, where username is the address or the older username; or { email, code, device }:
 * 200 {}. 401 wrong, 429 wait.
 * POST /api/recover { code, key, salt } with the recovery code, or { email, code, key, salt } with an emailed one: 200 { recovery }.
 * PUT /api/recovery { key }: a signed-in owner makes a new recovery code with the passphrase's key: 200 { recovery },
 * and the old code stops working. 401 wrong, 429 wait.
 * PUT /api/email { email, code, key }: a signed-in owner adds or changes the address. The key is the passphrase's, asked
 * for again, because this address can open the account. 200 { told }, 401 when either is wrong. told: there was an older
 * address and the notice to it was handed to the email service.
 * The three that sign in set the cookie. With the header X-Memoria-Client: desktop and no browser Origin they set none
 * and answer { token } as well, which the desktop app sends back as Authorization: Bearer.
 */
export const CODE = /^\d{6}$/;
export const EMAIL = /^[^\s@<>"(),;:\\[\]]{1,64}@[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?\.[a-z]{2,24}$/;
export const tidyEmail = (text: string): string => text.trim().toLowerCase();
export const LIMITS = {
  codeMinutes: 10,
  ticketMinutes: 15,
  /** Wrong tries of one code before it is dead. */
  codeTries: 5,
  /** Seconds between two codes, and codes in a UTC day for all uses together. */
  codeAgain: 60,
  codesADay: 20,
  /** Of those, what one network address may ask for, so that a stranger cannot use up the owner's. */
  codesADayEach: 6,
  /** Emails of every kind. Resend's free plan stops at 100 a day and 3,000 a month; these stay under it. */
  emailsADay: 90,
  emailsAMonth: 2_800,
} as const;
/** The only code of mock mode, which works on this machine alone and never where a Resend key is set. */
export const MOCK_CODE = '424242';

/** A signed-in device, as Core lists it. */
export interface DeviceHeld {
  id: string;
  name: string;
  kind: string;
  /** When it signed in, or 0 where that was not kept. */
  at: number;
  /** The one that asks. */
  current: boolean;
}

/** A paired hub, as Core lists it. */
export interface HubInfo {
  id: string;
  name: string;
  createdAt: number;
  /** When its last heartbeat came, or null before the first. */
  lastSeenAt: number | null;
}
