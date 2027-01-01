// What the Windows shell tells the page (src-tauri/src/shell.rs) and what the page does with it (src/desktop/shell.ts).
import { describe, expect, it, vi } from 'vitest';
import capabilities from '../../src-tauri/capabilities/default.json';
import build from '../../src-tauri/build.rs?raw';
import net from '../../src-tauri/src/net.rs?raw';
import rust from '../../src-tauri/src/shell.rs?raw';
import { leavesMonitor, listenToShell, SHELL } from '../../src/desktop/shell';

const said = (name: string, detail?: unknown) => Object.assign(new Event(name), { detail });

describe('the shell and the page', () => {
  it('passes on what the shell says, and stops when asked', () => {
    const target = new EventTarget();
    const page = { shown: vi.fn(), monitor: vi.fn(), capture: vi.fn() };
    const stop = listenToShell(target, page);
    target.dispatchEvent(said(SHELL.shown, false));
    target.dispatchEvent(said(SHELL.monitor, true));
    target.dispatchEvent(said(SHELL.capture));
    expect([page.shown.mock.calls, page.monitor.mock.calls, page.capture.mock.calls.length]).toEqual([[[false]], [[true]], 1]);
    stop();
    target.dispatchEvent(said(SHELL.shown, true));
    expect(page.shown).toHaveBeenCalledTimes(1);
  });

  it('uses the names the shell sends', () => {
    for (const name of Object.values(SHELL)) expect(rust).toContain(`"${name}"`);
  });

  it('leaves monitor mode on Escape, unless something else is using the key', () => {
    expect(leavesMonitor({ key: 'Escape', defaultPrevented: false }, false)).toBe(true);
    expect(leavesMonitor({ key: 'Escape', defaultPrevented: true }, false)).toBe(false);
    // An open sheet closes first.
    expect(leavesMonitor({ key: 'Escape', defaultPrevented: false }, true)).toBe(false);
    expect(leavesMonitor({ key: 'a', defaultPrevented: false }, false)).toBe(false);
  });

  it('gives the page one permission for each command, and no wildcard', () => {
    const commands = [...build.match(/let commands = &\[([^\]]*)\]/)![1]!.matchAll(/"([a-z_]+)"/g)].map((m) => `allow-${m[1]!.replaceAll('_', '-')}`);
    expect([...capabilities.permissions].sort()).toEqual(commands.sort());
    expect(capabilities.windows).toEqual(['main']);
    expect(JSON.stringify(capabilities)).not.toContain('*');
  });
});

describe('what the desktop app may ask of the server', () => {
  const pages = import.meta.glob<string>('../../src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });
  const code = (file: string) => pages[`../../src/${file}`]!;
  const listed = [...net.match(/const ROUTES[^=]*= \[([\s\S]*?)\n\];/)![1]!.matchAll(/\("([A-Z]+)", "([^"]+)"\)/g)].map((m) => `${m[1]} ${m[2]}`);

  it('is each method and path the pages use, and no other', () => {
    // Sign-in names both in one call. The rest are written out, each with the file that asks.
    const signIn = [...code('core/account.ts').matchAll(/>\('([A-Z]+)', '(\/api\/[a-z/]+)'/g)].map((m) => `${m[1]} ${m[2]}`);
    const others: [pair: string, file: string, method: string][] = [
      ['HEAD /api/session', 'session.ts', "method: 'HEAD'"],
      ['POST /api/sync', 'core/sync-client.ts', "method: 'POST'"],
      ['POST /api/transcribe', 'core/words.ts', "method: 'POST'"],
      ['GET /api/telemetry', 'regions/core-hub/use-telemetry.ts', "fetch('/api/telemetry', { cache"],
      ['GET /api/cards', 'core/card-store.ts', 'fetch(`/api/cards?'],
      ['GET /api/map', 'core/pc-store.ts', 'ask(`/api/map?'],
      ['GET /api/pc', 'core/pc-store.ts', "ask('/api/pc')"],
      ['POST /api/pc', 'core/pc-store.ts', "'/api/pc', { method: 'POST'"],
      ['POST /api/desktop/heartbeat', 'desktop/pc-heartbeat.ts', "method: 'POST'"],
      // An id follows.
      ['DELETE /api/hubs/', 'core/account.ts', "'DELETE'"],
      ['GET /api/links/', 'core/account.ts', "'GET'"],
      ['DELETE /api/devices/', 'core/account.ts', "'DELETE'"],
    ];
    for (const [pair, file, method] of others) {
      expect(code(file), pair).toContain(method);
      expect(code(file), pair).toContain(pair.split(' ')[1]);
    }
    expect(signIn.length).toBeGreaterThan(8);
    expect([...new Set([...signIn, ...others.map(([pair]) => pair)])].sort()).toEqual([...listed].sort());
  });

  it('has every address the pages name on its list', () => {
    const asked = new Set(Object.values(pages).flatMap((text) => [...text.matchAll(/['`](\/api\/[a-z][a-z/-]*)/g)].map((m) => m[1]!)));
    // The live connection is a WebSocket, which the app closes at once (bridge.js).
    asked.delete('/api/sync/live');
    expect(asked.size).toBeGreaterThan(8);
    for (const path of asked) expect(listed.map((pair) => pair.split(' ')[1])).toContain(path);
  });
});
