// Makes a throwaway owner on the test server, so every other test opens the app signed in and past the setup, and
// builds the made-up sample that the tests load.
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { expect, request as api, type FullConfig } from '@playwright/test';
import { build } from 'vite';
import { SAMPLE_SCRIPT } from './sample-script';

export default async function owner({ metadata }: FullConfig) {
  const { url, signedIn } = metadata as { url: string; signedIn: string };
  await build({ configFile: false, publicDir: false, logLevel: 'warn', build: { outDir: dirname(SAMPLE_SCRIPT), minify: false, lib: { entry: 'tests/fixtures/sample-browser.ts', formats: ['iife'], name: 'memoriaFixture', fileName: () => basename(SAMPLE_SCRIPT) } } });
  const request = await api.newContext({ baseURL: url });
  const headers = { Origin: url };
  // Any 32 bytes will do for the password's hash: nobody signs in with it again.
  const created = await request.post('/api/account', { headers, data: { username: 'tester', key: randomBytes(32).toString('base64url'), salt: randomBytes(16).toString('base64url') } });
  expect(created.status(), await created.text()).toBe(200);
  const cookies = created.headersArray().filter((h) => h.name.toLowerCase() === 'set-cookie').map(({ value }) => {
    const [name = '', content = ''] = value.split(';')[0]!.split('=');
    return { name, value: content, domain: '127.0.0.1', path: '/', expires: Date.now() / 1000 + 86_400, httpOnly: true, secure: true, sameSite: 'Lax' as const };
  });
  const Cookie = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
  const saved = await request.put('/api/profile', { headers: { ...headers, Cookie }, data: { profile: { name: '', groups: [], facts: [] }, confirmed: true } });
  expect(saved.status()).toBe(200);
  await request.dispose();
  mkdirSync(dirname(signedIn), { recursive: true });
  writeFileSync(signedIn, JSON.stringify({ cookies, origins: [] }));
}
