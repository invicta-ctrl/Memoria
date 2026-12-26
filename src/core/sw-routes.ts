// What the service worker may answer. Kept apart from sw.ts so it can be tested.

/**
 * The API and MCP are live and personal, and a sign-in has to reach the server: none of them is ever intercepted
 * or cached. Cloudflare keeps its own addresses, its sign-in included, under /cdn-cgi/.
 */
export const isLiveOnly = (pathname: string): boolean =>
  pathname === '/signin' || ['/api', '/mcp', '/cdn-cgi'].some((root) => pathname === root || pathname.startsWith(`${root}/`));

/**
 * Which old caches an activating worker drops. A tab that was not reloaded still runs the last release that was
 * active and may load one of its lazy files, so that cache stays. `old` is in the order the caches were made.
 */
export const staleCaches = (old: string[], activated: string[]): string[] => old.filter((key) => key !== activated.at(-1));

export type Strategy = 'network' | 'shell' | 'cache-first';

export function strategyFor(request: { method: string; mode: string; url: string }, origin: string): Strategy {
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== origin || isLiveOnly(url.pathname)) return 'network';
  if (request.mode === 'navigate') return 'shell';
  return /^\/(assets|icons|models)\//.test(url.pathname) || url.pathname === '/manifest.webmanifest' ? 'cache-first' : 'network';
}
