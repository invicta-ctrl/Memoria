// The first-time setup, signing in and out, and the lock, on a server that starts without an owner. In order, on one page.
import { MOCK_CODE } from '../../src/core/account-api';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, homeHeading, test } from './support';
import { request as api, type Page } from '@playwright/test';

const PASSPHRASE = 'made up words for a test';
const EMAIL = 'tester@example.com';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

// Nobody has anything here yet.
test.use({ sample: false });
const step = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name });
const next = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

// The second test needs a server without an owner, and the third makes one.
test.describe.configure({ mode: 'serial' });

/** Each step at phone and desktop size, in both themes. */
async function look(page: Page) {
  for (const [width, height] of [[1440, 900], [320, 640], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await checkNoOverflow(page);
    await checkTapTargets(page);
  }
  for (const scheme of ['dark', 'light'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await checkAccessibility(page);
  }
}

/**
 * The brain app on the PC, speaking docs/sync/hub.md to the real Worker with no cookie and no Origin: it pairs with a
 * code the signed-in owner made, reaches knowledge and nothing else, makes the PC ready by its heartbeat, and no
 * longer counts once removed.
 */
async function hubRound(owner: Page) {
  const base = new URL(owner.url()).origin;
  const hub = await api.newContext({ baseURL: base });
  const make = () => owner.evaluate(async () => (await fetch('/api/hubs', { method: 'POST' })).json() as Promise<{ code: string; expiresAt: number }>);
  const listed = () => owner.evaluate(async () => (await (await fetch('/api/hubs')).json() as { hubs: { id: string; name: string; lastSeenAt: number | null }[] }).hubs);
  const ready = async () => ((await (await hub.get('/api/account')).json()) as { pcReady: boolean }).pcReady;
  const pairing = (code: string, headers: Record<string, string> = { 'X-Memoria-Client': 'hub' }) => hub.post('/api/session', { headers, data: { pair: code, name: 'Made-up Brain' } });
  expect(await ready()).toBe(false);

  const { code, expiresAt } = await make();
  expect(code).toMatch(/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
  expect(expiresAt - Date.now()).toBeLessThanOrEqual(10 * 60_000);
  // Not from a web page, whatever it says it is.
  expect((await pairing(code, { Origin: base, 'X-Memoria-Client': 'hub' })).status()).toBe(403);
  expect((await pairing(code, {})).status()).toBe(403);
  expect((await pairing('2222-2222-2222')).status()).toBe(401);
  const paired = await pairing(code.toLowerCase().replaceAll('-', ''));
  expect(paired.status(), await paired.text()).toBe(200);
  expect(paired.headers()['set-cookie']).toBeUndefined();
  const { token, id } = (await paired.json()) as { token: string; id: string };
  expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect((await pairing(code)).status()).toBe(401);
  expect(await listed()).toEqual([expect.objectContaining({ id, name: 'Made-up Brain', lastSeenAt: null })]);
  expect(JSON.stringify(await listed())).not.toContain(token);

  const as = { Authorization: `Bearer ${token}`, 'X-Memoria-Client': 'hub' };
  const exchange = await hub.post('/api/sync', { headers: as, data: { device: 'made-up-brain-1', epoch: null, since: 0, version: 10, kind: 'pc' } });
  expect(exchange.status(), await exchange.text()).toBe(200);
  expect(await exchange.json()).toMatchObject({ state: 'ok', places: { notes: null } });
  // Nothing else opens to it: not the account, the profile, the telemetry, the live line, the updates or other hubs.
  for (const [method, path] of [['get', '/api/session'], ['get', '/api/profile'], ['put', '/api/profile'], ['get', '/api/telemetry'], ['get', '/api/sync/live?device=made-up-brain-1'], ['post', '/api/transcribe'], ['get', '/api/hubs'], ['post', '/api/hubs'], ['delete', `/api/hubs/${id}`], ['delete', '/api/session'], ['get', '/api/desktop/status'], ['get', '/api/desktop/update/windows/x86_64/0.1.0']] as const) {
    expect((await hub[method](path, { headers: as })).status(), `${method} ${path}`).toBe(401);
  }
  expect((await hub.post('/api/sync', { headers: { ...as, Origin: 'https://elsewhere.example' }, data: {} })).status()).toBe(403);

  expect(await ready()).toBe(false);
  for (const data of [{ appVersion: 'latest', cortexReady: true }, { cortexReady: true }]) expect((await hub.post('/api/desktop/heartbeat', { headers: as, data })).status()).toBe(400);
  // On, but Cortex is not: not ready yet.
  expect((await hub.post('/api/desktop/heartbeat', { headers: as, data: { appVersion: '0.1.0', cortexReady: false } })).status()).toBe(200);
  expect(await ready()).toBe(false);
  const beat = await hub.post('/api/desktop/heartbeat', { headers: as, data: { platform: 'windows', appVersion: '0.1.0', cortexReady: true } });
  expect(beat.status(), await beat.text()).toBe(200);
  expect(await beat.json()).toMatchObject({ connected: true, cortexReady: true });
  expect(await ready()).toBe(true);
  expect((await listed())[0]!.lastSeenAt).not.toBeNull();

  await owner.evaluate((hubId) => fetch(`/api/hubs/${hubId}`, { method: 'DELETE' }), id);
  expect(await listed()).toEqual([]);
  expect(await ready()).toBe(false);
  expect((await hub.post('/api/sync', { headers: as, data: { device: 'made-up-brain-1', epoch: null, since: 0, version: 10 } })).status()).toBe(401);
  expect((await hub.post('/api/desktop/heartbeat', { headers: as, data: {} })).status()).toBe(401);
  await hub.dispose();
}

/**
 * A code that was lost, or never seen because the answer to a reset was: Core makes another, for the passphrase, and
 * the one before it stops working.
 */
async function newRecoveryInCore(page: Page, old: string) {
  const account = page.getByRole('region', { name: 'Account' });
  await account.getByRole('button', { name: 'New recovery code' }).click();
  await account.getByLabel('Passphrase').fill('not the right words');
  await account.getByRole('button', { name: 'Make new code' }).click();
  await expect(account.getByRole('alert').filter({ hasText: 'not right' })).toBeVisible();
  await account.getByLabel('Passphrase').fill(PASSPHRASE);
  await look(page);
  await account.getByRole('button', { name: 'Make new code' }).click();
  await expect(account.getByText(/^([2-9A-HJ-NP-Z]{4}-){4}[2-9A-HJ-NP-Z]{4}$/)).toBeVisible();
  await look(page);
  const stranger = await api.newContext({ baseURL: new URL(page.url()).origin });
  const answer = await stranger.post('/api/recover', { headers: { Origin: new URL(page.url()).origin }, data: { code: old, key: 'A'.repeat(43), salt: 'AAAAAAAAAAAAAAAAAAAAAA' } });
  expect(answer.status(), await answer.text()).toBe(401);
  await stranger.dispose();
  await account.getByRole('button', { name: 'I saved it' }).click();
  await expect(account.locator('.setup-code')).toHaveCount(0);
}

/** The owner's side in Core: a code to type into the PC program, the program listed once it pairs, and removed. */
async function pairInCore(page: Page) {
  const programs = page.getByRole('region', { name: 'PC programs' });
  await programs.getByRole('button', { name: 'Pair a PC program' }).click();
  const code = await programs.getByText(/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/).innerText();
  const hub = await api.newContext({ baseURL: new URL(page.url()).origin });
  expect((await hub.post('/api/session', { headers: { 'X-Memoria-Client': 'hub' }, data: { pair: code, name: 'Made-up Brain' } })).status()).toBe(200);
  await hub.dispose();
  // The list catches up by itself, and the used code goes.
  await expect(programs.getByText('Made-up Brain')).toBeVisible();
  await expect(programs.getByText(code)).toHaveCount(0);
  await look(page);
  await programs.getByRole('button', { name: 'Remove Made-up Brain' }).click();
  await expect(programs.getByText('Made-up Brain')).toHaveCount(0);
}

test('nothing but the sign-in page is served to someone who is not signed in', async ({ request }) => {
  const plain = { maxRedirects: 0 };
  expect((await request.get('/', { ...plain, headers: { 'Sec-Fetch-Mode': 'navigate' } })).headers().location).toBe('/signin');
  for (const path of ['/', '/index.html', '/api/profile', '/icons/none', '/some/path']) expect((await request.get(path, plain)).status(), path).toBe(401);
  const page = await (await request.get('/signin')).text();
  for (const [, file] of page.matchAll(/"(\/assets\/[^"]+)"/g)) expect((await request.get(file!, plain)).status(), file).toBe(200);
  const crossSite = await request.post('/api/account', { headers: { Origin: 'https://elsewhere.example' }, data: {} });
  expect(crossSite.status()).toBe(403);
});

test('a release from before the sign-in makes way for it', async ({ page }) => {
  await page.goto('/signin');
  await expect(step(page, 'Welcome to Memoria')).toBeVisible();
  // What an older release's service worker is replaced with: it goes away and takes its saved pages along.
  await page.evaluate(async () => {
    await caches.open('memoria-shell-old');
    await navigator.serviceWorker.register('/sw.js');
  });
  const left = () => page.evaluate(async () => ({ caches: await caches.keys(), registrations: (await navigator.serviceWorker.getRegistrations()).length }));
  await expect.poll(left).toEqual({ caches: [], registrations: 0 });
});

test('the owner sets Memoria up on a PC, signs a phone in, and gets back in with an emailed code', async ({ page, context, errors }) => {
  test.setTimeout(300_000);
  const origin = () => new URL(page.url()).origin;
  await page.goto('/#/focus');
  await expect(page).toHaveURL(/\/signin/);
  await expect(step(page, 'Welcome to Memoria')).toBeVisible();
  await look(page);
  await next(page, 'Get Started');

  // A PC goes straight to its email. The server is in mock mode, so the one code is the made-up one.
  await page.getByLabel('Email').fill(EMAIL);
  const asked = Date.now();
  await next(page, 'Continue');
  await page.getByLabel('6-digit code').fill('111111');
  await next(page, 'Continue');
  await expect(page.getByRole('alert').filter({ hasText: /code/i })).toBeVisible();
  await look(page);
  await page.getByLabel('6-digit code').fill(MOCK_CODE);
  await next(page, 'Continue');
  await page.getByLabel('New passphrase').fill(PASSPHRASE);
  await look(page);
  await next(page, 'Create my account');
  await expect(step(page, 'Save your recovery code')).toBeVisible();
  await look(page);
  const firstCode = await page.locator('.setup-code').innerText();
  await next(page, 'I saved it');

  // The profile prepared on the server is there already.
  await expect(step(page, 'About you')).toBeVisible();
  await expect(page.getByLabel('Name')).toHaveValue('Prepared');
  await page.getByLabel('Add a picture').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });
  await expect(page.getByText('That picture could not be opened.')).toBeVisible();
  await page.getByLabel('Add a picture').setInputFiles('public/icons/icon-192.png');
  await expect(page.getByRole('img', { name: 'Your picture' })).toBeVisible();
  await page.getByLabel('Name').fill('Sample');
  await page.getByLabel('Birthday').fill('2000-01-31');
  // An iPhone's own look for a date ignores the width it is given, and ran off the screen.
  await expect(page.getByLabel('Birthday')).toHaveCSS('appearance', 'none');
  expect((await page.getByLabel('Birthday').boundingBox())!.width).toBe((await page.getByLabel('Name').boundingBox())!.width);
  await look(page);
  await next(page, 'Continue');
  await expect(step(page, 'Is this you?')).toBeVisible();
  await page.getByRole('button', { name: 'Remove: Not true' }).click();
  await page.getByRole('button', { name: 'That’s right: Likes tea' }).click();
  await expect(page.getByText('Please check', { exact: true })).toHaveCount(1);
  await look(page);
  await next(page, 'Looks good');
  await expect(step(page, 'This device is linked')).toBeVisible();
  await look(page);

  // A phone is offered the code on the PC, and can never make a second account.
  const other = await context.browser()!.newContext({ baseURL: origin(), userAgent: IPHONE, viewport: { width: 390, height: 844 }, hasTouch: true });
  const phone = await other.newPage();
  await phone.goto('/');
  await expect(phone.getByRole('button', { name: 'Scan the code on your PC' })).toBeVisible();
  await expect(phone.getByRole('button', { name: 'Set Up Memoria' })).toHaveCount(0);
  // The scan screen's own file is served to someone who is not signed in, though the page does not load it.
  const later = await phone.locator('meta[name="later"]').getAttribute('content');
  expect((await phone.request.get(later!)).status()).toBe(200);

  await hubRound(page);

  await next(page, 'Turn on sync');
  await expect(page.getByRole('status').filter({ hasText: 'Sync is done.' })).toBeVisible();

  await expect(homeHeading(page)).toBeVisible();
  await page.getByRole('link', { name: 'Profile' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /^Sample/ })).toBeVisible();
  await page.goto('/#/network/person/me');
  await expect(page.getByText('Climbs on Sundays')).toBeVisible();

  // The profile can be opened again, with what was saved.
  await page.goto('/#/setup/profile');
  await expect(page.getByLabel('Birthday')).toHaveValue('2000-01-31');
  await expect(page.getByRole('img', { name: 'Your picture' })).toBeVisible();
  await next(page, 'Cancel');
  await expect(homeHeading(page)).toBeVisible();

  // The photo and birthday from setup can be removed on the profile, and stay removed.
  await page.goto('/#/me');
  await page.getByRole('button', { name: 'Edit profile' }).click();
  await page.getByRole('button', { name: 'Remove photo' }).click();
  await page.getByRole('dialog').getByLabel('Birthday').fill('');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'Edit profile' }).click();
  await expect(page.getByRole('dialog').getByLabel('Birthday')).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Remove photo' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // The phone has a way in by passphrase, and a wrong one says so.
  await next(phone, 'I Already Have an Account');
  await phone.getByLabel('Email or username').fill(EMAIL);
  await next(phone, 'Continue');
  await phone.getByLabel('Passphrase', { exact: true }).fill('not the right words');
  await next(phone, 'Sign in');
  await expect(phone.getByRole('alert').filter({ hasText: 'do not match' })).toBeVisible();
  await look(phone);

  // The code from the PC needs none: it signs the phone in, turns sync on and opens the app.
  await page.goto('/#/focus?core');
  const devices = page.getByRole('region', { name: 'Devices' });
  await expect(devices.getByText('Computer (this one)')).toBeVisible();
  await devices.getByRole('button', { name: 'Link a phone' }).click();
  const link = await devices.getByText(/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/).innerText();
  await look(page);
  await phone.goto('/signin');
  await next(phone, 'Type the code');
  await phone.getByLabel('Code from your PC').fill(link.toLowerCase());
  await next(phone, 'Link this phone');
  await expect(page.getByRole('status').filter({ hasText: 'iPhone is linked.' })).toBeVisible();
  await expect(devices.getByText('iPhone', { exact: true })).toBeVisible();
  await expect(devices.getByText(link)).toHaveCount(0);
  // The profile followed; the setup does not come back.
  await phone.getByRole('link', { name: 'Profile' }).click();
  await expect(phone.getByRole('heading', { level: 1, name: /^Sample/ })).toBeVisible();

  // Signing out locks the saved app too, and reaches the screen that was open after signing in again.
  await page.goto('/#/focus?core');
  await expect(page.getByText(`Signed in as ${EMAIL}.`)).toBeVisible();
  await pairInCore(page);
  await newRecoveryInCore(page, firstCode);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(step(page, 'Welcome to Memoria')).toBeVisible();
  await page.goto('/#/focus');
  await expect(step(page, 'Welcome to Memoria')).toBeVisible();

  // A new code may be asked for a minute after the last one.
  await page.waitForTimeout(Math.max(0, 61_000 - (Date.now() - asked)));
  await next(page, 'I Already Have an Account');
  await page.getByLabel('Email or username').fill(EMAIL);
  await next(page, 'Continue');
  await next(page, 'I forgot my passphrase');
  await next(page, 'Email me a code');
  await page.getByLabel('6-digit code').fill(MOCK_CODE);
  await next(page, 'Continue');
  await page.getByLabel('New passphrase').fill(`${PASSPHRASE} again`);
  await look(page);
  await next(page, 'Save and sign in');
  await expect(step(page, 'Save your recovery code')).toBeVisible();
  await next(page, 'I saved it');
  await expect(step(page, 'Focus')).toBeVisible();
  // The other device was signed out with it.
  await phone.reload();
  await expect(step(phone, 'Welcome to Memoria')).toBeVisible();
  await other.close();

  // Starting over: the passphrase, a last yes, and then only the claim makes the next account.
  await page.goto('/#/focus?core');
  await page.getByRole('button', { name: 'Erase everything and start over' }).click();
  const over = page.getByRole('region', { name: 'Start over' });
  await over.getByLabel('Passphrase').fill('not the right words');
  await over.getByRole('button', { name: 'Continue' }).click();
  await expect(over.getByRole('alert').filter({ hasText: 'Last check' })).toBeVisible();
  await look(page);
  await over.getByRole('button', { name: 'Yes, erase everything' }).click();
  await expect(over.getByRole('alert').filter({ hasText: 'not right' })).toBeVisible();
  await over.getByLabel('Passphrase').fill(`${PASSPHRASE} again`);
  await over.getByRole('button', { name: 'Continue' }).click();
  // The answer is lost on the way, though the server has done it.
  await page.route('**/api/reset', async (route) => { await route.fetch(); await route.abort(); }, { times: 1 });
  await over.getByRole('button', { name: 'Yes, erase everything' }).click();
  await expect(over.getByRole('alert').filter({ hasText: 'could not be reached' })).toBeVisible();
  const kept = await page.evaluate(() => localStorage.getItem('memoria:claim'));
  await page.goto('/signin');
  await expect(step(page, 'Memoria is new again')).toBeVisible();
  await expect(page.locator('.setup-code')).toHaveText(kept!);
  await look(page);
  const stranger = await api.newContext({ baseURL: origin(), extraHTTPHeaders: { Origin: origin() } });
  expect((await stranger.post('/api/email/code', { data: { email: 'eve@example.com', use: 'create' } })).status()).toBe(401);
  await stranger.dispose();
  await next(page, 'Set up now');
  // The lost answer left the old copy here.
  await next(page, 'Keep what is here');
  await page.getByLabel('Email').fill(EMAIL);
  await next(page, 'Continue');
  await page.getByLabel('6-digit code').fill(MOCK_CODE);
  await next(page, 'Continue');
  await page.getByLabel('New passphrase').fill(PASSPHRASE);
  await next(page, 'Create my account');
  await expect(step(page, 'Save your recovery code')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('memoria:claim'))).toBeNull();
  await next(page, 'I saved it');
  // Nothing prepared comes back.
  await expect(step(page, 'About you')).toBeVisible();
  await expect(page.getByLabel('Name')).toHaveValue('');
  await page.getByLabel('Name').fill('New');
  await next(page, 'Continue');
  await expect(page.getByText('This device still holds what was erased.')).toBeVisible();
  await next(page, 'Open Memoria');
  // The lost answer left the old copy on this device. It is not sent; the person is asked, and then it goes.
  const old = page.getByText('This Memoria was erased. This device still holds what was in it.');
  await expect(old).toBeVisible();
  await page.goto('/#/focus?core');
  await page.getByRole('button', { name: 'Erase this device' }).click();
  await expect(homeHeading(page)).toBeVisible();
  await expect(old).toHaveCount(0);

  // The browser logs refused requests; the ones above are expected.
  errors.splice(0, errors.length, ...errors.filter((e) => !/status of 40[13]|ERR_FAILED/.test(e)));
});
