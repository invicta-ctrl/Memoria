import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, heading, homeHeading, openApp, test } from './support';

test('an ended sign-in shows one link and blocks nothing', async ({ page, errors }) => {
  await page.route('**/api/session', (route) => route.fulfill({ status: 401 }));
  await openApp(page);
  const link = page.getByRole('link', { name: 'Sign in' });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', '/signin');
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
  await page.goto('/#/notes/all');
  await expect(heading(page, 'Notes')).toBeVisible();
  // The browser logs the refused request itself; that one is expected.
  errors.splice(0, errors.length, ...errors.filter((e) => !e.includes('401')));
});

test('an app left open while its Memoria was erased goes to the welcome page when it comes back to the front', async ({ page, errors }) => {
  await openApp(page);
  await expect(homeHeading(page)).toBeVisible();
  // Not from under someone who is writing: the link is there, and nothing more. The sheet opens before the server's
  // answer changes, because the app may look by itself at any moment after that.
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Add' })).toBeVisible();
  await page.route('**/api/session', (route) => route.fulfill({ status: 401 }));
  await page.route('**/api/account', (route) => route.fulfill({ json: { setUp: false, signedIn: false, salt: null, username: null, email: null, emailOn: true, pcReady: false, claimNeeded: true } }));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('a[href="/signin"]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Add' })).toBeHidden();
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('memoria:shown', { detail: true })));
  await expect(page.getByRole('heading', { name: 'Welcome to Memoria' })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/signin');
  errors.splice(0, errors.length, ...errors.filter((e) => !e.includes('401')));
});

test('a server in trouble does not ask for a sign-in', async ({ page, errors }) => {
  const asked = page.waitForResponse('**/api/session');
  await page.route('**/api/session', (route) => route.fulfill({ status: 503 }));
  await openApp(page);
  await asked;
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveCount(0);
  errors.splice(0, errors.length, ...errors.filter((e) => !e.includes('503')));
});

test('signing in reaches the server and comes back to Home', async ({ page }) => {
  await openApp(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
  });
  // Every other address is answered by the saved page.
  expect((await page.goto('/elsewhere'))?.fromServiceWorker()).toBe(true);
  expect((await page.goto('/signin'))?.fromServiceWorker()).toBe(false);
  await expect(homeHeading(page)).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/');
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveCount(0);
});
