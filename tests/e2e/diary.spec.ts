// Notes as a diary, over the made-up sample: the closed book, the pages and the ways to turn them.
import type { Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, heading, openApp, readSaved, test } from './support';

const book = (page: Page) => page.locator('.diary-book');
const at = (page: Page) => book(page).getAttribute('data-page');
const settled = (page: Page) => expect(page.locator('.diary-book:not([data-turning])')).toBeVisible();
async function check(page: Page) {
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
}
async function openDiary(page: Page) {
  await openApp(page, '/#/notes/diary');
  await expect(book(page)).toBeVisible();
}
/** Pulls the page horizontally across the book (left-to-right or right-to-left), and holds it there. */
async function pull(page: Page, from: number, to: number) {
  const box = (await book(page).boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * from, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * to, y, { steps: 12 });
}

for (const theme of ['dark', 'light'] as const) {
  test(`the closed book and the open page pass in ${theme}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
    await openApp(page, '/#/notes');
    await expect(heading(page, 'Notes')).toBeAttached();
    await check(page);
    await page.locator('.diary-closed').click();
    await expect(page).toHaveURL(/#\/notes\/diary$/);
    await expect(book(page)).toBeVisible();
    await check(page);
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: 320, height: size.height });
    await expect(book(page)).toBeVisible();
    await expect.poll(async () => (await book(page).boundingBox())?.width ?? 999).toBeLessThanOrEqual(300);
    await checkNoOverflow(page);
  });
}

test('a page turns under the finger, can be let go midway, and goes both ways', async ({ page }) => {
  await openDiary(page);
  const last = await at(page);
  // Down brings the day before.
  await pull(page, 0.2, 0.85);
  await expect(page.locator('.diary-leaf')).toBeAttached();
  // Verify left-to-right horizontal book-style rotateY leaf turn.
  const transform = await page.locator('.diary-leaf').evaluate((el) => (el as HTMLElement).style.transform);
  expect(transform).toContain('rotateY(');
  await page.mouse.up();
  await settled(page);
  const before = await at(page);
  expect(before! < last!).toBe(true);
  // Let go early, it falls back.
  await pull(page, 0.9, 0.78);
  await page.waitForTimeout(150);
  await page.mouse.up();
  await settled(page);
  expect(await at(page)).toBe(before);
  await pull(page, 0.9, 0.2);
  await page.mouse.up();
  await settled(page);
  expect(await at(page)).toBe(last);
  // A pull opens nothing.
  await expect(page).toHaveURL(/#\/notes\/diary$/);
});

test('buttons, keys and the week turn pages too, and quick presses lose none', async ({ page }) => {
  await openDiary(page);
  const last = await at(page);
  await page.getByRole('button', { name: 'Earlier page' }).click();
  await settled(page);
  const before = await at(page);
  await page.getByRole('button', { name: 'Later page' }).click();
  await settled(page);
  expect(await at(page)).toBe(last);
  await book(page).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowUp');
  await settled(page);
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowDown');
  await settled(page);
  expect(await at(page)).toBe(before);
  await page.keyboard.press('Home');
  await settled(page);
  await expect(page.getByRole('button', { name: 'Earlier page' })).toBeDisabled();
  await page.keyboard.press('End');
  await settled(page);
  expect(await at(page)).toBe(last);
});

test('with less movement asked for, the next page is simply there', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openDiary(page);
  const last = await at(page);
  await page.getByRole('button', { name: 'Earlier page' }).click();
  await expect(page.locator('.diary-leaf')).toHaveCount(0);
  expect(await at(page)).not.toBe(last);
});

test('what is typed goes on today’s page, and Undo takes it off again', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '/#/notes');
  await page.getByRole('button', { name: 'Type' }).click();
  const dialog = page.getByRole('dialog', { name: 'New note' });
  await dialog.getByRole('textbox', { name: 'Note' }).fill('Written on a made-up evening');
  await dialog.getByRole('button', { name: 'Save note' }).click();
  await expect(page).toHaveURL(/#\/notes\/diary$/);
  await expect(book(page)).toContainText('Written on a made-up evening');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(book(page)).not.toContainText('Written on a made-up evening');
});

test('an entry opens its note, Back finds the same page, and reading changes nothing', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openDiary(page);
  const saved = JSON.stringify(await readSaved(page, 'notes'));
  await page.getByRole('button', { name: 'Earlier page' }).click();
  await page.getByRole('button', { name: 'Earlier page' }).click();
  const here = await at(page);
  await book(page).getByRole('link').first().click();
  await expect(page.locator('.notes-words').first()).toBeVisible();
  await page.goBack();
  await expect(book(page)).toBeVisible();
  expect(await at(page)).toBe(here);
  await book(page).getByRole('link').first().click();
  await page.locator('main').getByRole('link', { name: 'Diary', exact: true }).click();
  await expect(book(page)).toBeVisible();
  expect(await at(page)).toBe(here);
  expect(JSON.stringify(await readSaved(page, 'notes'))).toBe(saved);
});

test('a day has an address of its own, and Back from a note still finds the page that was turned to', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openDiary(page);
  await page.getByRole('button', { name: 'Earlier page' }).click();
  const day = (await at(page))!.split('/')[0]!;
  await openApp(page, `/#/notes/diary/${day}`);
  await expect(book(page)).toHaveAttribute('data-page', `${day}/0`);
  await page.getByRole('button', { name: 'Earlier page' }).click();
  const here = (await at(page))!;
  expect(here).not.toBe(`${day}/0`);
  await book(page).getByRole('link').first().click();
  await expect(page.locator('.notes-words').first()).toBeVisible();
  await page.goBack();
  await expect(book(page)).toHaveAttribute('data-page', here);
});

test('search from the diary looks through every note, and every way to browse is one press away', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openDiary(page);
  const box = page.getByRole('searchbox', { name: 'Search notes' });
  await box.fill('diagram column');
  await expect(page.locator('a.row[href^="#/notes/"]')).toHaveCount(1);
  await expect(book(page)).toBeHidden();
  await check(page);
  await box.fill('');
  await expect(book(page)).toBeVisible();
  const bar = page.getByRole('navigation', { name: 'Notes', exact: true });
  for (const [name, hash] of [['All', 'all'], ['Topics', 'topics'], ['People', 'people'], ['Dates', 'dates']] as const) {
    await bar.getByRole('link', { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`#/notes/${hash}$`));
    await expect(heading(page, 'Notes')).toBeVisible();
  }
  // Diary in the bar closes the book.
  await bar.getByRole('link', { name: 'Diary', exact: true }).click();
  await expect(page.locator('.diary-closed')).toBeVisible();
});
