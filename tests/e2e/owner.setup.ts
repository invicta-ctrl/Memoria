// Makes a throwaway owner on the test server, so every other test opens the app signed in and past the setup, and
// builds the made-up sample that the tests load.
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { expect, request as api, type APIResponse, type FullConfig } from '@playwright/test';
import { MOCK_CODE } from '../../src/core/account-api';
import { build } from 'vite';
import { SAMPLE_SCRIPT } from './sample-script';

const EMAIL = 'tester@example.com';

/** The session's cookies from an answer that signed in, as a browser context takes them. */
export const cookiesOf = (response: APIResponse) =>
  response.headersArray().filter((h) => h.name.toLowerCase() === 'set-cookie').map(({ value }) => {
    const [name = '', content = ''] = value.split(';')[0]!.split('=');
    return { name, value: content, domain: '127.0.0.1', path: '/', expires: Date.now() / 1000 + 86_400, httpOnly: true, secure: true, sameSite: 'Lax' as const };
  });

async function makeOwner(url: string) {
  const request = await api.newContext({ baseURL: url });
  const headers = { Origin: url };
  // Any 32 bytes will do for the password's hash.
  const key = randomBytes(32).toString('base64url');
  const asked = await request.post('/api/email/code', { headers, data: { email: EMAIL, use: 'create' } });
  expect(asked.status(), await asked.text()).toBe(200);
  const verified = await request.post('/api/email/verify', { headers, data: { email: EMAIL, code: MOCK_CODE, use: 'create' } });
  expect(verified.status(), await verified.text()).toBe(200);
  const { ticket } = (await verified.json()) as { ticket: string };
  const created = await request.post('/api/account', { headers, data: { email: EMAIL, ticket, key, salt: randomBytes(16).toString('base64url'), device: { kind: 'pc', name: 'Test' } } });
  expect(created.status(), await created.text()).toBe(200);
  const cookies = cookiesOf(created);
  const Cookie = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
  const saved = await request.put('/api/profile', { headers: { ...headers, Cookie }, data: { profile: { name: '', groups: [], facts: [] }, confirmed: true } });
  expect(saved.status()).toBe(200);
  await request.dispose();
  return { key, cookies };
}

function write(file: string, value: unknown) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(value));
}

export default async function owner({ metadata }: FullConfig) {
  const { url, signedIn, syncUrl, syncOwner } = metadata as { url: string; signedIn: string; syncUrl: string; syncOwner: string };
  await build({ configFile: false, publicDir: false, logLevel: 'warn', build: { outDir: dirname(SAMPLE_SCRIPT), minify: false, lib: { entry: 'tests/fixtures/sample-browser.ts', formats: ['iife'], name: 'memoriaFixture', fileName: () => basename(SAMPLE_SCRIPT) } } });
  // The screens' tests run side by side on one server, so they keep their data to themselves: automatic sync is off until it is turned on.
  const { cookies } = await makeOwner(url);
  write(signedIn, { cookies, origins: [] });
  // The sync tests share a server on purpose, and each of their devices signs in for itself.
  const { key } = await makeOwner(syncUrl);
  write(syncOwner, { username: EMAIL, key });
}
