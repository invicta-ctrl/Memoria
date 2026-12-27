import { expect, heading, homeHeading, openApp, test } from './support';

test('the asset server sends the security headers and falls back to the app', async ({ page }) => {
  const response = await page.goto('/some/deep/path');
  expect(response?.status()).toBe(200);
  const headers = response?.headers() ?? {};
  expect(headers['content-security-policy']).toContain("script-src 'self';");
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['referrer-policy']).toBe('no-referrer');
  await expect(homeHeading(page)).toBeVisible();
});

test('the app can be installed', async ({ page, request }) => {
  await openApp(page);
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ name: 'Memoria', display: 'standalone', start_url: '/' });
  const icons = [...manifest.icons.map((i: { src: string }) => i.src), '/icons/apple-touch-icon.png'];
  for (const icon of icons) {
    const response = await request.get(icon);
    expect(response.headers()['content-type'], icon).toBe('image/png');
  }
});

test('the app reloads without a connection and never caches the API', async ({ page, context, errors }) => {
  await openApp(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
  });
  // An answer from the API must not be stored.
  await page.evaluate(() => fetch('/api/account'));

  await context.setOffline(true);
  await page.reload();
  await expect(homeHeading(page)).toBeVisible();
  await expect(page.getByRole('list', { name: 'Today in numbers' })).toBeVisible();
  // A screen and the Core sheet that were never opened online. Not a 3D one: those libraries are large and
  // saved on first use, so offline their screens fall back to 2D.
  await page.getByRole('navigation', { name: 'Regions' }).getByRole('link', { name: /Focus/ }).click();
  await expect(heading(page, 'Focus')).toBeVisible();
  // On a phone Focus has its own top row, so Core is under More.
  const more = page.locator('.dock').getByRole('button', { name: 'More' });
  if (await more.isVisible()) await more.click();
  await page.getByRole('button', { name: /^Core/ }).click();
  await expect(page.getByRole('dialog', { name: 'Core' })).toBeVisible();
  expect(errors).toEqual([]);

  const offline = await page.evaluate(async () => ({
    api: await fetch('/api/account').then(() => 'answered', () => 'failed'),
    cached: (await Promise.all((await caches.keys()).map(async (key) => (await (await caches.open(key)).keys()).map((r) => new URL(r.url).pathname)))).flat(),
  }));
  expect(offline.api).toBe('failed');
  expect(offline.cached).toContain('/');
  expect(offline.cached.filter((p) => p.startsWith('/api') || p.startsWith('/mcp'))).toEqual([]);
  // The browser logs the deliberately failed request; that one is expected.
  errors.splice(0, errors.length, ...errors.filter((e) => !e.includes('ERR_INTERNET_DISCONNECTED')));
});
