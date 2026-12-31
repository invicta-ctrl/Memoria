// The owner's sign-in. Like unsent words (drafts.ts) it is not app data, so it does not go through DataAdapter; screens
// call these functions and never the network. The password itself never leaves the device: only a slow hash of it does.
import type { AccountState, CodeSent, CodeUse, DeviceHeld, DeviceInfo, HubInfo, Ticket } from './account-api';
import type { Profile } from './profile';
import { mark } from './signed-out';

export type { AccountState };

/** `gate` means that a lock in front of Memoria, such as Cloudflare Access, wants a sign-in of its own first. */
export type Answer<T> = { ok: true; value: T } | { ok: false; reason: 'refused' | 'gate' | 'offline'; message: string; status?: number; wait?: number };

const offline = { ok: false, reason: 'offline', message: 'Memoria could not be reached. Check your connection and try again.' } as const;

async function call<T>(method: string, path: string, body?: unknown): Promise<Answer<T>> {
  // The browser logs every request that cannot leave, so none is made without a connection.
  if (!navigator.onLine) return offline;
  try {
    const response = await fetch(path, {
      method,
      cache: 'no-store',
      redirect: 'manual',
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    if (response.type === 'opaqueredirect') return { ok: false, reason: 'gate', message: 'Reload to sign in.' };
    const value = (await response.json()) as T & { message?: string };
    if (response.ok) return { ok: true, value };
    // 501 and 503 are the server's own words too: email is off, or a code could not be sent.
    if (!value.message || (response.status >= 500 && response.status !== 501 && response.status !== 503)) return offline;
    return { ok: false, reason: 'refused', message: value.message, status: response.status, wait: Number(response.headers.get('Retry-After')) || undefined };
  } catch {
    // No connection, or an answer that is not from Memoria's server.
    return offline;
  }
}

export const getAccount = () => call<AccountState>('GET', '/api/account');
export const getHubs = () => call<{ hubs: HubInfo[] }>('GET', '/api/hubs');
export const makePairCode = () => call<{ code: string; expiresAt: number }>('POST', '/api/hubs');
export const removeHub = (id: string) => call<object>('DELETE', `/api/hubs/${id}`);
export const getProfile = () => call<{ profile: Profile | null; confirmed: boolean }>('GET', '/api/profile');
export const saveProfile = (profile: Profile, confirmed: boolean) => call<object>('PUT', '/api/profile', { profile, confirmed });

const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const decode = (text: string) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

export const PASSWORD_MIN = 12;
/** OWASP's figure for PBKDF2 with SHA-256. Changing it changes every hash, so it needs a new password too. */
const ROUNDS = 600_000;

export async function hashPassword(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return encode(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: decode(salt), iterations: ROUNDS }, key, 256)));
}

export function usernameProblem(username: string): string | null {
  return /^[a-z0-9._-]{3,32}$/i.test(username.trim()) ? null : 'Use 3 to 32 letters, numbers, dots, dashes or underscores.';
}

export function passwordProblem(password: string, username = ''): string | null {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters. A few words together work well.`;
  if (username && password.toLowerCase().includes(username.trim().toLowerCase())) return 'Leave your username out of your passphrase.';
  if (new Set(password).size < 5) return 'That one is easy to guess. Mix in some other characters.';
  return null;
}

const newKey = async (password: string) => {
  const salt = encode(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, key: await hashPassword(password, salt) };
};

const entered = <T>(answer: Answer<T>): Answer<T> => {
  if (answer.ok) {
    mark(false);
    // There is an account, so a claim kept here from an earlier erase has had its use.
    localStorage.removeItem(CLAIM);
  }
  return answer;
};

/** `claim` goes with a new account where Memoria was erased. */
export const sendCode = (email: string, use: CodeUse, claim?: string) => call<CodeSent>('POST', '/api/email/code', { email, use, claim });
export const verifyCode = (email: string, code: string) => call<Ticket>('POST', '/api/email/verify', { email, code, use: 'create' });
/** Adds or changes the verified address of the owner who is signed in. The passphrase proves that it is the owner. */
export const setEmail = async (email: string, code: string, password: string, salt: string) =>
  call<{ told: boolean }>('PUT', '/api/email', { email, code, key: await hashPassword(password, salt) });

/** A new recovery code for the owner who is signed in, in place of the old one. */
export const makeRecoveryCode = async (password: string, salt: string) =>
  call<{ recovery: string }>('PUT', '/api/recovery', { key: await hashPassword(password, salt) });

/** With a verified address, or with a username while email is off or where there is a claim. */
export const createAccount = async (who: { email: string; ticket: string } | { username: string }, password: string, device: DeviceInfo, claim?: string) =>
  entered(await call<{ recovery: string }>('POST', '/api/account', { ...who, ...(await newKey(password)), device, claim }));

/** Signs a device in with the code the owner's PC shows: no passphrase, no second code. */
export const signInWithLink = async (link: string, device: DeviceInfo) => entered(await call<object>('POST', '/api/session', { link, device }));

/** Where the claim is kept, from before an erase until the next account is made. */
export const CLAIM = 'memoria:claim';
const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const newClaim = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b, i) => (i && i % 4 === 0 ? '-' : '') + LETTERS[b % 32]).join('');

/**
 * Erases the account and everything on the server. Only the claim can make the next account, so it is made and kept here
 * before anything goes: an answer that is lost on the way then locks nobody out. A second try sends the same one.
 */
export const resetAll = async (password: string, salt: string) => {
  const claim = localStorage.getItem(CLAIM) ?? newClaim();
  localStorage.setItem(CLAIM, claim);
  return call<{ claim: string }>('POST', '/api/reset', { key: await hashPassword(password, salt), claim });
};

export const makeLink = () => call<{ id: string; code: string; url: string; expiresAt: number }>('POST', '/api/links');
export const getLink = (id: string) => call<{ state: 'waiting' | 'linked' | 'gone'; device?: DeviceHeld }>('GET', `/api/links/${id}`);
export const getDevices = () => call<{ devices: DeviceHeld[] }>('GET', '/api/devices');
export const removeDevice = (id: string) => call<object>('DELETE', `/api/devices/${id}`);

/** `username` is the verified address or the older username. */
export const signIn = async (username: string, password: string, salt: string, device: DeviceInfo) =>
  entered(await call<object>('POST', '/api/session', { username: username.trim(), key: await hashPassword(password, salt), device }));

export const signInWithCode = async (email: string, code: string, device: DeviceInfo) =>
  entered(await call<object>('POST', '/api/session', { email, code, device }));

/** A new passphrase, proved by the recovery code, or by a code sent to the verified address. */
export const recoverAccount = async (proof: { code: string } | { email: string; code: string }, password: string) =>
  entered(await call<{ recovery: string }>('POST', '/api/recover', { ...proof, ...(await newKey(password)) }));

export async function signOut(): Promise<Answer<object>> {
  const answer = await call<object>('DELETE', '/api/session');
  // "Refused" means that the server had ended this session already.
  if (!answer.ok && answer.reason === 'offline') return answer;
  mark(true);
  return { ok: true, value: {} };
}

/** Leaves the sign-in page for the app. */
export function enterApp(hash = window.location.hash): void {
  mark(false);
  window.location.replace(`/${hash}`);
}
