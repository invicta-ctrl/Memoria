// A copy locked with a passphrase: what it gives away, what opens it, and what a changed file says.
import { describe, expect, it } from 'vitest';
import { isLocked, LOCK_ITERATIONS, lockCopy, openCopy } from '../../src/core/lock';

const TEXT = JSON.stringify({ version: 10, data: { people: [{ name: 'Zed Made-Up', facts: ['likes “halo-halo” — 100%'] }] } });
/** The fewest rounds a copy is opened with, so that most of these run fast. */
const FEW = 100_000;
const locked = () => lockCopy(TEXT, 'a made-up passphrase', FEW);
const header = (file: Uint8Array) => JSON.parse(new TextDecoder().decode(file).split('\n')[1]!) as Record<string, unknown>;
/** The same file with its header line changed. `resum` also redoes the digest line, as a writer of the file would. */
const reheaded = async (file: Uint8Array, change: Record<string, unknown>, resum = false) => {
  const second = file.indexOf(10, file.indexOf(10) + 1);
  const third = file.indexOf(10, second + 1);
  const head = new TextEncoder().encode(`MEMORIA-LOCKED-COPY\n${JSON.stringify({ ...header(file), ...change })}\n`);
  const sum = resum ? new TextEncoder().encode(`${btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', head))))}\n`) : file.subarray(second + 1, third + 1);
  return new Uint8Array([...head, ...sum, ...file.subarray(third + 1)]);
};

describe('a locked copy', () => {
  it('opens with its passphrase to exactly what was locked, and shows none of it', async () => {
    const file = await locked();
    expect(isLocked(file)).toBe(true);
    expect(new TextDecoder().decode(file)).not.toMatch(/Zed|halo|people|passphrase/);
    expect(await openCopy(file, 'a made-up passphrase')).toEqual({ ok: true, text: TEXT });
  });

  it('is made with a fresh salt and nonce, and a versioned header', async () => {
    const [one, two] = [header(await locked()), header(await locked())];
    expect(one).toMatchObject({ v: 1, kdf: 'PBKDF2-SHA-256', iterations: FEW, cipher: 'AES-256-GCM' });
    for (const field of ['salt', 'nonce', 'checkNonce']) expect(one[field], field).not.toBe(two[field]);
  });

  it('uses the current OWASP count of rounds unless told otherwise', async () => {
    expect(LOCK_ITERATIONS).toBe(600_000);
    expect(header(await lockCopy('x', 'a made-up passphrase')).iterations).toBe(600_000);
  });

  it('says whether it was the passphrase or the file', async () => {
    const file = await locked();
    expect(await openCopy(file, 'another one entirely')).toEqual({ ok: false, why: 'passphrase' });
    const flipped = file.slice();
    flipped[flipped.length - 20]! ^= 1;
    const damaged = { ok: false, why: 'damaged' };
    expect(await openCopy(flipped, 'a made-up passphrase')).toEqual(damaged);
    expect(await openCopy(file.subarray(0, file.length - 1), 'a made-up passphrase')).toEqual(damaged);
    expect(await openCopy(new TextEncoder().encode('MEMORIA-LOCKED-COPY\nnot a header\n'), 'x')).toEqual(damaged);
    expect(await openCopy(await reheaded(file, { v: 2 }, true), 'x')).toEqual({ ok: false, why: 'newer' });
  });

  it('says a damaged header is damaged, not a wrong passphrase, for every field of it', async () => {
    const file = await locked();
    const was = header(file);
    const other = (text: unknown) => `${String(text).startsWith('A') ? 'B' : 'A'}${String(text).slice(1)}`;
    const changes: Record<string, unknown> = {
      v: 2, kdf: 'PBKDF2-SHA-1', iterations: FEW + 1, cipher: 'AES-128-GCM',
      salt: other(was.salt), checkNonce: other(was.checkNonce), check: other(was.check), nonce: other(was.nonce), bytes: Number(was.bytes) - 1,
    };
    expect(Object.keys(changes).sort()).toEqual(Object.keys(was).sort());
    for (const [field, value] of Object.entries(changes)) {
      expect(await openCopy(await reheaded(file, { [field]: value }), 'a made-up passphrase'), field).toEqual({ ok: false, why: 'damaged' });
    }
    // The digest line itself.
    const second = file.indexOf(10, file.indexOf(10) + 1);
    const flipped = file.slice();
    flipped[second + 3]! ^= 1;
    expect(await openCopy(flipped, 'a made-up passphrase')).toEqual({ ok: false, why: 'damaged' });
  });

  it('refuses a header that is wrong even with a digest that fits it', async () => {
    const file = await locked();
    const damaged = { ok: false, why: 'damaged' };
    // Too short, too long or not text at all.
    for (const change of [{ salt: 'AAAA' }, { checkNonce: 'AAAA' }, { check: 'AAAA' }, { nonce: 'A'.repeat(24) }, { salt: '!' }]) {
      expect(await openCopy(await reheaded(file, change, true), 'a made-up passphrase'), JSON.stringify(change)).toEqual(damaged);
    }
    // Twice today's count is the most a file may ask for.
    for (const iterations of [1, 2 * LOCK_ITERATIONS + 1, 1_000_000_000, 'many']) expect(await openCopy(await reheaded(file, { iterations }, true), 'x')).toEqual(damaged);
    // The body is bound to the header: a header rewritten with care still does not open it.
    expect(await openCopy(await reheaded(file, { note: 'added' }, true), 'a made-up passphrase')).toEqual(damaged);
  });

  it('is told apart from a plain copy, and holds a large one', async () => {
    expect(isLocked(new TextEncoder().encode(TEXT))).toBe(false);
    const large = 'made up words and more of them. '.repeat(700_000);
    const file = await lockCopy(large, 'a made-up passphrase', FEW);
    expect(file.length).toBeGreaterThan(20_000_000);
    const opened = await openCopy(file, 'a made-up passphrase');
    expect(opened.ok && opened.text === large).toBe(true);
  });
});
