import type { Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, openApp, test } from './support';

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Core' });

async function openCore(page: Page) {
  await openApp(page, '/#/?core');
  await expect(dialog(page)).toBeVisible();
  return dialog(page);
}

test('devices, storage and telemetry are labelled as sample data', async ({ page }) => {
  const sheet = await openCore(page);
  for (const name of ['Primus', 'Omnitrix', 'Requests today']) await expect(sheet.getByText(name, { exact: true })).toBeVisible();
  await expect(sheet.getByText('Sample data. No device is connected.')).toBeVisible();
  await expect(sheet.getByText('Sample data. Nothing is measured yet.')).toBeVisible();

  await expect(sheet.getByText('Sample vault')).toBeVisible();
  await sheet.getByRole('tab', { name: 'Inbox' }).click();
  await expect(sheet.getByText('Sample inbox')).toBeVisible();
  await expect(sheet.getByText('Sample vault')).toBeHidden();
  await sheet.getByRole('tab', { name: 'Drive' }).click();
  await expect(sheet.getByText('Sample archive')).toBeVisible();
});

test('the agent switches persist, are logged and say they need a server', async ({ page }) => {
  let sheet = await openCore(page);
  await expect(sheet.getByText('Takes effect only once a server exists.', { exact: false })).toBeVisible();
  const read = sheet.getByRole('switch', { name: 'Agent Read' });
  const write = sheet.getByRole('switch', { name: 'Agent Write' });
  await expect(read).toBeChecked();
  await expect(write).not.toBeChecked();

  await read.click();
  await write.click();
  await expect(read).not.toBeChecked();
  await expect(write).toBeChecked();
  await expect(sheet.getByText('Agent read turned off')).toBeVisible();
  await expect(sheet.getByText('Agent write turned on')).toBeVisible();

  await page.reload();
  sheet = dialog(page);
  await expect(sheet.getByRole('switch', { name: 'Agent Read' })).not.toBeChecked();
  await expect(sheet.getByRole('switch', { name: 'Agent Write' })).toBeChecked();
});

test('reset asks first, then restores the sample data', async ({ page }) => {
  const sheet = await openCore(page);
  const read = sheet.getByRole('switch', { name: 'Agent Read' });
  await read.click();
  await expect(read).not.toBeChecked();

  const reset = sheet.getByRole('button', { name: 'Reset sample data' });
  await reset.click();
  await expect(sheet.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(reset).toBeFocused();
  await expect(read).not.toBeChecked();

  await reset.click();
  await sheet.getByRole('button', { name: 'Delete and reset' }).click();
  await expect(sheet.getByText('Sample data restored.')).toBeVisible();
  await expect(read).toBeChecked();
  await expect(sheet.getByText('Agent read turned off')).toBeHidden();
});

for (const theme of ['dark', 'light'] as const) {
  test(`the whole sheet fits, is reachable by touch and passes WCAG 2.2 AA (${theme})`, async ({ page }, info) => {
    // A new save follows the device.
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
    const sheet = await openCore(page);
    if (theme === 'light') await sheet.getByText('Light', { exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

    // A switch change adds the widest audit row, and the reset question is the tallest state.
    await sheet.getByRole('switch', { name: 'Agent Write' }).click();
    await sheet.getByRole('button', { name: 'Reset sample data' }).click();
    for (const tab of ['Vault', 'Inbox', 'Drive']) {
      await sheet.getByRole('tab', { name: tab }).click();
      await checkNoOverflow(page);
    }
    await page.waitForTimeout(300);
    await checkTapTargets(page);
    await checkAccessibility(page);
    await page.screenshot({ path: `test-results/screens/${info.project.name}-${theme}-core-hub-end.png` });
  });
}
