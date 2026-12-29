// The profile at #/me. The nickname, birthday and lines here are made up.
import type { Page } from '@playwright/test';
import { checkAccessibility, checkFigures, checkNoOverflow, checkTapTargets, expect, heading, openApp, readSaved, test, writeSaved } from './support';

const checkAll = async (page: Page) => {
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
};
const life = (page: Page) => page.getByRole('region', { name: 'Life' });
const sheetOf = (page: Page) => page.getByRole('dialog', { name: 'Edit profile' });

test('the profile opens from Home, asks for a birthday and shows no number without one', async ({ page }) => {
  await openApp(page);
  await page.getByRole('link', { name: /, your profile$/ }).click();
  await expect(page).toHaveURL(/#\/me$/);
  await expect(page).toHaveTitle('Profile · Memoria');
  await expect(heading(page, 'Me')).toBeVisible();
  await expect(life(page)).toContainText('Add your birthday to start your life bar.');
  await expect(life(page).getByRole('button', { name: 'Add birthday' })).toBeVisible();
  await expect(life(page)).not.toContainText(/\d/);
  await expect(page.getByRole('meter', { name: 'Life lived' })).toHaveCount(0);
  await checkAll(page);
});

test('the nickname, line and birthday are saved and kept, and the life bar follows', async ({ page }) => {
  // Twenty-two years to the day.
  await page.clock.setFixedTime(new Date(2026, 2, 14, 12));
  await openApp(page, '/#/me');
  await life(page).getByRole('button', { name: 'Add birthday' }).click();
  const sheet = sheetOf(page);
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(500);
  await checkAll(page);
  await sheet.getByLabel('Nickname').fill('Kit');
  await sheet.getByLabel('One line about you').fill('Builds small things');
  await sheet.getByLabel('Birthday').fill('2004-03-14');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();

  const bar = page.getByRole('meter', { name: 'Life lived' });
  const kept = async () => {
    await expect(heading(page, 'Kit')).toBeVisible();
    await expect(page.getByText('Builds small things')).toBeVisible();
    // 22 of 67 years.
    await expect(bar).toHaveAttribute('aria-valuenow', '32.8');
    await expect(life(page)).toContainText('32.8%');
    await expect(life(page)).toContainText('22 years in');
  };
  await kept();
  await page.reload();
  await kept();
  await checkAll(page);

  await page.goto('/#/');
  await expect(page.getByRole('link', { name: 'Kit , your profile' }).or(page.getByRole('link', { name: 'Kit, your profile' }))).toBeVisible();
});

test('Home shows a pose and the profile the still figure, in the theme on screen, with no 3D', async ({ page }) => {
  // A Wednesday noon: the sample plans Upper B and BJJ.
  await page.clock.setFixedTime(new Date(2026, 2, 11, 12));
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme });
    // Home shows the next workout's first exercise in its pose.
    await openApp(page, '/#/');
    await expect(page.getByRole('img', { name: 'Figure holding a bar overhead. Works shoulders.' })).toBeVisible();
    const pose = page.locator('main .figure img');
    await expect(pose).toHaveAttribute('src', new RegExp(`/assets/${theme}-press`));
    await expect.poll(() => pose.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth === 1200)).toBe(true);
    await expect(page.locator('canvas')).toHaveCount(0);
    await openApp(page, '/#/me');
    await expect(page.getByRole('img', { name: /^Body figure\. Worked in the last 7 days: .*back.*\./ })).toBeVisible();
    await checkFigures(page, 1);
    for (const src of await page.locator('.figure img').evaluateAll((images) => images.map((img) => img.getAttribute('src')))) expect(src).toContain(`/assets/${theme}-front-`);
    await expect(page.locator('.figure img[data-part="back"]')).toHaveCount(1);
    await expect(page.locator('canvas')).toHaveCount(0);
  }
  await checkAll(page);
});

test('the profile figure turns, with labels that carry the sets of the last seven days', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 2, 11, 12));
  await openApp(page, '/#/me');
  const figure = page.locator('.figure');
  for (const side of ['front', 'back']) {
    await page.getByRole('radio', { name: new RegExp(side, 'i') }).click();
    await expect(figure.locator('img[data-part="figure"]')).toHaveAttribute('src', new RegExp(`-${side}-figure`));
    await expect(figure.locator('text').first()).toHaveText(/^[A-Z][a-z]+\d+(\.5)? sets?$/);
    expect(await figure.locator('text').count()).toBeLessThanOrEqual(3);
    expect((await figure.boundingBox())!.height).toBeGreaterThanOrEqual(420);
  }
  await checkAll(page);
});

test('a profile saved with a look from an earlier try still opens', async ({ page }) => {
  await openApp(page, '/#/me/look');
  const settings = (await readSaved(page, 'settings'))[0]!;
  await writeSaved(page, [{ ...settings, v: { ...(settings.v as object), me: { nickname: 'Kit', look: { outfit: 'tee', skin: '3', hair: 'black', cloth: 'ember' } } } }]);
  await page.reload();
  await expect(heading(page, 'Kit')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await checkAll(page);
});
