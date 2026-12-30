// The keys and signatures are public test vectors from the tests of tauri-plugin-updater 2.14.1 (Apache-2.0 or MIT),
// made with `tauri signer` over the four bytes "test". No key is made here, and none of the release's is involved.
import assert from 'node:assert/strict';
import test from 'node:test';
import { verifySignature } from './verify-desktop-signature.mjs';

const b64 = (text) => Buffer.from(text).toString('base64');
const key = b64('untrusted comment: minisign public key: A49EF4746FA6E6D7\nRWTX5qZvdPSepDGWg2bz8n6ArQnBMwgQK1geVosorcbLzcunD+KJ+cYe');
const signature = 'untrusted comment: signature from tauri secret key\nRUTX5qZvdPSepPF2zsjvP/L/TQtBLRnWRvaq+4omK1UEugtQp/USrGiI1v762sDy3id3aor7bRC9ETyeot6lMHHrWoZ5hjUM1Qc=\ntrusted comment: timestamp:1791649051\tfile:payload\tversion:2.0.0\nDDq2CLOEl5cQmC2eJRHlnZPVViOZsu1CjpPKQoei4A/XBfkDqGO0B+QMrcrHgEQ5qV3mne75tdFWhJpqUXh9AA==';
const otherKey = b64('untrusted comment: minisign public key E7620F1842B4E81F\nRWQf6LRCGA9i53mlYecO4IzT51TGPpvWucNSCh1CBM0QTaLn73Y7GFO3');
const file = Buffer.from('test');

test('a file signed for this version with the key in the config passes', () => {
  verifySignature(file, b64(signature), key, '2.0.0');
});

test('a changed file, another version, another key and a changed comment are refused', () => {
  assert.throws(() => verifySignature(Buffer.from('tesT'), b64(signature), key, '2.0.0'), /does not match the file/);
  assert.throws(() => verifySignature(file, b64(signature), key, '2.0.1'), /version 2\.0\.0, not 2\.0\.1/);
  assert.throws(() => verifySignature(file, b64(signature), otherKey, '2.0.0'), /another key/);
  assert.throws(() => verifySignature(file, b64(signature.replace('version:2.0.0', 'version:9.0.0')), key, '9.0.0'), /comment/);
  assert.throws(() => verifySignature(file, b64('not a signature'), key, '2.0.0'), /could not be read/);
});
