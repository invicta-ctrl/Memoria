import type { Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, heading, openApp, test } from './support';

async function check(page: Page) {
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
}

const sheet = (page: Page, name: string) => page.getByRole('dialog', { name });
/** Vaul's entrance has to finish before boxes and colors are measured. */
const settle = (page: Page) => page.waitForTimeout(600);

/** A real stream and a real MediaRecorder, without a real microphone. */
const fakeMicrophone = () => {
  navigator.mediaDevices.getUserMedia = async () => {
    const audio = new AudioContext();
    const out = audio.createMediaStreamDestination();
    const tone = audio.createOscillator();
    tone.connect(out);
    tone.start();
    await audio.resume();
    return out.stream;
  };
};

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('a note is captured with live parsing, found by search and tag, and kept after reload', async ({ page }) => {
  await openApp(page, '/#/notes');
  await page.getByRole('button', { name: 'New note' }).click();
  const dialog = sheet(page, 'New note');
  await expect(dialog.getByRole('textbox', { name: 'Note' })).toBeFocused();

  await dialog.getByRole('button', { name: 'Save note' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('The note is empty.');

  await dialog.getByRole('textbox', { name: 'Note' }).fill('Check [[Price sheet]] with @eli #errand');
  await expect(dialog.getByRole('list', { name: 'Tags' })).toHaveText('#errand');
  await expect(dialog.getByRole('list', { name: 'Links' })).toHaveText('Price sheet');
  await expect(dialog.getByRole('list', { name: 'People' })).toContainText('@eli');
  await settle(page);
  await check(page);

  // Closing by accident keeps the words.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'New note' }).click();
  await expect(dialog.getByRole('textbox', { name: 'Note' })).toHaveValue(/#errand/);

  await dialog.getByRole('button', { name: 'Save note' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Note added.')).toBeVisible();

  await page.getByLabel('Tag', { exact: true }).selectOption('errand');
  await expect(page.getByRole('heading', { name: '1 note', exact: true })).toBeVisible();
  await page.getByLabel('Tag', { exact: true }).selectOption('');
  await page.getByRole('searchbox', { name: 'Search notes' }).fill('no such words');
  await expect(page.getByRole('heading', { name: 'No matching notes' })).toBeVisible();
  await check(page);
  await page.getByRole('button', { name: 'Clear filters' }).click();

  await page.reload();
  await expect(page.getByRole('link', { name: /Price sheet/ }).first()).toBeVisible();
});

test('an unsent thought survives leaving the note and the region', async ({ page }) => {
  await openApp(page, '/#/notes');
  await page.getByRole('link', { name: /column interaction/ }).click();
  const box = page.getByRole('textbox', { name: 'Add a thought' });
  await box.fill('Half a thought');
  await page.getByRole('link', { name: 'All notes' }).click();
  await page.getByRole('link', { name: /column interaction/ }).click();
  await expect(box).toHaveValue('Half a thought');
  await page.evaluate(() => { location.hash = '#/pulse'; });
  await expect(heading(page, 'Pulse')).toBeVisible();
  await page.goBack();
  await expect(box).toHaveValue('Half a thought');
});

test('derived is shown only for samples, and added thoughts append to the timeline', async ({ page }) => {
  await openApp(page, '/#/notes');
  await page.getByRole('link', { name: /column interaction/ }).click();
  await expect(heading(page, 'Notes')).toBeVisible();
  const entries = page.locator('.notes-entry');
  await expect(entries).toHaveCount(1);
  await page.getByText('Derived', { exact: true }).click();
  await expect(entries.first()).toContainText('I finally understood');
  await expect(entries.first()).toContainText('did not transcribe');
  await page.getByText('Own words', { exact: true }).click();
  const original = await entries.first().innerText();

  const box = page.getByRole('textbox', { name: 'Add a thought' });
  await box.fill('Do two more problems #cele');
  await page.getByRole('button', { name: 'Add thought' }).click();
  await expect(entries).toHaveCount(2);
  await expect(entries.nth(1)).toContainText('Do two more problems');
  await expect(box).toHaveValue('');
  expect(await entries.first().innerText()).toBe(original);
  await check(page);

  await page.reload();
  await expect(entries).toHaveCount(2);
});

test('a note that does not exist says so under the region heading', async ({ page }) => {
  await openApp(page, '/#/notes/nothing-here');
  await expect(heading(page, 'Notes')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Note not found' })).toBeVisible();
  await check(page);
});

test('a recording is saved as typed words and a length, never as a transcript', async ({ page }) => {
  await page.addInitScript(fakeMicrophone);
  await openApp(page, '/#/notes');
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  const dialog = sheet(page, 'Voice note');
  await dialog.getByRole('button', { name: 'Start recording' }).click();
  await expect(dialog.getByRole('status').first()).toHaveText('Recording.');
  await expect(dialog.getByRole('timer')).toHaveText('0:01');
  await dialog.getByRole('button', { name: 'Stop recording' }).click();
  await expect(dialog.getByLabel('Your recording')).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: 'What you said' })).toHaveValue('');
  await settle(page);
  await check(page);

  await dialog.getByRole('textbox', { name: 'What you said' }).fill('Water the plants #home');
  // Closing discards the recording, not the typed words.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  await dialog.getByRole('button', { name: 'Start recording' }).click();
  await expect(dialog.getByRole('timer')).toHaveText('0:01');
  await dialog.getByRole('button', { name: 'Stop recording' }).click();
  await expect(dialog.getByRole('textbox', { name: 'What you said' })).toHaveValue('Water the plants #home');
  await dialog.getByRole('button', { name: 'Save voice note' }).click();
  await expect(dialog).toBeHidden();
  const row = page.getByRole('link', { name: /Water the plants/ });
  await expect(row).toContainText(/Voice 0:0\d/);
  await row.click();
  await expect(page.getByText('Derived', { exact: true })).toHaveCount(0);
});

test('a denied microphone says nothing was recorded and offers typing', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no', 'NotAllowedError'); };
  });
  await openApp(page, '/#/notes');
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  const dialog = sheet(page, 'Voice note');
  await dialog.getByRole('button', { name: 'Start recording' }).click();
  await expect(dialog.getByRole('status').first()).toContainText('denied. Nothing was recorded');
  await expect(dialog.getByRole('button', { name: 'Save voice note' })).toHaveCount(0);
  await settle(page);
  await check(page);
  await dialog.getByRole('button', { name: 'Write a text note instead' }).click();
  await expect(sheet(page, 'New note')).toBeVisible();
});

test('a browser that cannot record says so', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'MediaRecorder', { value: undefined }); });
  await openApp(page, '/#/notes');
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  const dialog = sheet(page, 'Voice note');
  await expect(dialog.getByRole('status').first()).toContainText('cannot record audio');
  await expect(dialog.getByRole('button', { name: 'Start recording' })).toHaveCount(0);
  await settle(page);
  await check(page);
});
