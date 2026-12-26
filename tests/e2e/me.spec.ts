// The profile at #/me. The nickname, birthday and lines here are made up.
import type { Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, heading, openApp, readSaved, test } from './support';

const checkAll = async (page: Page) => {
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
};
const life = (page: Page) => page.getByRole('region', { name: 'Life' });
const sheetOf = (page: Page) => page.getByRole('dialog', { name: 'Edit profile' });
const color = (page: Page, name: string) => page.getByRole('group', { name: 'Color' }).getByRole('radio', { name, exact: true });

/** The stage has its 3D canvas. Software drawing can take a while. */
const drawn = (page: Page) => expect(page.locator('.avatar-stage[data-ready] canvas')).toHaveCount(1, { timeout: 20_000 });

/** Counts the draw calls of every WebGL canvas, in window.draws. */
const countDraws = (page: Page) =>
  page.addInitScript(() => {
    const spy = window as unknown as { draws: number };
    spy.draws = 0;
    const gl = WebGL2RenderingContext.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
    for (const name of ['drawArrays', 'drawElements']) {
      const real = gl[name]!;
      gl[name] = function (this: unknown, ...args: unknown[]) {
        spy.draws += 1;
        return real.apply(this, args);
      };
    }
  });
const draws = (page: Page) => page.evaluate(() => (window as unknown as { draws: number }).draws);

test('the profile opens from Home, asks for a birthday and shows no number without one', async ({ page }) => {
  await openApp(page);
  await page.getByRole('link', { name: 'Profile', exact: true }).click();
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

test('a look is picked by keyboard and kept, with nothing else saved', async ({ page }) => {
  await openApp(page, '/#/me/look');
  await color(page, 'Violet').focus();
  await page.keyboard.press('ArrowRight');
  await expect(color(page, 'Ember')).toBeChecked();
  await page.getByRole('radio', { name: 'Hoodie' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'T-shirt' })).toBeChecked();

  await expect.poll(async () => (await readSaved(page, 'settings')).map((r) => (r.v as { me?: unknown }).me)[0]).toEqual({ look: { outfit: 'tee', skin: '3', hair: 'black', cloth: 'ember' } });
  await page.reload();
  await expect(color(page, 'Ember')).toBeChecked();
  await expect(page.getByRole('radio', { name: 'T-shirt' })).toBeChecked();
});

test('without WebGL the still picture stands in on Home and the profile', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === 'webgl2' ? null : (real as (...args: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof real;
  });
  for (const path of ['/#/', '/#/me']) {
    await openApp(page, path);
    await page.waitForLoadState('networkidle');
    const still = page.locator('.avatar-stage img');
    await expect(still).toBeVisible();
    expect(await still.evaluate((img: HTMLImageElement) => img.decode().then(() => img.naturalHeight))).toBeGreaterThan(300);
    await expect(page.locator('.avatar-stage canvas')).toHaveCount(0);
  }
  await checkAll(page);
});

test('under reduced motion the stage is drawn still', async ({ page }) => {
  await countDraws(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page);
  await drawn(page);
  await page.waitForTimeout(800);
  const before = await draws(page);
  expect(before).toBeGreaterThan(0);
  await page.waitForTimeout(800);
  expect(await draws(page)).toBe(before);
});

test('with motion allowed the stage moves', async ({ page }) => {
  await countDraws(page);
  await openApp(page);
  await drawn(page);
  const before = await draws(page);
  await expect.poll(() => draws(page)).toBeGreaterThan(before);
});
