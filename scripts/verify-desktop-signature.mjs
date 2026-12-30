// Checks an installer against its .sig and the public key in tauri.conf.json, as the installed app will, so that an
// installer it would refuse is never uploaded. A Tauri signature is a minisign one: Ed25519 over the file's BLAKE2b
// hash, then Ed25519 over that signature and the trusted comment, which names the version.
// Run: node scripts/verify-desktop-signature.mjs <installer>   (reads <installer>.sig)
import { createHash, createPublicKey, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** The lines of a minisign file, which Tauri carries as one base64 text. */
const lines = (base64) => Buffer.from(base64.trim(), 'base64').toString('utf8').split(/\r?\n/);
const bytes = (line, length) => {
  const out = Buffer.from(line ?? '', 'base64');
  if (out.length !== length) throw new Error('The signature or the key could not be read.');
  return out;
};

export function verifySignature(file, signatureText, publicKeyText, version) {
  // A key is "Ed", 8 bytes of its id and 32 bytes; a signature "ED" (hashed first), the id and 64 bytes.
  const key = bytes(lines(publicKeyText)[1], 42);
  const [, signatureLine, commentLine, globalLine] = lines(signatureText);
  const signed = bytes(signatureLine, 74);
  if (signed.toString('latin1', 0, 2) !== 'ED' || !commentLine?.startsWith('trusted comment: ')) throw new Error('The signature or the key could not be read.');
  if (!signed.subarray(2, 10).equals(key.subarray(2, 10))) throw new Error('The installer was signed with another key than the one in tauri.conf.json.');
  // Node takes a raw Ed25519 key only inside this fixed DER wrapping.
  const publicKey = createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), key.subarray(10)]), format: 'der', type: 'spki' });
  const signature = signed.subarray(10);
  if (!verify(null, createHash('blake2b512').update(file).digest(), publicKey, signature)) throw new Error('The signature does not match the file.');
  const comment = commentLine.slice('trusted comment: '.length);
  if (!verify(null, Buffer.concat([signature, Buffer.from(comment)]), publicKey, bytes(globalLine, 64))) throw new Error('The signature’s comment was changed.');
  // tauri.conf.json has requireSignedVersion, so the app refuses a signature without this.
  const named = comment.split('\t').find((field) => field.startsWith('version:'))?.slice('version:'.length);
  if (named !== version) throw new Error(`The signature is for version ${named ?? 'none'}, not ${version}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const installer = process.argv[2];
  const conf = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
  try {
    verifySignature(readFileSync(installer), readFileSync(`${installer}.sig`, 'utf8'), conf.plugins.updater.pubkey, conf.version);
    console.log(`PASS signature verified for version ${conf.version}`);
  } catch (error) {
    console.error(`FAIL ${error.message}`);
    process.exit(1);
  }
}
