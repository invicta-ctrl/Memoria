// The first-time setup, signing in and out, and the lock, on a server that starts without an owner. In order, on one page.
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, homeHeading, test } from './support';
import type { Page } from '@playwright/test';

const PASSWORD = 'made up words for a test';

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

test('the owner sets Memoria up, signs out, signs in and gets back in with the recovery code', async ({ page, context, errors }) => {
  test.setTimeout(240_000);
  await page.goto('/#/focus');
  await expect(page).toHaveURL(/\/signin/);
  await expect(step(page, 'Welcome to Memoria')).toBeVisible();
  await look(page);
  await next(page, 'Get started');

  await page.getByLabel('Username').fill('a b');
  await next(page, 'Continue');
  await expect(page.getByText(/Use 3 to 32 letters/)).toBeVisible();
  await look(page);
  await page.getByLabel('Username').fill('Tester');
  await next(page, 'Continue');

  await page.getByLabel('New password').fill('short');
  await next(page, 'Create my account');
  await expect(page.getByRole('alert').filter({ hasText: 'Use at least 12' })).toBeVisible();
  await look(page);
  await page.getByLabel('New password').fill(PASSWORD);
  await next(page, 'Create my account');

  await expect(step(page, 'Save your recovery code')).toBeVisible();
  const code = (await page.locator('.setup-code').textContent())!;
  expect(code).toMatch(/^([2-9A-Z]{4}-){4}[2-9A-Z]{4}$/);
  await look(page);
  await next(page, 'I saved it');

  // The profile prepared on the server is there already.
  await expect(step(page, 'Your profile')).toBeVisible();
  await expect(page.getByLabel('Nickname')).toHaveValue('Prepared');
  await page.getByLabel('Add a picture').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });
  await expect(page.getByText('That picture could not be opened.')).toBeVisible();
  await page.getByLabel('Add a picture').setInputFiles('public/icons/icon-192.png');
  await expect(page.getByRole('img', { name: 'Your picture' })).toBeVisible();
  await page.getByLabel('Nickname').fill('Sample');
  await page.getByLabel('Birth date').fill('2000-01-31');
  await look(page);
  await next(page, 'Continue');
  await expect(step(page, 'Is this you?')).toBeVisible();
  await page.getByRole('button', { name: 'Remove: Not true' }).click();
  await page.getByRole('button', { name: 'That’s right: Likes tea' }).click();
  await expect(page.getByText('Please check', { exact: true })).toHaveCount(1);
  await look(page);
  await next(page, 'Looks good');

  await page.getByLabel('Today’s one thing').fill('Try the setup');
  await look(page);
  await next(page, 'Set it');
  await page.getByLabel('Your thought').fill('My first thought #setup');
  await look(page);
  await next(page, 'Save it');
  await page.getByRole('button', { name: 'Rhythm' }).click();
  await expect(page.getByText('Your daily habits.')).toBeVisible();
  await look(page);
  await next(page, 'Continue');
  await expect(step(page, 'You’re all set, Sample')).toBeVisible();
  await look(page);
  await next(page, 'Open Memoria');

  await expect(homeHeading(page)).toBeVisible();
  await expect(page.getByRole('link', { name: /^Sample/ })).toBeVisible();
  await expect(page.getByText('Try the setup')).toBeVisible();
  await page.goto('/#/network/person/me');
  await expect(page.getByText('Climbs on Sundays')).toBeVisible();

  // The profile can be opened again, with what was saved.
  await page.goto('/#/setup/profile');
  await expect(page.getByLabel('Birth date')).toHaveValue('2000-01-31');
  await expect(page.getByRole('img', { name: 'Your picture' })).toBeVisible();
  await next(page, 'Cancel');
  await expect(homeHeading(page)).toBeVisible();

  // Setup is closed for good: another device gets the sign-in, not the setup.
  const other = await context.browser()!.newContext({ baseURL: new URL(page.url()).origin });
  const phone = await other.newPage();
  await phone.goto('/');
  await expect(step(phone, 'Welcome back')).toBeVisible();
  await phone.getByLabel('Username').fill('tester');
  await phone.getByLabel('Password', { exact: true }).fill('not the right words');
  await next(phone, 'Sign in');
  await expect(phone.getByText('That username and password do not match.')).toBeVisible();
  await look(phone);
  await phone.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await next(phone, 'Sign in');
  // The profile followed; the setup does not come back.
  await expect(phone.getByRole('link', { name: /^Sample/ })).toBeVisible();

  // Signing out locks the saved app too, and reaches the screen that was open after signing in again.
  await page.goto('/#/focus?core');
  await expect(page.getByText('Signed in as tester.')).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(step(page, 'Welcome back')).toBeVisible();
  await page.goto('/#/focus');
  await expect(step(page, 'Welcome back')).toBeVisible();

  await next(page, 'I forgot my password');
  await page.getByLabel('Recovery code').fill(code.toLowerCase().replaceAll('-', ' '));
  await page.getByLabel('New password').fill(`${PASSWORD} again`);
  await look(page);
  await next(page, 'Save and sign in');
  await expect(step(page, 'Save your recovery code')).toBeVisible();
  await next(page, 'I saved it');
  await expect(step(page, 'Focus')).toBeVisible();
  // The other device was signed out with it.
  await phone.reload();
  await expect(step(phone, 'Welcome back')).toBeVisible();
  await other.close();

  // The browser logs refused requests; the ones above are expected.
  errors.splice(0, errors.length, ...errors.filter((e) => !/status of 40[13]/.test(e)));
});
