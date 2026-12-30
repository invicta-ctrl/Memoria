// A saved copy locked with a passphrase, by the browser's own cryptography: PBKDF2-SHA-256 makes the key and
// AES-256-GCM locks the copy. The passphrase is used here and kept nowhere. Loaded only when a copy is locked or opened.
//
// The file is four parts: a first line that names it, a line of JSON that says how it was locked, a line with the
// SHA-256 of those two, and the locked bytes. The digest has no key, so it finds damage before a passphrase is tried
// and nothing more; that the two lines were not changed on purpose is checked with the bytes, which are bound to them.
// Every later version keeps the four parts, so that an older app can tell a newer file from a damaged one.

/** Rounds of PBKDF2-HMAC-SHA-256, as OWASP's password storage sheet asks today. */
export const LOCK_ITERATIONS = 600_000;
/** A file that asks for fewer or for far more is not one this app wrote. */
const FEWEST = 100_000;
const MOST = 2 * LOCK_ITERATIONS;
const MAGIC = 'MEMORIA-LOCKED-COPY\n';
/** No header of this app is near this long. */
const HEADER_MOST = 1024;
/** The digest line: 32 bytes in base64 and a line feed. */
const SUM = 45;
/** How many bytes each value of the header holds. */
const SIZES = { salt: 16, checkNonce: 12, check: 16, nonce: 12 } as const;

interface Header {
  v: number;
  kdf: string;
  iterations: number;
  cipher: string;
  salt: string;
  /** An empty text locked with the same key: it tells a wrong passphrase from a damaged file. */
  checkNonce: string;
  check: string;
  nonce: string;
  /** How many locked bytes follow, so that a cut file is seen at once. */
  bytes: number;
}

export type Opened = { ok: true; text: string } | { ok: false; why: 'passphrase' | 'damaged' | 'newer' };

const encode = (text: string) => new TextEncoder().encode(text);
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unbase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const random = (length: number) => crypto.getRandomValues(new Uint8Array(length));
const CHECK = encode('memoria passphrase check');
const sumOf = async (head: Uint8Array<ArrayBuffer>) => `${base64(new Uint8Array(await crypto.subtle.digest('SHA-256', head)))}\n`;

async function keyFrom(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', encode(passphrase.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function lockCopy(text: string, passphrase: string, iterations = LOCK_ITERATIONS): Promise<Uint8Array<ArrayBuffer>> {
  const [salt, checkNonce, nonce] = [random(16), random(12), random(12)];
  const key = await keyFrom(passphrase, salt, iterations);
  const check = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: checkNonce, additionalData: CHECK }, key, new Uint8Array()));
  const plain = encode(text);
  // What AES-GCM gives is the text's own length and a tag of 16 bytes.
  const header: Header = { v: 1, kdf: 'PBKDF2-SHA-256', iterations, cipher: 'AES-256-GCM', salt: base64(salt), checkNonce: base64(checkNonce), check: base64(check), nonce: base64(nonce), bytes: plain.length + 16 };
  const head = encode(`${MAGIC}${JSON.stringify(header)}\n`);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: head }, key, plain));
  const sum = encode(await sumOf(head));
  const file = new Uint8Array(head.length + sum.length + sealed.length);
  file.set(head);
  file.set(sum, head.length);
  file.set(sealed, head.length + sum.length);
  return file;
}

export const isLocked = (file: Uint8Array): boolean => new TextDecoder().decode(file.subarray(0, MAGIC.length)) === MAGIC;

export async function openCopy(file: Uint8Array<ArrayBuffer>, passphrase: string): Promise<Opened> {
  const damaged: Opened = { ok: false, why: 'damaged' };
  if (!isLocked(file)) return damaged;
  const end = file.subarray(0, MAGIC.length + HEADER_MOST).indexOf(10, MAGIC.length);
  if (end < 0) return damaged;
  const head = file.subarray(0, end + 1);
  const body = head.length + SUM;
  if (new TextDecoder().decode(file.subarray(head.length, body)) !== (await sumOf(head))) return damaged;
  let header: Header;
  let salt: Uint8Array<ArrayBuffer>, checkNonce: Uint8Array<ArrayBuffer>, check: Uint8Array<ArrayBuffer>, nonce: Uint8Array<ArrayBuffer>;
  try {
    header = JSON.parse(new TextDecoder().decode(file.subarray(MAGIC.length, end))) as Header;
    if (header.v > 1) return { ok: false, why: 'newer' };
    if (header.v !== 1 || header.kdf !== 'PBKDF2-SHA-256' || header.cipher !== 'AES-256-GCM') return damaged;
    if (!Number.isInteger(header.iterations) || header.iterations < FEWEST || header.iterations > MOST) return damaged;
    [salt, checkNonce, check, nonce] = [unbase64(header.salt), unbase64(header.checkNonce), unbase64(header.check), unbase64(header.nonce)];
    if (salt.length !== SIZES.salt || checkNonce.length !== SIZES.checkNonce || check.length !== SIZES.check || nonce.length !== SIZES.nonce) return damaged;
  } catch {
    return damaged;
  }
  const sealed = file.subarray(body);
  if (sealed.length !== header.bytes) return damaged;
  const key = await keyFrom(passphrase, salt, header.iterations);
  try {
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: checkNonce, additionalData: CHECK }, key, check);
  } catch {
    return { ok: false, why: 'passphrase' };
  }
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce, additionalData: head }, key, sealed);
    return { ok: true, text: new TextDecoder().decode(plain) };
  } catch {
    return damaged;
  }
}
