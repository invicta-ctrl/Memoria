// The guards on the AI routes, on the real Worker. Wrangler runs with --local, so there is no model behind them.
import { expect, test } from './support';

// How a webm file begins, then filler.
const post = { method: 'POST', data: Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(2000, 1)]) };
const audio = { 'Content-Type': 'audio/webm', 'X-Audio-Seconds': '2' };

test('a recording is taken only from the signed-in owner, on this site, and nothing breaks without a model', async ({ request, baseURL, playwright }) => {
  const own = { ...audio, Origin: baseURL! };
  const stranger = await playwright.request.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  expect((await stranger.fetch('/api/transcribe', { ...post, headers: own })).status()).toBe(401);
  await stranger.dispose();
  expect((await request.fetch('/api/transcribe', { ...post, headers: { ...audio, Origin: 'https://elsewhere.example' } })).status()).toBe(403);
  expect((await request.fetch('/api/transcribe', { ...post, headers: audio })).status()).toBe(403);
  expect((await request.fetch('/api/transcribe', { ...post, headers: { ...own, 'Content-Type': 'text/plain' } })).status()).toBe(415);
  expect((await request.fetch('/api/transcribe', { ...post, data: Buffer.alloc(11 * 1024 * 1024, 1), headers: own })).status()).toBe(413);
  expect((await request.get('/api/transcribe')).status()).toBe(404);
  // Past every guard and into the Durable Object, which has no model to ask.
  const answer = await request.fetch('/api/transcribe', { ...post, headers: own });
  expect(answer.status()).toBe(503);
  expect(await answer.json()).toEqual({ message: expect.stringContaining('The recording is kept here.') });
});
