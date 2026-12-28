// The script the desktop app puts in front of the page (src-tauri/src/bridge.js), run over a made-up window.
import { describe, expect, it, vi } from 'vitest';
import script from '../../src-tauri/src/bridge.js?raw';

const location = new URL('http://tauri.localhost/index.html');

type Invoke = (command: string, body: Uint8Array, options: { headers: Record<string, string> }) => Promise<unknown>;

function page(invoke: Invoke = async () => ({ status: 200, headers: [['content-type', 'application/json']], body: '{"ok":true}' })) {
  const direct = vi.fn(async () => new Response('direct'));
  const called = vi.fn(invoke);
  const Socket = vi.fn();
  const Navigator = function () {};
  Navigator.prototype.serviceWorker = {};
  const window = { fetch: direct, WebSocket: Socket, Navigator, __TAURI_INTERNALS__: { invoke: called } } as Record<string, any>;
  window.top = window;
  new Function('window', 'location', script)(window, location);
  return { window, direct, called, Socket, Navigator };
}

describe('the desktop app\u2019s request path', () => {
  it('hands a request under /api to Rust with its body and only the two headers that may travel', async () => {
    const { window, called, direct } = page();
    const response = await window.fetch('/api/sync?a=1', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer from-the-page', Cookie: 'x=1' }, body: '{"n":1}' });
    expect(await response.json()).toEqual({ ok: true });
    expect(direct).not.toHaveBeenCalled();
    const [command, body, { headers }] = called.mock.calls[0]!;
    expect(command).toBe('api_request');
    expect(new TextDecoder().decode(body)).toBe('{"n":1}');
    expect(headers).toEqual({ 'x-method': 'POST', 'x-path': '/api/sync?a=1', 'content-type': 'application/json' });
  });

  it('leaves every other address alone', async () => {
    const { window, called, direct } = page();
    for (const address of ['/assets/a.js', '/apix', 'https://elsewhere.example/api/x', '/api/../signin']) await window.fetch(address);
    expect(direct).toHaveBeenCalledTimes(4);
    expect(called).not.toHaveBeenCalled();
  });

  it('keeps a status without a body, fails like a browser offline, and stops on abort', async () => {
    const head = page(async () => ({ status: 401, headers: [], body: '{}' }));
    const answer = await head.window.fetch('/api/session', { method: 'HEAD' });
    expect([answer.status, await answer.text()]).toEqual([401, '']);

    const offline = page(async () => Promise.reject('Memoria could not be reached.'));
    await expect(offline.window.fetch('/api/account')).rejects.toThrow(TypeError);

    const slow = page(() => new Promise(() => {}));
    const abort = new AbortController();
    const waiting = slow.window.fetch('/api/account', { signal: abort.signal });
    abort.abort();
    await expect(waiting).rejects.toThrow(/abort/i);
  });

  it('opens no live connection and no service worker', () => {
    const { window, Socket, Navigator } = page();
    const live = new window.WebSocket('ws://tauri.localhost/api/sync/live?device=abc');
    expect(live.readyState).toBe(3);
    expect(Socket).not.toHaveBeenCalled();
    expect('serviceWorker' in Navigator.prototype).toBe(false);
  });
});
