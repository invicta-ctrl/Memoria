import type { Page } from '@playwright/test';
import { createSeed } from '../fixtures/sample';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, openApp, test } from './support';

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Core' });

async function openCore(page: Page) {
  await openApp(page, '/#/?core');
  await expect(dialog(page)).toBeVisible();
  return dialog(page);
}

test('devices and storage that are saved say that nothing is connected, and no sample numbers pose as the PC’s', async ({ page }) => {
  const sheet = await openCore(page);
  for (const name of ['Primus', 'Omnitrix']) await expect(sheet.getByText(name, { exact: true })).toBeVisible();
  await expect(sheet.getByText('No device is connected.')).toBeVisible();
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
  await expect(sheet.getByText('Nothing can connect yet.', { exact: false })).toBeVisible();
  const read = sheet.getByRole('switch', { name: 'Agents may read' });
  const write = sheet.getByRole('switch', { name: 'Agents may change' });
  await expect(read).toBeChecked();
  await expect(write).not.toBeChecked();

  await read.click();
  await write.click();
  await expect(read).not.toBeChecked();
  await expect(write).toBeChecked();
  await expect(sheet.getByText('Agents may read: off')).toBeVisible();
  await expect(sheet.getByText('Agents may change: on')).toBeVisible();

  await page.reload();
  sheet = dialog(page);
  await expect(sheet.getByRole('switch', { name: 'Agents may read' })).not.toBeChecked();
  await expect(sheet.getByRole('switch', { name: 'Agents may change' })).toBeChecked();
});

test('one press anywhere on a switch row toggles it exactly once', async ({ page }) => {
  const sheet = await openCore(page);
  const read = sheet.getByRole('switch', { name: 'Agents may read' });
  const row = sheet.locator('.switch-row').filter({ has: page.getByRole('switch', { name: 'Agents may read' }) });
  await expect(read).toBeChecked();

  // The row's left edge, on neither the words nor the switch. A second toggle would log "turned on" too.
  const { height } = (await row.boundingBox())!;
  await row.click({ position: { x: 4, y: height / 2 } });
  await expect(sheet.getByText('Agents may read: off')).toHaveCount(1);
  await expect(sheet.getByText('Agents may read: on')).toHaveCount(0);
  await expect(read).not.toBeChecked();

  // The middle of the row.
  await row.click();
  await expect(sheet.getByText('Agents may read: on')).toHaveCount(1);
  await expect(sheet.getByText('Agents may read: off')).toHaveCount(1);
  await expect(read).toBeChecked();
});

test('only starting over wipes what is saved, and it asks for the passphrase first', async ({ page }) => {
  const sheet = await openCore(page);
  await expect(sheet.getByRole('button', { name: 'Save a copy', exact: true })).toBeVisible();
  const wipes = sheet.getByRole('button', { name: /reset|delete|erase|start (over|from scratch)/i });
  await expect(wipes).toHaveText(['Erase everything and start over']);
  await wipes.click();
  await sheet.getByRole('button', { name: 'Continue' }).click();
  await expect(sheet.getByText('Type your passphrase.')).toBeVisible();
  await sheet.getByRole('button', { name: 'Keep everything' }).click();
  await expect(sheet.getByLabel('Passphrase')).toHaveCount(0);
  await expect(sheet.getByText('Danger zone')).toHaveCount(0);
});

test('a copy from before the update says what a restore leaves out, and can be saved as a file', async ({ page }) => {
  const sheet = await openCore(page);
  const text = JSON.stringify({ version: 9, data: createSeed(new Date()) });
  const chooser = page.waitForEvent('filechooser');
  await sheet.getByRole('button', { name: 'Restore a copy' }).click();
  await (await chooser).setFiles({ name: 'before.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect(sheet.getByText('leaves out the old sample', { exact: false })).toBeVisible();
  await sheet.getByRole('button', { name: 'Restore this copy' }).click();
  await expect(sheet.getByText('Copy restored.')).toBeVisible();

  // What the restore replaced is kept, is whole and new, and leaves as a file.
  await sheet.getByRole('button', { name: /^Replaced copies/ }).click();
  await sheet.getByRole('button', { name: /^Before a restore/ }).click();
  await expect(sheet.getByText('leaves out the old sample', { exact: false })).toHaveCount(0);
  const saving = page.waitForEvent('download');
  await sheet.getByRole('button', { name: 'Save as a file' }).click();
  expect((await saving).suggestedFilename()).toMatch(/^memoria-kept-copy-\d{4}-\d{2}-\d{2}\.json$/);
});

test('a saved copy brings everything back, and a restore can be undone', async ({ page }) => {
  let sheet = await openCore(page);
  await expect(sheet.getByText('None saved yet')).toBeVisible();
  const saving = page.waitForEvent('download');
  await sheet.getByRole('button', { name: 'Save a copy', exact: true }).click();
  await sheet.getByRole('button', { name: 'Save without a lock' }).click();
  const copy = await saving;
  expect(copy.suggestedFilename()).toMatch(/^memoria-copy-\d{4}-\d{2}-\d{2}\.json$/);
  await expect(sheet.getByText('Copy saved.')).toBeVisible();
  await expect(sheet.getByText('Today', { exact: true })).toBeVisible();

  const read = sheet.getByRole('switch', { name: 'Agents may read' });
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
  await expect(sheet.getByText('What was here before is back. Sync is off on this device, and stays off until you turn it on.', { exact: true })).toBeVisible();
  await expect(read).not.toBeChecked();

  await page.reload();
  sheet = dialog(page);
  await expect(sheet.getByRole('switch', { name: 'Agents may read' })).not.toBeChecked();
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

    // A switch change adds the widest audit row.
    await sheet.getByRole('switch', { name: 'Agents may change' }).click();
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
