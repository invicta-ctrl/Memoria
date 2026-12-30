// A hub (the brain app on the PC) signs in with a one-time code and gets a token of its own. The rules, without the
// Durable Object around them. Every name, code and hash here is made up.
import { describe, expect, it } from 'vitest';
import { handleDesktopRequest } from '../../worker/desktop';
import { HUB_IDLE_DAYS, HUB_READY_MINUTES, LIMITS, MAX_HUBS, Owner, PAIR_MINUTES } from '../../worker/owner';
import { memory } from './helpers';

const START = 1_800_000_000_000;
const MINUTE = 60_000;
const DAY = 86_400_000;
const KEY = { salt: 'salt', keyHash: 'key', recoveryHash: 'recover' };

function world() {
  let now = START;
  const owner = new Owner(memory(), () => now);
  owner.create('maker', KEY, 'phone-session');
  return { owner, wait: (ms: number) => (now += ms) };
}
/** Pairs one hub and gives its token's hash. */
const pair = (owner: Owner, n: number, address = 'home') => {
  owner.pairCode(`code-${n}`);
  expect(owner.pair(`code-${n}`, `token-hash-number-${n}`, `Brain ${n}`, address)).toEqual({ ok: true });
  return `token-hash-number-${n}`;
};

describe('a pairing code', () => {
  it('works once, and gives the hub knowledge and nothing of a session', () => {
    const { owner } = world();
    owner.pairCode('code-1');
    expect(owner.pair('code-1', 'token-hash-one', 'Astral Brain', 'home')).toEqual({ ok: true });
    expect(owner.pair('code-1', 'token-hash-two', 'Again', 'home')).toEqual({ ok: false, reason: 'wrong' });
    expect(owner.scopeOf('token-hash-one')).toBe('knowledge');
    expect(owner.isSignedIn('token-hash-one')).toBe(false);
    expect(owner.scopeOf('phone-session')).toBe('pocket');
    expect(owner.scopeOf('token-hash-two')).toBeNull();
  });

  it('runs out after ten minutes, and a new one ends the old one', () => {
    const { owner, wait } = world();
    owner.pairCode('old');
    owner.pairCode('new');
    expect(owner.pair('old', 'a', 'Brain', 'home')).toMatchObject({ reason: 'wrong' });
    expect(PAIR_MINUTES).toBe(10);
    wait(10 * 60_000);
    expect(owner.pair('new', 'a', 'Brain', 'home')).toMatchObject({ reason: 'wrong' });
  });

  it('is not guessed at: wrong tries from one address, then from everywhere, have to wait', () => {
    const { owner } = world();
    owner.pairCode('right');
    for (let i = 0; i < LIMITS.address.tries; i += 1) expect(owner.pair(`wrong-${i}`, 'a', 'x', 'there')).toMatchObject({ reason: 'wrong' });
    // Even the right one waits, or the wait would tell which was right.
    expect(owner.pair('right', 'a', 'x', 'there')).toMatchObject({ reason: 'wait' });
    for (let i = 0; i < LIMITS.all.tries; i += 1) owner.pair(`wrong-${i}`, 'a', 'x', `address-${i}`);
    expect(owner.pair('right', 'a', 'x', 'a-new-address')).toMatchObject({ reason: 'wait' });
  });

  it('pairs no more than five hubs, and keeps the code for after one is removed', () => {
    const { owner } = world();
    for (let n = 1; n <= MAX_HUBS; n += 1) pair(owner, n);
    owner.pairCode('sixth');
    expect(owner.pair('sixth', 'token-hash-six', 'Brain 6', 'home')).toEqual({ ok: false, reason: 'full' });
    owner.removeHub(owner.hubs[0]!.id);
    expect(owner.pair('sixth', 'token-hash-six', 'Brain 6', 'home')).toEqual({ ok: true });
  });
});

describe('a paired hub', () => {
  it('is listed by name, with no token or its whole hash, and is gone once removed', () => {
    const { owner, wait } = world();
    const token = pair(owner, 1);
    wait(1000);
    const [hub] = owner.hubs;
    expect(hub).toEqual({ id: token.slice(0, 16), name: 'Brain 1', createdAt: START, lastSeenAt: null });
    expect(JSON.stringify(owner.hubs)).not.toContain(token);
    owner.removeHub(hub!.id);
    expect(owner.hubs).toEqual([]);
    expect(owner.scopeOf(token)).toBeNull();
  });

  it('counts as the PC being on only while a heartbeat that says Cortex is ready is fresh', () => {
    const { owner, wait } = world();
    const token = pair(owner, 1);
    expect(owner.hubOn).toBe(false);
    owner.hubSeen(token, false);
    expect([owner.hubOn, owner.hubs[0]!.lastSeenAt]).toEqual([false, START]);
    owner.hubSeen(token, true);
    wait(HUB_READY_MINUTES * MINUTE - 1);
    expect([HUB_READY_MINUTES, owner.hubOn]).toEqual([10, true]);
    wait(1);
    expect(owner.hubOn).toBe(false);
    owner.hubSeen(token, true);
    owner.hubSeen(token, false);
    expect(owner.hubOn).toBe(false);
    // Not a hub: nothing is written.
    owner.hubSeen('phone-session', true);
    expect([owner.hubs.length, owner.hubOn]).toEqual([1, false]);
    owner.hubSeen(token, true);
    owner.removeHub(owner.hubs[0]!.id);
    expect(owner.hubOn).toBe(false);
  });

  it('ends when it is not seen for 30 days, used before or never, and makes room', () => {
    const { owner, wait } = world();
    const [used, idle] = [pair(owner, 1), pair(owner, 2)];
    wait(HUB_IDLE_DAYS * DAY - 1);
    expect([HUB_IDLE_DAYS, owner.scopeOf(used)]).toEqual([30, 'knowledge']);
    wait(1);
    // The one that asked a moment ago stays; the other, paired and never heard from, is gone.
    expect([owner.scopeOf(idle), owner.isHub(idle), owner.hubs.map((h) => h.name)]).toEqual([null, false, ['Brain 1']]);
    wait(HUB_IDLE_DAYS * DAY);
    expect([owner.hubs, owner.scopeOf(used)]).toEqual([[], null]);
    owner.hubSeen(used, true);
    expect([owner.hubs, owner.hubOn]).toEqual([[], false]);
  });

  it('is ended by a recovery, like every session, and not by signing a phone out', () => {
    const { owner } = world();
    const token = pair(owner, 1);
    owner.signOut('phone-session');
    expect(owner.scopeOf(token)).toBe('knowledge');
    owner.pairCode('waiting');
    expect(owner.recover('recover', KEY, 'new-session', 'home')).toEqual({ ok: true });
    expect(owner.scopeOf(token)).toBeNull();
    expect(owner.pair('waiting', 'a', 'x', 'home')).toMatchObject({ reason: 'wrong' });
  });
});

describe('pairing and signing in', () => {
  it('count their wrong tries apart: neither locks the other out', () => {
    const { owner } = world();
    owner.pairCode('right');
    for (let i = 0; i < LIMITS.address.tries + LIMITS.all.tries; i += 1) owner.pair(`wrong-${i}`, 'a', 'x', i < 5 ? 'home' : `address-${i}`);
    expect(owner.pair('right', 'a', 'x', 'home')).toMatchObject({ reason: 'wait' });
    expect(owner.tried(() => true, 'home', () => undefined)).toEqual({ ok: true });

    const other = world().owner;
    other.pairCode('right');
    for (let i = 0; i < LIMITS.all.tries; i += 1) other.tried(() => false, i < 5 ? 'home' : `address-${i}`, () => undefined);
    expect(other.tried(() => true, 'home', () => undefined)).toMatchObject({ reason: 'wait' });
    expect(other.pair('right', 'a', 'x', 'home')).toEqual({ ok: true });
  });
});

describe('a hub’s heartbeat', () => {
  const beat = async (body: unknown) => {
    const seen: boolean[] = [];
    const auth = { isSignedIn: () => false, pcSeen: () => undefined, isHub: () => true, hubSeen: (_: string, ready: boolean) => void seen.push(ready) };
    const request = new Request('https://memoria.example/api/desktop/heartbeat', { method: 'POST', headers: { Authorization: 'Bearer made-up', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: (await handleDesktopRequest(request, {}, auth)).status, seen };
  };

  it('names a version and says plainly whether Cortex is ready', async () => {
    for (const appVersion of [undefined, 'latest', '1.2', 7]) expect(await beat({ appVersion, cortexReady: true })).toEqual({ status: 400, seen: [] });
    expect(await beat({ appVersion: '0.1.0', cortexReady: true })).toEqual({ status: 200, seen: [true] });
    for (const cortexReady of [false, 'yes', undefined]) expect(await beat({ appVersion: '0.1.0', cortexReady })).toEqual({ status: 200, seen: [false] });
  });
});
