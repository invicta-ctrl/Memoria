import type { Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, heading, openApp, test } from './support';

const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const days = (page: Page) => region(page, 'Last 14 days');
const show = (page: Page, view: string) => page.getByRole('group', { name: 'Screen detail' }).getByText(view, { exact: true }).click();

async function logSleep(page: Page, hours: string) {
  const sleep = region(page, 'Sleep');
  await sleep.getByRole('button', { name: 'Change sleep' }).click();
  await sleep.getByLabel('Hours slept last night').fill(hours);
  await sleep.getByRole('button', { name: 'Log sleep' }).click();
}

async function checkScreen(page: Page) {
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
}

test('the priority can be set, edited and completed, and is kept', async ({ page }) => {
  await openApp(page, '/#/pulse');
  await expect(heading(page, 'Pulse')).toBeVisible();
  const priority = region(page, 'Top priority');
  await priority.getByRole('button', { name: 'Edit' }).click();
  await priority.getByLabel('The one thing for today').fill('');
  await priority.getByRole('button', { name: 'Save priority' }).click();
  await expect(priority.getByText('Write the priority first.')).toBeVisible();
  await priority.getByLabel('The one thing for today').fill('Sample errand');
  await priority.getByRole('button', { name: 'Save priority' }).click();
  await expect(priority.getByText('Sample errand')).toBeVisible();
  await expect(priority.getByRole('button', { name: 'Edit' })).toBeFocused();
  await priority.getByRole('button', { name: 'Mark done' }).click();
  await expect(priority.getByRole('button', { name: 'Not done yet' })).toBeVisible();
  await page.reload();
  await expect(priority.getByText('Sample errand')).toBeVisible();
  await expect(priority.getByRole('button', { name: 'Not done yet' })).toBeVisible();
});

test('a linked task that is no longer active still shows and can be unlinked', async ({ page }) => {
  await openApp(page, '/#/pulse');
  const priority = region(page, 'Top priority');
  // Any write saves the sample data, which is then edited: no screen can park a task yet.
  await priority.getByRole('button', { name: 'Mark done' }).click();
  await expect(priority.getByRole('button', { name: 'Not done yet' })).toBeVisible();
  await page.evaluate(() => {
    const stored = JSON.parse(localStorage.getItem('memoria:data')!);
    const { taskId } = stored.data.priority;
    stored.data.focus.tasks.find((t: { id: string }) => t.id === taskId).status = 'parked';
    localStorage.setItem('memoria:data', JSON.stringify(stored));
  });
  await page.reload();
  await priority.getByRole('button', { name: 'Edit' }).click();
  const select = priority.getByLabel('Or take a Focus task');
  await expect(select).not.toHaveValue('');
  await select.selectOption('');
  await priority.getByRole('button', { name: 'Save priority' }).click();
  await expect(priority.getByRole('button', { name: 'Edit' })).toBeVisible();
  await expect(priority.getByText('Linked to a Focus task.')).toHaveCount(0);
});

test('a short night narrows the screen, and Full brings it back', async ({ page }) => {
  await openApp(page, '/#/pulse');
  await expect(days(page)).toBeVisible();
  await logSleep(page, '5.5');
  await expect(days(page)).toBeHidden();
  await expect(page.locator('.pulse-notice')).toContainText('You slept 5.5 h today. Showing essentials only.');
  await show(page, 'Full');
  await expect(days(page)).toBeVisible();
  await show(page, 'Auto');
  await expect(days(page)).toBeHidden();
  await logSleep(page, '8');
  await expect(days(page)).toBeVisible();
});

test('a new day drops yesterday\u2019s priority while the screen stays open', async ({ page }) => {
  await page.clock.install({ time: new Date(2030, 0, 1, 23, 59) });
  await openApp(page, '/#/pulse');
  const priority = region(page, 'Top priority');
  await expect(priority.getByRole('button', { name: 'Edit' })).toBeVisible();
  await expect(page.locator('.topbar-date')).toContainText('Tuesday, January 1');
  await page.clock.fastForward('02:00');
  await expect(priority.getByRole('button', { name: 'Set priority' })).toBeVisible();
  await expect(page.locator('.topbar-date')).toContainText('Wednesday, January 2');
});

test('the Essentials preview logs nothing', async ({ page }) => {
  await openApp(page, '/#/pulse');
  const before = await page.evaluate(() => localStorage.getItem('memoria:data'));
  await show(page, 'Essentials');
  await expect(days(page)).toBeHidden();
  await expect(page.locator('.pulse-notice')).toContainText('No sleep was logged.');
  expect(await page.evaluate(() => localStorage.getItem('memoria:data'))).toBe(before);
});

test('open loops link to their region', async ({ page }) => {
  await openApp(page, '/#/pulse');
  await region(page, 'Open loops').getByRole('link').first().click();
  await expect(page).toHaveURL(/#\/focus$/);
});

for (const theme of ['dark', 'light'] as const) {
  test(`every Pulse state fits and passes WCAG 2.2 AA (${theme})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openApp(page, '/#/pulse?core');
    // The sheet loads lazily: wait for it, or Escape arrives before it exists and it then covers the screen.
    await expect(page.getByRole('dialog')).toBeVisible();
    if (theme === 'light') await page.getByRole('dialog').getByText('Light', { exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await checkScreen(page);
    await region(page, 'Top priority').getByRole('button', { name: 'Edit' }).click();
    await region(page, 'Sleep').getByRole('button', { name: 'Change sleep' }).click();
    await region(page, 'Sleep').getByRole('button', { name: 'Log sleep' }).waitFor();
    await checkScreen(page);
    await show(page, 'Essentials');
    await checkScreen(page);
  });
}
