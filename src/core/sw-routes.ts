// What the service worker may answer. Kept apart from sw.ts so it can be tested.

/** The API and MCP are live and personal: they are never intercepted or cached. */
export const isLiveOnly = (pathname: string): boolean => pathname === '/api' || pathname.startsWith('/api/') || pathname === '/mcp' || pathname.startsWith('/mcp/');

export type Strategy = 'network' | 'shell' | 'cache-first';

export function strategyFor(request: { method: string; mode: string; url: string }, origin: string): Strategy {
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== origin || isLiveOnly(url.pathname)) return 'network';
  if (request.mode === 'navigate') return 'shell';
  return /^\/(assets|icons|models)\//.test(url.pathname) || url.pathname === '/manifest.webmanifest' ? 'cache-first' : 'network';
}
