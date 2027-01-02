import { describe, expect, it } from 'vitest';
import { REGIONS, screenAt } from '../../src/core/regions.manifest';
import { href, parseHash } from '../../src/core/router';
import { SIGN_IN_PATH, sessionState } from '../../src/core/session';
import { isLiveOnly, staleCaches, strategyFor } from '../../src/core/sw-routes';

describe('hash routes', () => {
  it('parses home, regions, sub-screens and the Core sheet', () => {
    expect(parseHash('')).toEqual({ region: null, path: [], core: false, notFound: false, me: false });
    expect(parseHash('#/body/3d')).toMatchObject({ region: 'body', path: ['3d'] });
    expect(parseHash('#/network/person/ana?core')).toMatchObject({ region: 'network', path: ['person', 'ana'], core: true });
    expect(parseHash('#/?core')).toMatchObject({ region: null, core: true, notFound: false });
    expect(parseHash('#/me')).toMatchObject({ me: true, region: null, path: [], notFound: false });
    expect(parseHash('#/me?core')).toMatchObject({ me: true, path: [], core: true });
    // The profile has no screens under it; an old address still opens it.
    expect(parseHash('#/me/look')).toMatchObject({ me: true, path: [], notFound: false });
    expect(parseHash('#/nowhere')).toMatchObject({ region: null, notFound: true });
    expect(parseHash('#/setup')).toMatchObject({ setup: 'all', region: null, notFound: false });
    expect(parseHash('#/setup/profile')).toMatchObject({ setup: 'profile' });
    expect(parseHash('#/focus')).not.toHaveProperty('setup');
    expect(parseHash('#/focus/%E0%A4%A')).toMatchObject({ path: ['%E0%A4%A'] });
  });

  it('builds links it can parse back', () => {
    expect(href()).toBe('#/');
    expect(parseHash(href('network', 'person', 'a b/c?')).path).toEqual(['person', 'a b/c?']);
  });
});

describe("an app's own screens", () => {
  const on = (hash: string) => { const { region, path } = parseHash(hash); return screenAt(REGIONS.find((r) => r.id === region)!.screens!, path).name; };
  it('a page opened from a screen belongs to it, and an address no screen names belongs to the first', () => {
    expect(['#/body', '#/body/train/upper-a', '#/body/session/x', '#/body/workout/new', '#/body/cook/x', '#/body/3d'].map(on)).toEqual(['Today', 'Train', 'Train', 'Train', 'Eat', 'Progress']);
    expect(['#/notes/topic/x', '#/notes/some-note', '#/notes/card/x', '#/focus/task/x', '#/rhythm/statistics/read'].map(on)).toEqual(['Topics', 'Diary', 'All', 'Today', 'Statistics']);
  });
});

describe('the service worker', () => {
  const origin = 'https://memoria.example';
  const get = (path: string, mode = 'no-cors', method = 'GET') => strategyFor({ url: `${origin}${path}`, mode, method }, origin);

  it('never answers for the API, MCP or a sign-in, navigations included', () => {
    for (const path of ['/api', '/api/notes', '/mcp', '/mcp/sse', '/signin', '/cdn-cgi/access/login']) {
      expect(isLiveOnly(path)).toBe(true);
      expect(get(path)).toBe('network');
      expect(get(path, 'navigate')).toBe('network');
    }
    expect(isLiveOnly('/apiary')).toBe(false);
  });

  it('lets a sign-in reach the server', () => {
    for (const path of [SIGN_IN_PATH, '/cdn-cgi', '/cdn-cgi/access/authorized', '/cdn-cgi/access/logout']) expect(get(path, 'navigate')).toBe('network');
    for (const path of ['/signing', '/signin/x', '/cdn-cgi-x']) expect(get(path, 'navigate')).toBe('shell');
  });

  it('reads the sign-in from an answer, and only from a clear one', () => {
    expect(sessionState({ type: 'opaqueredirect', status: 0, ok: false })).toBe('out');
    expect(sessionState({ type: 'basic', status: 401, ok: false })).toBe('out');
    expect(sessionState({ type: 'basic', status: 403, ok: false })).toBe('out');
    expect(sessionState({ type: 'basic', status: 200, ok: true })).toBe('in');
    // A server in trouble, or an address it does not know, is no sign-out.
    expect(sessionState({ type: 'basic', status: 503, ok: false })).toBe('unknown');
    expect(sessionState({ type: 'basic', status: 404, ok: false })).toBe('unknown');
  });

  it('keeps the cache of the last release that was active, and no other', () => {
    // v2 installed and waited but never ran, so tabs are still on v1.
    expect(staleCaches(['v0', 'v1', 'v2'], ['v0', 'v1'])).toEqual(['v0', 'v2']);
    expect(staleCaches(['v1'], ['v1'])).toEqual([]);
    expect(staleCaches(['v1'], [])).toEqual(['v1']);
  });

  it('serves screens from the shell and hashed files from the cache', () => {
    expect(get('/anything', 'navigate')).toBe('shell');
    expect(get('/assets/index-abc.js')).toBe('cache-first');
    expect(get('/manifest.webmanifest')).toBe('cache-first');
    expect(get('/sw.js')).toBe('network');
    expect(get('/assets/a.js', 'cors', 'POST')).toBe('network');
    expect(strategyFor({ url: 'https://other.example/assets/a.js', mode: 'cors', method: 'GET' }, origin)).toBe('network');
  });
});
