// The owner's sign-in. Like unsent words (drafts.ts) it is not app data, so it does not go through DataAdapter; screens
// call these functions and never the network. The password itself never leaves the device: only a slow hash of it does.
import type { Profile } from './profile';
import { mark } from './signed-out';

export interface AccountState {
  /** Someone owns this Memoria already. */
  setUp: boolean;
  signedIn: boolean;
  /** For hashPassword. null until there is an account. */
  salt: string | null;
  username: string | null;
}

/** `gate` means that a lock in front of Memoria, such as Cloudflare Access, wants a sign-in of its own first. */
export type Answer<T> = { ok: true; value: T } | { ok: false; reason: 'refused' | 'gate' | 'offline'; message: string };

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
    return response.status < 500 && value.message ? { ok: false, reason: 'refused', message: value.message } : offline;
  } catch {
    // No connection, or an answer that is not from Memoria's server.
    return offline;
  }
}

export const getAccount = () => call<AccountState>('GET', '/api/account');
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
  if (username && password.toLowerCase().includes(username.trim().toLowerCase())) return 'Leave your username out of your password.';
  if (new Set(password).size < 5) return 'That one is easy to guess. Mix in some other characters.';
  return null;
}

const newKey = async (password: string) => {
  const salt = encode(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, key: await hashPassword(password, salt) };
};

const entered = <T>(answer: Answer<T>): Answer<T> => {
  if (answer.ok) mark(false);
  return answer;
};

export const createAccount = async (username: string, password: string) =>
  entered(await call<{ recovery: string }>('POST', '/api/account', { username: username.trim(), ...(await newKey(password)) }));

export const signIn = async (username: string, password: string, salt: string) =>
  entered(await call<object>('POST', '/api/session', { username: username.trim(), key: await hashPassword(password, salt) }));

export const recoverAccount = async (code: string, password: string) =>
  entered(await call<{ recovery: string }>('POST', '/api/recover', { code, ...(await newKey(password)) }));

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
