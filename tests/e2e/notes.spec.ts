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
    (window as unknown as { micStream: MediaStream }).micStream = out.stream;
    return out.stream;
  };
};

/** Counts requests for the microphone, and refuses each one. */
const countingMicrophone = () => {
  const spy = window as unknown as { micAsks: number };
  spy.micAsks = 0;
  navigator.mediaDevices.getUserMedia = async () => {
    spy.micAsks += 1;
    throw new DOMException('no', 'NotAllowedError');
  };
};
const micAsks = (page: Page) => page.evaluate(() => (window as unknown as { micAsks: number }).micAsks);
const go = (page: Page, hash: string) => page.evaluate((to) => { location.hash = to; }, hash);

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
  await expect(entries.first()).toContainText('na-gets ko na');
  await page.getByText('Derived', { exact: true }).click();
  await expect(entries.first()).toContainText('I finally understood');
  await expect(entries.first()).toContainText('did not transcribe');
  // A machine-made version is labelled as such and never passes for the person's words.
  await expect(page.getByRole('region', { name: 'Derived version' })).toContainText('not your words');
  await expect(page.getByRole('region', { name: 'Captured words' })).toHaveCount(0);
  await check(page);
  await page.getByText('Own words', { exact: true }).click();
  const original = await entries.first().innerText();

  const box = page.getByRole('textbox', { name: 'Add a thought' });
  await box.fill('Do two more problems #cele');
  await page.getByRole('button', { name: 'Add thought' }).click();
  await expect(entries).toHaveCount(2);
  await expect(entries.nth(1)).toContainText('Do two more problems');
  await expect(page.getByRole('heading', { name: 'Added thoughts' })).toBeVisible();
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
  const hero = page.getByRole('region', { name: 'Capture' });
  await expect(hero).toContainText('10 notes');
  await expect(hero).toContainText('Newest');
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

test('a note’s marks open what they name, and a person’s opens their profile', async ({ page }) => {
  await openApp(page, '/#/notes');
  const marks = page.getByRole('list', { name: 'Tags, people and links' });
  await page.getByRole('link', { name: /Price sheet/ }).click();
  await expect(marks).toContainText('#kawing');
  await expect(marks).toContainText('Price sheet');
  await expect(marks.getByRole('link', { name: 'Price sheet' })).toHaveAttribute('href', '#/notes/topic/topic-price-sheet');
  await expect(marks.getByRole('link', { name: '#kawing' })).toHaveAttribute('href', '#/notes/topic/tag%3Akawing');
  await page.getByRole('link', { name: 'All notes' }).click();

  await page.getByRole('link', { name: /tempo kahapon/ }).click();
  const words = page.getByRole('region', { name: 'Captured words' }).locator('.notes-text');
  // Never wider than a comfortable line, and no sideways scrolling on the narrowest phone.
  expect((await words.boundingBox())!.width).toBeLessThanOrEqual(672);
  await check(page);
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: size.height });
  await checkNoOverflow(page);
  await page.setViewportSize(size);
  await marks.getByRole('link', { name: '@eli (Eli Fixture)' }).click();
  await expect(page).toHaveURL(/#\/network\/person\/eli$/);
  await expect(sheet(page, 'Eli Fixture')).toBeVisible();
});

test('the voice link opens capture ready to record, without asking for the microphone', async ({ page }) => {
  await page.addInitScript(countingMicrophone);
  await openApp(page, '/#/notes/voice');
  const dialog = sheet(page, 'Voice note');
  const record = dialog.getByRole('button', { name: 'Start recording' });
  await expect(record).toBeFocused();
  await expect(dialog.getByRole('status').first()).toHaveText('Ready to record.');
  await expect(page.getByRole('heading', { name: 'Note not found' })).toHaveCount(0);
  await settle(page);
  await check(page);
  expect(await micAsks(page)).toBe(0);

  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('status').first()).toContainText('denied. Nothing was recorded');
  expect(await micAsks(page)).toBe(1);
  await dialog.getByRole('button', { name: 'Write a text note instead' }).click();
  await expect(sheet(page, 'New note')).toBeVisible();
  await expect(page).toHaveURL(/#\/notes$/);
});

test('the voice link works with the app already open, and closing it leaves the notes list', async ({ page }) => {
  await page.addInitScript(countingMicrophone);
  await openApp(page, '/#/pulse');
  const dialog = sheet(page, 'Voice note');
  const record = dialog.getByRole('button', { name: 'Start recording' });
  // From another screen, then from the notes list itself.
  for (const from of ['#/pulse', '#/notes']) {
    await go(page, from);
    await expect(heading(page, from === '#/pulse' ? 'Pulse' : 'Notes')).toBeVisible();
    await go(page, '#/notes/voice');
    await expect(record).toBeFocused();
    if (from === '#/pulse') await page.keyboard.press('Escape');
    else await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/#\/notes$/);
  }
  // The voice entry was replaced, so Back does not reopen it.
  await page.goBack();
  await expect(page).toHaveURL(/#\/notes$/);
  await expect(dialog).toBeHidden();
  expect(await micAsks(page)).toBe(0);
});

test('the voice link wins over an open text note, which keeps its words', async ({ page }) => {
  await page.addInitScript(countingMicrophone);
  await openApp(page, '/#/notes');
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  await sheet(page, 'New note').getByLabel('Note').fill('half a thought');
  await go(page, '#/notes/voice');
  await expect(sheet(page, 'Voice note').getByRole('button', { name: 'Start recording' })).toBeFocused();
  await expect(sheet(page, 'New note')).toHaveCount(0);

  await page.goBack();
  await expect(page).toHaveURL(/#\/notes$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  await expect(sheet(page, 'New note').getByLabel('Note')).toHaveValue('half a thought');
  expect(await micAsks(page)).toBe(0);
});

test('a discarded recording saves nothing, keeps the typed words and lets the microphone go', async ({ page }) => {
  await page.addInitScript(fakeMicrophone);
  await openApp(page, '/#/notes/voice');
  const dialog = sheet(page, 'Voice note');
  const start = dialog.getByRole('button', { name: 'Start recording' });
  const discard = dialog.getByRole('button', { name: 'Discard recording' });
  const words = dialog.getByRole('textbox', { name: 'What you said' });
  const hero = page.locator('.notes-hero');
  const released = () => page.evaluate(() => (window as unknown as { micStream: MediaStream }).micStream.getTracks().every((t) => t.readyState === 'ended'));
  const record = async () => {
    await start.click();
    await expect(dialog.getByRole('timer')).toHaveText('0:01');
    await dialog.getByRole('button', { name: 'Stop recording' }).click();
  };

  await record();
  await words.fill('Buy more sand');
  await dialog.getByRole('button', { name: 'Record again' }).click();
  await settle(page);
  await check(page);
  await discard.click();
  await expect(dialog.getByRole('status').first()).toHaveText('Ready to record.');
  await expect(start).toBeFocused();
  await expect(dialog.getByLabel('Your recording')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Save voice note' })).toHaveCount(0);
  expect(await released()).toBe(true);
  await expect(hero).toContainText('10 notes');

  await record();
  await expect(words).toHaveValue('Buy more sand');
  await dialog.getByRole('button', { name: 'Save voice note' }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/#\/notes$/);
  await expect(page.getByText('Note added.')).toBeVisible();
  await expect(hero).toContainText('11 notes');
  await expect(page.getByRole('link', { name: /Buy more sand/ })).toContainText(/Voice 0:0\d/);

  // Closing the sheet while it is still recording lets the microphone go too.
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  await start.click();
  await expect(dialog.getByRole('timer')).toHaveText('0:01');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect.poll(released).toBe(true);
  await expect(hero).toContainText('11 notes');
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
