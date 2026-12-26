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
  await page.reload();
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

test('an unsent note survives a reload, is the same in the add sheet, and is gone once saved', async ({ page }) => {
  await openApp(page, '/#/notes');
  await page.getByRole('button', { name: 'New note' }).click();
  await sheet(page, 'New note').getByRole('textbox', { name: 'Note' }).fill('Ask about the formwork');
  // As when the phone closes the app in the background.
  await page.reload();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const add = sheet(page, 'Add');
  await expect(add.getByLabel('Note')).toHaveValue('Ask about the formwork');
  await add.getByRole('button', { name: 'Save note' }).click();
  await expect(add).toBeHidden();
  await expect(page.getByRole('link', { name: /formwork/ })).toHaveCount(1);
  await page.reload();
  await page.getByRole('button', { name: 'New note' }).click();
  await expect(sheet(page, 'New note').getByRole('textbox', { name: 'Note' })).toHaveValue('');
  expect(await page.evaluate(() => localStorage.getItem('memoria:drafts'))).toBeNull();
});

test('search takes words in any order and says when they are not the person’s own', async ({ page }) => {
  await openApp(page, '/#/notes');
  const box = page.getByRole('searchbox', { name: 'Search notes' });
  const rows = page.locator('a.row[href^="#/notes/"]');
  await box.fill('diagram column');
  await expect(rows).toHaveCount(1);
  await expect(rows).not.toContainText('derived');
  await box.fill('understood');
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Only in the derived version');
  await box.fill('aggregate');
  await expect(rows).toContainText('Found in an added thought');
  await check(page);
});

test('a note shows what it shares with others, and nothing when it shares nothing', async ({ page }) => {
  await openApp(page, '/#/notes');
  await page.getByRole('link', { name: /column interaction/ }).click();
  const related = page.getByRole('region', { name: 'Related notes' });
  await expect(related.getByRole('link')).toHaveCount(1);
  await expect(related).toContainText('Shares #cele');
  await check(page);
  await related.getByRole('link').click();
  await expect(page.locator('.notes-entry').first()).toContainText('Study plan');
  await page.getByRole('link', { name: 'All notes' }).click();
  await page.getByRole('link', { name: /one screen for open loops/ }).click();
  await expect(page.locator('.notes-entry')).toHaveCount(1);
  await expect(related).toHaveCount(0);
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
