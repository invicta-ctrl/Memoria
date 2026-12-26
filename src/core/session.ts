// What the app knows of its sign-in. Kept apart from sw-routes.ts, because the service worker must stay one file.

/** Opening it always reaches the server, which asks for the sign-in when there is none. */
export const SIGN_IN_PATH = '/signin';

export type SessionState = 'in' | 'out' | 'unknown';

/** What an answer to an uncached request, sent without following redirects, says about the sign-in. */
export const sessionState = (response: { type: string; status: number; ok: boolean }): SessionState =>
  response.type === 'opaqueredirect' || response.status === 401 || response.status === 403 ? 'out' : response.ok ? 'in' : 'unknown';
