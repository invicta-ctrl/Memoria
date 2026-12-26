import type { Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, heading, openApp, test } from './support';

const toggle = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const meter = (page: Page) => page.getByRole('meter', { name: 'Done today' });
const hero = (page: Page) => page.getByRole('region', { name: 'Habits today' });
const changeSleep = (page: Page) => page.getByRole('button', { name: 'Change sleep' });

test('shows the ring, ten non-negotiables and both strips', async ({ page }) => {
  await openApp(page, '/#/rhythm');
  await expect(heading(page, 'Rhythm')).toBeVisible();
  await expect(hero(page).locator('.meter-ring')).toBeVisible();
  await expect(meter(page)).toHaveAttribute('aria-valuemax', '10');
  await expect(hero(page)).toContainText(/habits? left|All done today/);
  await expect(hero(page)).toContainText(/Best current streak: \d+ days?, .+|No streak yet/);
  await expect(page.locator('.rhythm-toggle')).toHaveCount(10);
  await expect(page.getByRole('list', { name: 'Last 7 days' }).getByRole('listitem')).toHaveCount(7);
  await expect(page.getByRole('list', { name: 'Last 14 days' }).getByRole('listitem')).toHaveCount(14);
});

test('a today toggle updates the count and survives a reload', async ({ page }) => {
  await openApp(page, '/#/rhythm');
  const read = toggle(page, 'Read 20 minutes');
  await expect(read).toHaveAttribute('aria-pressed', 'false');
  await expect(read).toHaveAccessibleDescription(/\S.*Not done\s*\d+ days? streak/);
  const before = Number(await meter(page).getAttribute('aria-valuenow'));
  // The far end of the row, away from the name: the whole row is the toggle.
  const row = page.locator('.rhythm-row', { has: read });
  const box = (await row.boundingBox())!;
  await row.click({ position: { x: box.width - 20, y: box.height / 2 } });
  await expect(read).toHaveAttribute('aria-pressed', 'true');
  await read.press('Enter');
  await expect(read).toHaveAttribute('aria-pressed', 'false');
  await read.press('Enter');
  await expect(read).toHaveAttribute('aria-pressed', 'true');
  await expect(read).toBeFocused();
  await expect(read).toHaveAccessibleDescription(/Done\s*\d+ days? streak/);
  await expect(meter(page)).toHaveAttribute('aria-valuenow', String(before + 1));
  await expect(hero(page).locator('.hero-title')).toHaveText(new RegExp(`^${9 - before} habits? left$`));
  await page.reload();
  await expect(toggle(page, 'Read 20 minutes')).toHaveAttribute('aria-pressed', 'true');
});

test('the sleep habit refuses a blank and ticks the habit only from 8 hours', async ({ page }) => {
  await openApp(page, '/#/rhythm');
  const hours = page.getByLabel('Hours slept');
  const submit = page.getByRole('button', { name: /Log sleep|Replace today/ });
  const slept = page.getByRole('meter', { name: 'Slept today' });
  const change = changeSleep(page);

  // The sample data already has today's sleep, so the form starts folded.
  await expect(slept).toHaveAttribute('aria-valuetext', '7.5 of 8 h');
  await expect(hours).toHaveCount(0);
  await expect(change).toHaveAttribute('aria-expanded', 'false');
  await change.click();
  await expect(change).toHaveAttribute('aria-expanded', 'true');
  await submit.click();
  await expect(page.getByRole('alert').filter({ hasText: 'from 0 to 24' })).toBeVisible();
  await expect(hours).toHaveAttribute('aria-invalid', 'true');
  await checkTapTargets(page);
  await checkAccessibility(page);

  await hours.fill('8.5');
  await submit.click();
  await expect(change).toBeFocused();
  await expect(hours).toHaveCount(0);
  await expect(page.getByText('Logged 8.5 h for today.')).toBeVisible();
  await expect(slept).toHaveAttribute('aria-valuetext', '8.5 of 8 h');
  await expect(page.getByText('Habit met')).toBeVisible();
  await expect(toggle(page, 'Sleep 8 hours')).toHaveAttribute('aria-pressed', 'true');

  await change.click();
  await hours.fill('7');
  await submit.click();
  await expect(change).toBeFocused();
  await expect(page.getByText('Logged 7 h for today.')).toBeVisible();
  await expect(slept).toHaveAttribute('aria-valuetext', '7 of 8 h');
  await expect(page.getByText('Short of 8 h')).toBeVisible();
  await expect(toggle(page, 'Sleep 8 hours')).toHaveAttribute('aria-pressed', 'false');
});

test('with no sleep logged today the form is shown at once', async ({ page }) => {
  await openApp(page, '/#/rhythm');
  // The sample data is saved on first load, so a day later it has nothing for "today".
  await page.clock.setFixedTime(new Date(Date.now() + 86_400_000));
  await page.reload();
  const hours = page.getByLabel('Hours slept');
  await expect(page.getByText('No sleep logged today.')).toBeVisible();
  await expect(hours).toBeVisible();
  await expect(changeSleep(page)).toHaveCount(0);

  await hours.fill('8');
  await page.getByRole('button', { name: 'Log sleep', exact: true }).click();
  await expect(changeSleep(page)).toBeFocused();
  await expect(hours).toHaveCount(0);
  await expect(page.getByText('Logged 8 h for today.')).toBeVisible();
});

test('the reset timer follows the clock and records only a finished reset', async ({ page }) => {
  await page.clock.install();
  await openApp(page, '/#/rhythm');
  const clock = page.getByRole('timer', { name: 'Time left' });
  const habit = toggle(page, 'Mental reset');
  // The part of the ring already gone, out of 100.
  const arc = page.locator('.rhythm-reset-left');
  await expect(page.locator('.rhythm-reset-ring')).toHaveAttribute('aria-hidden', 'true');
  await expect(page.getByText('No resets yet today.')).toBeVisible();
  await page.getByText('1 min', { exact: true }).click();
  await expect(clock).toHaveText('1:00');

  await page.getByRole('button', { name: 'Start reset' }).click();
  await page.clock.fastForward(30_000);
  await expect(clock).toHaveText(/^0:(30|2\d)$/);
  await page.getByRole('button', { name: 'Cancel reset' }).click();
  await expect(page.getByText('Nothing was recorded.')).toBeVisible();
  await expect(habit).toHaveAttribute('aria-pressed', 'false');
  await expect(clock).toHaveText('1:00');
  await expect(arc).toHaveAttribute('stroke-dashoffset', '0');
  await expect(page.getByText('No resets yet today.')).toBeVisible();

  await page.getByRole('button', { name: 'Start reset' }).click();
  await expect(page.getByRole('radio', { name: '5 min' })).toBeDisabled();
  await expect(arc).toHaveCSS('transition-duration', '1s');
  await checkNoOverflow(page);
  await checkTapTargets(page);
  // Jumps the clock in one step, as a throttled or sleeping tab would.
  await page.clock.fastForward(30_000);
  await expect(clock).toHaveText(/^0:(30|2\d)$/);
  expect(Number(await arc.getAttribute('stroke-dashoffset'))).toBeGreaterThanOrEqual(50);
  await page.clock.fastForward(31_000);
  await expect(page.getByText('1 minute reset finished and recorded.')).toBeVisible();
  await expect(habit).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('1 reset today.')).toBeVisible();
});

for (const scheme of ['dark', 'light'] as const) {
  test(`fits and passes WCAG 2.2 AA with a running timer (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
    await openApp(page, '/#/?core');
    await page.getByRole('dialog').getByText('System', { exact: true }).click();
    await page.goto('/#/rhythm');
    await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
    await page.getByRole('button', { name: 'Start reset' }).click();
    // Under reduced motion the ring steps.
    await expect(page.locator('.rhythm-reset-left')).toHaveCSS('transition-duration', '0s');
    await checkNoOverflow(page);
    await checkTapTargets(page);
    await checkAccessibility(page);
    await page.screenshot({ path: `test-results/screens/${test.info().project.name}-${scheme}-rhythm-running.png`, fullPage: true });
  });
}
