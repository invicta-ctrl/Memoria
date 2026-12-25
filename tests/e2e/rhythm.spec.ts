import type { Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, heading, openApp, test } from './support';

const toggle = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const meter = (page: Page) => page.getByRole('meter', { name: 'Done today' });

test('shows ten non-negotiables and both strips', async ({ page }) => {
  await openApp(page, '/#/rhythm');
  await expect(heading(page, 'Rhythm')).toBeVisible();
  await expect(page.locator('.rhythm-toggle')).toHaveCount(10);
  await expect(page.getByRole('list', { name: 'Last 7 days' }).getByRole('listitem')).toHaveCount(7);
  await expect(page.getByRole('list', { name: 'Last 14 days' }).getByRole('listitem')).toHaveCount(14);
});

test('a today toggle updates the count and survives a reload', async ({ page }) => {
  await openApp(page, '/#/rhythm');
  const read = toggle(page, 'Read 20 minutes');
  await expect(read).toHaveAttribute('aria-pressed', 'false');
  const before = Number(await meter(page).getAttribute('aria-valuenow'));
  await read.press('Enter');
  await expect(read).toHaveAttribute('aria-pressed', 'true');
  await expect(read).toBeFocused();
  await expect(meter(page)).toHaveAttribute('aria-valuenow', String(before + 1));
  await page.reload();
  await expect(toggle(page, 'Read 20 minutes')).toHaveAttribute('aria-pressed', 'true');
});

test('the sleep gate refuses a blank and ticks the habit only from 8 hours', async ({ page }) => {
  await openApp(page, '/#/rhythm');
  const hours = page.getByLabel('Hours slept');
  const submit = page.getByRole('button', { name: /Log sleep|Replace today/ });

  await submit.click();
  await expect(page.getByRole('alert').filter({ hasText: 'from 0 to 24' })).toBeVisible();
  await expect(hours).toHaveAttribute('aria-invalid', 'true');
  await checkAccessibility(page);

  await hours.fill('8.5');
  await submit.click();
  await expect(page.getByText('Gate met')).toBeVisible();
  await expect(toggle(page, 'Sleep 8 hours')).toHaveAttribute('aria-pressed', 'true');

  await hours.fill('7');
  await submit.click();
  await expect(page.getByText('Under the gate')).toBeVisible();
  await expect(toggle(page, 'Sleep 8 hours')).toHaveAttribute('aria-pressed', 'false');
});

test('the reset timer follows the clock and records only a finished reset', async ({ page }) => {
  await page.clock.install();
  await openApp(page, '/#/rhythm');
  const clock = page.getByRole('timer', { name: 'Time left' });
  const habit = toggle(page, 'Mental reset');
  await page.getByText('1 min', { exact: true }).click();
  await expect(clock).toHaveText('1:00');

  await page.getByRole('button', { name: 'Start reset' }).click();
  await page.getByRole('button', { name: 'Cancel reset' }).click();
  await expect(page.getByText('Nothing was recorded.')).toBeVisible();
  await expect(habit).toHaveAttribute('aria-pressed', 'false');

  await page.getByRole('button', { name: 'Start reset' }).click();
  await expect(page.getByRole('radio', { name: '5 min' })).toBeDisabled();
  await checkNoOverflow(page);
  await checkTapTargets(page);
  // Jumps the clock in one step, as a throttled or sleeping tab would.
  await page.clock.fastForward(30_000);
  await expect(clock).toHaveText(/^0:(30|2\d)$/);
  await page.clock.fastForward(31_000);
  await expect(page.getByText('1 minute reset finished and recorded.')).toBeVisible();
  await expect(habit).toHaveAttribute('aria-pressed', 'true');
});

for (const scheme of ['dark', 'light'] as const) {
  test(`fits and passes WCAG 2.2 AA with a running timer (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
    await openApp(page, '/#/?core');
    await page.getByRole('dialog').getByText('System', { exact: true }).click();
    await page.goto('/#/rhythm');
    await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
    await page.getByRole('button', { name: 'Start reset' }).click();
    await checkNoOverflow(page);
    await checkTapTargets(page);
    await checkAccessibility(page);
    await page.screenshot({ path: `test-results/screens/${test.info().project.name}-${scheme}-rhythm-running.png`, fullPage: true });
  });
}
