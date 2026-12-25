import { readFileSync, writeFileSync } from 'node:fs';
import { expect, heading, openApp, test } from './support';

const WORKER = 'dist/sw.js';
/** The build writes its version into sw.js as a 12-character hex string. */
const VERSION = /(["'`])[0-9a-f]{12}\1/;

test('a new release waits until the person asks for it', async ({ page }) => {
  const original = readFileSync(WORKER, 'utf8');
  expect(original).toMatch(VERSION);
  await openApp(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
    (window as unknown as { stayed: boolean }).stayed = true;
  });
  const releases = () => page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('memoria-shell-')));
  const [first, ...rest] = await releases();
  expect(rest).toEqual([]);
  // A second open tab, which the person updates after the first one.
  const other = await page.context().newPage();
  await openApp(other);
  const banner = page.getByText('A new version is ready.');
  await expect(banner).toBeHidden();

  try {
    writeFileSync(WORKER, original.replace(VERSION, '"ffffffffffff"'));
    // The asset server needs a moment to pick up the file.
    await expect.poll(async () => {
      await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update());
      return banner.isVisible();
    }, { timeout: 30_000 }).toBe(true);
    // Waiting, not applied: the open screen was not reloaded.
    expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);

    const reloaded = page.waitForEvent('load');
    await page.getByRole('button', { name: 'Update' }).click();
    await reloaded;
    await expect(heading(page, 'Memoria')).toBeVisible();
    await expect(banner).toBeHidden();
    // The new release, and the one before it for tabs that have not reloaded yet.
    await expect.poll(releases).toEqual([first, 'memoria-shell-ffffffffffff']);

    // The other tab still offers the update, and its button still works.
    await expect(other.getByText('A new version is ready.')).toBeVisible();
    const otherReloaded = other.waitForEvent('load');
    await other.getByRole('button', { name: 'Update' }).click();
    await otherReloaded;
    await expect(other.getByText('A new version is ready.')).toBeHidden();
  } finally {
    writeFileSync(WORKER, original);
  }
});
