// The first-time setup, signing in and out, and the lock, on a server that starts without an owner. In order, on one page.
import { MOCK_CODE } from '../../src/core/account-api';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, homeHeading, test } from './support';
import type { Page } from '@playwright/test';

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

  // Until the PC syncs, a phone is asked to set it up, and can never make a second account.
  const other = await context.browser()!.newContext({ baseURL: origin(), userAgent: IPHONE, viewport: { width: 390, height: 844 }, hasTouch: true });
  const phone = await other.newPage();
  await phone.goto('/');
  await next(phone, 'Get Started');
  await expect(step(phone, 'Set up your PC first')).toBeVisible();
  await expect(phone.getByRole('status').filter({ hasText: 'Now turn on sync on your PC.' })).toBeVisible();

  await next(page, 'Turn on sync');
  await expect(page.getByRole('status').filter({ hasText: 'Sync is done.' })).toBeVisible();

  await expect(homeHeading(page)).toBeVisible();
  await expect(page.getByRole('link', { name: /^Sample/ })).toBeVisible();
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

  // The PC has synced, and the waiting phone goes on by itself.
  await expect(step(phone, 'Welcome back')).toBeVisible();
  await phone.getByLabel('Email or username').fill(EMAIL);
  await next(phone, 'Continue');
  await phone.getByLabel('Passphrase', { exact: true }).fill('not the right words');
  await next(phone, 'Sign in');
  await expect(phone.getByRole('alert').filter({ hasText: 'do not match' })).toBeVisible();
  await look(phone);
  await phone.getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE);
  await next(phone, 'Sign in');
  await expect(step(phone, 'This device is linked')).toBeVisible();
  await next(phone, 'Turn on sync');
  await expect(phone.getByRole('status').filter({ hasText: 'Sync is done.' })).toBeVisible();
  // The profile followed; the setup does not come back.
  await expect(phone.getByRole('link', { name: /^Sample/ })).toBeVisible();

  // Signing out locks the saved app too, and reaches the screen that was open after signing in again.
  await page.goto('/#/focus?core');
  await expect(page.getByText(`Signed in as ${EMAIL}.`)).toBeVisible();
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

  // The browser logs refused requests; the ones above are expected.
  errors.splice(0, errors.length, ...errors.filter((e) => !/status of 40[13]/.test(e)));
});
