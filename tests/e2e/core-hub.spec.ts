import type { Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, openApp, test } from './support';

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Core' });

async function openCore(page: Page) {
  await openApp(page, '/#/?core');
  await expect(dialog(page)).toBeVisible();
  return dialog(page);
}

test('devices and storage are labelled as sample data, and no sample numbers pose as the PC’s', async ({ page }) => {
  const sheet = await openCore(page);
  for (const name of ['Primus', 'Omnitrix']) await expect(sheet.getByText(name, { exact: true })).toBeVisible();
  await expect(sheet.getByText('Sample data. No device is connected.')).toBeVisible();
  await expect(sheet.getByText('Your PC has not reported yet. Its status shows here once it does.')).toBeVisible();
  await expect(sheet.getByText('Requests today')).toHaveCount(0);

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

test('one press anywhere on a switch row toggles it exactly once', async ({ page }) => {
  const sheet = await openCore(page);
  const read = sheet.getByRole('switch', { name: 'Agent Read' });
  const row = sheet.locator('.switch-row').filter({ has: page.getByRole('switch', { name: 'Agent Read' }) });
  await expect(read).toBeChecked();

  // The row's left edge, on neither the words nor the switch. A second toggle would log "turned on" too.
  const { height } = (await row.boundingBox())!;
  await row.click({ position: { x: 4, y: height / 2 } });
  await expect(sheet.getByText('Agent read turned off')).toHaveCount(1);
  await expect(sheet.getByText('Agent read turned on')).toHaveCount(0);
  await expect(read).not.toBeChecked();

  // The middle of the row.
  await row.click();
  await expect(sheet.getByText('Agent read turned on')).toHaveCount(1);
  await expect(sheet.getByText('Agent read turned off')).toHaveCount(1);
  await expect(read).toBeChecked();
});

test('reset asks first, then restores the sample data', async ({ page }) => {
  const sheet = await openCore(page);
  const read = sheet.getByRole('switch', { name: 'Agent Read' });
  await read.click();
  await expect(read).not.toBeChecked();

  const reset = sheet.getByRole('button', { name: 'Reset sample data' });
  const warning = sheet.getByText('It cannot be undone', { exact: false });
  await reset.click();
  await expect(warning).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(reset).toBeFocused();
  await expect(warning).toBeHidden();
  await expect(read).not.toBeChecked();

  await reset.click();
  await sheet.getByRole('button', { name: 'Delete and reset' }).click();
  await expect(sheet.getByText('Sample data restored.')).toBeVisible();
  await expect(read).toBeChecked();
  await expect(sheet.getByText('Agent read turned off')).toBeHidden();
});

test('a saved copy brings everything back, and a restore can be undone', async ({ page }) => {
  let sheet = await openCore(page);
  await expect(sheet.getByText('None saved yet')).toBeVisible();
  const saving = page.waitForEvent('download');
  await sheet.getByRole('button', { name: 'Save a copy', exact: true }).click();
  const copy = await saving;
  expect(copy.suggestedFilename()).toMatch(/^memoria-copy-\d{4}-\d{2}-\d{2}\.json$/);
  await expect(sheet.getByText('Copy saved.')).toBeVisible();
  await expect(sheet.getByText('Today', { exact: true })).toBeVisible();

  const read = sheet.getByRole('switch', { name: 'Agent Read' });
  await read.click();
  await expect(read).not.toBeChecked();

  const chooser = page.waitForEvent('filechooser');
  await sheet.getByRole('button', { name: 'Restore a copy' }).click();
  await (await chooser).setFiles(await copy.path());
  await expect(sheet.getByText(/^This copy has \d+ notes/)).toBeVisible();
  await expect(read).not.toBeChecked();
  await sheet.getByRole('button', { name: 'Restore this copy' }).click();
  await expect(sheet.getByText('Copy restored.')).toBeVisible();
  await expect(read).toBeChecked();
  await sheet.getByRole('button', { name: 'Undo the restore' }).click();
  await expect(read).not.toBeChecked();

  await page.reload();
  sheet = dialog(page);
  await expect(sheet.getByRole('switch', { name: 'Agent Read' })).not.toBeChecked();
});

test('a file that is not a copy changes nothing, and notes leave as files', async ({ page }) => {
  const sheet = await openCore(page);
  const chooser = page.waitForEvent('filechooser');
  await sheet.getByRole('button', { name: 'Restore a copy' }).click();
  await (await chooser).setFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
  await expect(sheet.getByText('That file is not a Memoria backup.')).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Restore this copy' })).toHaveCount(0);

  const saving = page.waitForEvent('download');
  await sheet.getByRole('button', { name: 'Save notes as files' }).click();
  expect((await saving).suggestedFilename()).toMatch(/^memoria-notes-.*\.zip$/);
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
    // The reset button itself is gone once the question is up, so it is checked first.
    await page.waitForTimeout(300);
    await checkAccessibility(page);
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
