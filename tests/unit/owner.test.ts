import { beforeEach, describe, expect, it } from 'vitest';
import { hashPassword, passwordProblem, usernameProblem } from '../../src/core/account';
import { asPerson, parseProfileFile, readProfile, sameProfile } from '../../src/core/profile';
import { addressOf, LIMITS, Owner, SESSION_DAYS } from '../../worker/owner';
import { memory, seed } from './helpers';

const key = { salt: 'salt', keyHash: 'right', recoveryHash: 'code' };
const DAY = 86_400_000;

describe('the one account', () => {
  let now = 0;
  let store = memory();
  let owner = new Owner(store, () => now);
  beforeEach(() => {
    now = 1_000_000;
    store = memory();
    owner = new Owner(store, () => now);
    owner.create('ana', key, 'pc');
  });

  it('can be created once', () => {
    expect(owner.create('eve', { ...key, keyHash: 'hers' }, 'hers')).toEqual({ ok: false, reason: 'exists' });
    expect(owner.isSignedIn('hers')).toBe(false);
    expect(owner.account).toEqual({ username: 'ana', email: null, salt: 'salt' });
  });

  it('keeps a device signed in for a month, until it signs out', () => {
    expect(owner.signIn('ana', 'right', 'phone', '1')).toEqual({ ok: true });
    now += SESSION_DAYS * DAY - 1;
    expect(owner.isSignedIn('phone')).toBe(true);
    owner.signOut('phone');
    expect(owner.isSignedIn('phone')).toBe(false);
    expect(owner.isSignedIn('pc')).toBe(true);
    now += 1;
    expect(owner.isSignedIn('pc')).toBe(false);
  });

  it('makes a guesser wait, even with the right password, and only that address', () => {
    for (let i = 0; i < LIMITS.address.tries; i += 1) expect(owner.signIn('ana', 'no', 'x', '1')).toEqual({ ok: false, reason: 'wrong' });
    expect(owner.signIn('ana', 'right', 'x', '1')).toEqual({ ok: false, reason: 'wait', seconds: LIMITS.address.window / 1000 });
    expect(owner.isSignedIn('x')).toBe(false);
    expect(owner.signIn('ana', 'right', 'y', '2')).toEqual({ ok: true });
    now += LIMITS.address.window;
    expect(owner.signIn('ana', 'right', 'x', '1')).toEqual({ ok: true });
  });

  it('counts wrong usernames, recovery codes and many addresses too', () => {
    expect(owner.signIn('bob', 'right', 'x', '1')).toEqual({ ok: false, reason: 'wrong' });
    for (let i = 1; i < LIMITS.address.tries; i += 1) owner.recover('no', key, 'x', '1');
    expect(owner.recover('code', key, 'x', '1')).toMatchObject({ reason: 'wait' });
    for (let i = LIMITS.address.tries; i < LIMITS.all.tries; i += 1) owner.signIn('ana', 'no', 'x', `other-${i}`);
    expect(owner.signIn('ana', 'right', 'x', 'new')).toMatchObject({ reason: 'wait' });
  });

  it('takes a new password with the recovery code, once, and signs every device out', () => {
    const fresh = { salt: 'salt2', keyHash: 'new', recoveryHash: 'code2' };
    expect(owner.recover('code', fresh, 'phone', '1')).toEqual({ ok: true });
    expect(owner.isSignedIn('pc')).toBe(false);
    expect(owner.isSignedIn('phone')).toBe(true);
    expect(owner.signIn('ana', 'right', 'x', '1')).toMatchObject({ reason: 'wrong' });
    expect(owner.recover('code', key, 'x', '1')).toMatchObject({ reason: 'wrong' });
    expect(owner.signIn('ana', 'new', 'x', '1')).toEqual({ ok: true });
  });

  it('forgets old sessions and old tries', () => {
    owner.signIn('ana', 'no', 'x', '1');
    now += SESSION_DAYS * DAY;
    owner.signIn('ana', 'no', 'x', '2');
    owner.signIn('ana', 'right', 'phone', '3');
    expect([...store.map.keys()].sort()).toEqual(['account', 'session:phone', 'wrong-all', 'wrong:2']);
  });
});

describe('addresses', () => {
  it('counts one home once', () => {
    expect(addressOf('203.0.113.7')).toBe('203.0.113.7');
    expect(addressOf('2001:db8:1:2:aaaa::1')).toBe(addressOf('2001:0db8:1:2:bbbb:cccc:dddd:1'));
    expect(addressOf('2001:db8::1')).toBe('2001:db8:0:0');
    expect(addressOf('2001:db8:1:3::1')).not.toBe(addressOf('2001:db8:1:2::1'));
    expect(addressOf(null)).toBe('unknown');
  });
});

describe('usernames and passwords', () => {
  it('refuses weak ones', () => {
    expect(usernameProblem('ana.b')).toBeNull();
    expect(usernameProblem('a b')).toBeTruthy();
    expect(passwordProblem('three plain words', 'ana')).toBeNull();
    expect(passwordProblem('short', 'ana')).toBeTruthy();
    expect(passwordProblem('aaaaaaaaaaaaaaaa')).toBeTruthy();
    expect(passwordProblem('my name is Ana ok', 'ana')).toBeTruthy();
  });

  it('hashes the same words the same way, and differently with another salt', async () => {
    const salt = 'AAAAAAAAAAAAAAAAAAAAAA';
    const hash = await hashPassword('caf\u00e9 au lait', salt);
    expect(hash).toMatch(/^[\w-]{43}$/);
    expect(await hashPassword('cafe\u0301 au lait', salt)).toBe(hash);
    expect(await hashPassword('caf\u00e9 au lait', 'BAAAAAAAAAAAAAAAAAAAAA')).not.toBe(hash);
  });
});

describe('the profile', () => {
  it('takes a fact as a guess unless it says otherwise', () => {
    expect(readProfile({ name: ' Ana  B ', facts: [{ text: 'Likes tea' }, { text: 'Climbs', guess: false }, { text: ' ' }] }))
      .toEqual({ name: 'Ana B', groups: [], facts: [{ text: 'Likes tea', guess: true }, { text: 'Climbs', guess: false }] });
  });

  it('takes a small JPEG and a real birth date, and nothing else in their place', () => {
    const picture = 'data:image/jpeg;base64,AAAA';
    expect(readProfile({ name: 'Ana', picture, birthDate: '2000-01-31' })).toMatchObject({ picture, birthDate: '2000-01-31' });
    for (const bad of [{ picture: 'https://example.com/x.jpg' }, { picture: 'data:image/svg+xml;base64,AAAA' }, { picture: 3 }, { picture: picture + 'A'.repeat(150_000) }, { birthDate: '2000-02-31' }, { birthDate: 5 }, { birthDate: '1800-01-01' }]) expect(readProfile({ name: 'Ana', ...bad })).toBeNull();
    const me = seed().people.find((p) => p.is_self)!;
    const withBoth = asPerson(me, readProfile({ name: 'Ana', picture, birthDate: '2000-01-31' })!);
    expect(withBoth).toMatchObject({ picture, birthDate: '2000-01-31' });
    expect(asPerson(withBoth, readProfile({ name: 'Ana' })!)).not.toHaveProperty('picture');
  });

  it('refuses what is not a profile', () => {
    for (const value of [null, [], 'x', { name: 1 }, { facts: 'x' }, { facts: ['x'] }, { groups: [1] }, { name: '[[x]]' }, { name: 'x'.repeat(81) }]) expect(readProfile(value)).toBeNull();
    for (const text of ['not json', '{}', '{"version":2,"data":{}}']) expect(parseProfileFile(text)).toBeNull();
  });

  it('becomes your own person, with guesses kept apart from your words', () => {
    const me = seed().people.find((p) => p.is_self)!;
    const profile = readProfile({ name: 'Ana', groups: ['Student'], facts: [{ text: 'Likes tea' }, { text: 'Climbs', guess: false }] })!;
    const next = asPerson(me, profile);
    expect(next).toMatchObject({ id: me.id, is_self: true, name: 'Ana', groups: ['Student'] });
    expect(next.facts.map((f) => f.origin)).toEqual(['derived', 'own']);
    expect(sameProfile(next, profile)).toBe(true);
    expect(sameProfile(me, profile)).toBe(false);
  });
});

describe('a new recovery code in Core', () => {
  const made = () => {
    let now = 1_000_000;
    const owner = new Owner(memory(), () => now);
    owner.create('ana', key, 'pc');
    return owner;
  };

  it('takes the passphrase again and ends the old code, and no session', () => {
    const owner = made();
    expect(owner.setRecovery('wrong', 'new-code', 'home')).toMatchObject({ reason: 'wrong' });
    expect(owner.setRecovery('right', 'new-code', 'home')).toEqual({ ok: true });
    expect(owner.isSignedIn('pc')).toBe(true);
    expect(owner.recover('code', key, 'phone', 'home')).toMatchObject({ reason: 'wrong' });
    expect(owner.recover('new-code', key, 'phone', 'home')).toEqual({ ok: true });
  });

  it('counts a wrong passphrase with the sign-in’s wrong tries', () => {
    const owner = made();
    for (let i = 0; i < LIMITS.address.tries; i += 1) owner.setRecovery('wrong', 'new-code', 'home');
    expect(owner.setRecovery('right', 'new-code', 'home')).toMatchObject({ reason: 'wait' });
  });
});
