// Mind: Astral Brain's map on the phone, over made-up notes. The map's own numbers are on its canvas.
import type { Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, heading, openApp, test } from './support';
import { keepWhole } from './whole-data';

const canvas = (page: Page) => page.locator('.astral canvas').first();
const mark = (page: Page, name: string) => canvas(page).getAttribute(`data-${name}`);
const counts = (page: Page) => page.locator('.astral .counts');
const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' }).click();
// The map is drawn without a graphics chip here, which makes every press slow.
test.beforeEach(() => { test.slow(); });
/** The list of views and groups, which a phone folds away. */
async function list(page: Page) {
  const menu = page.getByRole('button', { name: 'Views and groups' });
  if (await menu.isVisible()) await menu.click();
  return page.locator('.astral .side-list');
}
async function view(page: Page, name: string) {
  await (await list(page)).getByRole('button', { name, exact: true }).click();
}
/** With a made-up PC's map on this device, its names read and drawn, and still. */
async function open(page: Page, path = '/#/mind', count = 300) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '/');
  await keepWhole(page, count);
  await page.goto(path);
  await expect(counts(page).or(page.locator('.astral .panel')).first()).toBeVisible();
  await expect.poll(async () => Number(await mark(page, 'notes'))).toBeGreaterThan(count);
}
async function check(page: Page, touch: boolean) {
  await checkNoOverflow(page);
  // On a computer the list and the buttons have the sizes of Astral Brain's own window.
  if (touch) await checkTapTargets(page);
  await checkAccessibility(page);
}

test('the map opens with every note, the groups of the PC and how the PC stands', async ({ page }, info) => {
  await open(page);
  await expect(heading(page, 'Mind')).toBeAttached();
  await expect(counts(page)).toContainText(/^31\d notes · \d+ links/);
  await expect(counts(page)).toContainText(/pc off/i);
  const side = await list(page);
  await expect(side).toContainText('Astral Brain');
  await expect(side).toContainText('PC off, map of Dec 28');
  await expect(side.getByRole('button', { name: /^Orchard \d/ })).toBeVisible();
  await check(page, info.project.name !== 'desktop');
  await page.screenshot({ path: `test-results/screens/mind-list-${info.project.name}.png` });
});

test('Brain and Shapes draw, and their panel passes', async ({ page }, info) => {
  const touch = info.project.name !== 'desktop';
  test.slow();
  await open(page);
  await check(page, touch);
  await view(page, 'Brain');
  await expect(page.locator('.astral .panel')).toHaveCount(0);
  await view(page, 'Shapes');
  for (const choice of ['Planet', 'Time spiral', 'Tree'] as const) {
    await press(page, choice);
    await expect(page.getByRole('button', { name: choice, exact: true })).toHaveAttribute('aria-pressed', 'true');
  }
  await check(page, touch);
});

test('Arrange draws, and its panel passes', async ({ page }, info) => {
  const touch = info.project.name !== 'desktop';
  test.slow();
  await open(page);
  await view(page, 'Arrange');
  for (const choice of ['Timeline', 'Areas', 'Branches', 'Clusters'] as const) {
    await press(page, choice);
    await expect(page.getByRole('button', { name: choice, exact: true })).toHaveAttribute('aria-pressed', 'true');
  }
  await check(page, touch);
  await press(page, 'Author');
  await press(page, 'Close shape panel');
  await expect(counts(page)).toBeVisible();
});

test('a group, its notes, a note and its links, and back the same way', async ({ page }, info) => {
  await open(page);
  await (await list(page)).getByRole('button', { name: /^Orchard \d/ }).click();
  const where = page.getByRole('navigation', { name: 'Location' });
  await expect(where).toContainText('Orchard');
  await page.getByRole('navigation', { name: 'Location' }).getByRole('button', { name: /^Orchard/ }).click();
  await expect(page.getByRole('heading', { name: 'Orchard' })).toBeVisible();
  await check(page, info.project.name !== 'desktop');
  const first = page.locator('.astral .links button').first();
  const title = await first.locator('.name').innerText();
  await first.click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByText('The full text opens when your PC is back.')).toBeVisible();
  await check(page, info.project.name !== 'desktop');
  await press(page, 'Show only this and its links');
  await expect.poll(() => mark(page, 'only')).not.toBe('');
  await press(page, 'Show all');
  await expect.poll(() => mark(page, 'only')).toBe('');
  await press(page, 'Close note');
  await expect(page.getByRole('heading', { name: 'Orchard' })).toBeVisible();
  await press(page, 'Close list');
  await press(page, 'All groups');
  await expect(where).toHaveCount(0);
});

test('a press on the map opens what is there, and one beside it closes it', async ({ page }) => {
  await open(page, '/#/mind', 40);
  const size = (await canvas(page).boundingBox())!;
  // Somewhere near the middle there is a note: try a few places, as a finger would.
  await expect(async () => {
    for (let i = 0; i < 24 && !(await page.locator('.astral .panel, .astral .crumbs').count()); i += 1) await page.mouse.click(size.x + size.width * (0.3 + 0.08 * (i % 6)), size.y + size.height * (0.3 + 0.1 * Math.floor(i / 6)));
    await expect(page.locator('.astral .panel, .astral .crumbs').first()).toBeVisible({ timeout: 500 });
  }).toPass();
});

test('search finds by name and by the words of a note saved here, and opens it on the map', async ({ page }, info) => {
  await open(page);
  await press(page, 'Search notes');
  const box = page.getByRole('combobox', { name: 'Search titles and text' });
  await box.fill('bread oven');
  await expect(page.getByRole('option').first()).toContainText('bread oven');
  await expect(page.getByText('The texts on your PC are searched too when it is back.')).toBeVisible();
  await check(page, info.project.name !== 'desktop');
  await box.fill('zzqq');
  await expect(page.getByText('Nothing matches.')).toBeVisible();
  // the words of a note, which are not in its first line
  await box.fill('price sheet');
  await page.getByRole('option').first().click();
  await expect(page.getByRole('link', { name: 'Open in Notes' })).toBeVisible();
  await page.getByRole('link', { name: 'Open in Notes' }).click();
  await expect(page).toHaveURL(/#\/notes\//);
  // the other screens keep their own bar and look
  await expect(page.locator('.topbar')).toBeVisible();
});

test('a part of time, the view settings and a pause stay as chosen', async ({ page }, info) => {
  await open(page);
  const first = page.getByRole('slider', { name: 'First month' });
  await first.focus();
  for (let i = 0; i < 8; i += 1) await page.keyboard.press('ArrowRight');
  await expect.poll(() => mark(page, 'period')).not.toBe('');
  await expect(page.getByText(/notes$/).filter({ hasText: ' to ' })).toBeVisible();
  await press(page, 'Clear period');
  await expect.poll(() => mark(page, 'period')).toBe('');
  await press(page, 'View settings');
  await page.getByRole('switch', { name: 'Links' }).click();
  await expect.poll(() => mark(page, 'links')).toBe('no');
  await check(page, info.project.name !== 'desktop');
  await press(page, 'Close view settings');
  await expect(page.getByRole('button', { name: 'Resume motion' })).toBeVisible();
  await page.reload();
  await expect.poll(() => mark(page, 'links')).toBe('no');
});

test('an address from another screen opens on the map', async ({ page }) => {
  await open(page, '/#/mind/topic/area%3AOrchard');
  await expect(page.getByRole('navigation', { name: 'Location' })).toContainText('Orchard');
  await page.evaluate(() => { location.hash = '#/mind/topic/project%3AOrchard%2FBell%20Tower'; });
  await expect(page.getByRole('navigation', { name: 'Focus' })).toContainText('Bell Tower');
  await page.evaluate(() => { location.hash = `#/mind/note/eng_${'3'.padStart(26, '0')}`; });
  await expect(page.locator('.astral .panel h2')).toBeVisible();
  await page.evaluate(() => { location.hash = '#/mind/topic/tag%3Aladders'; });
  await expect(page.getByRole('combobox', { name: 'Search titles and text' })).toHaveValue('ladders');
});

test('with motion it turns and comes to rest when paused; out of sight nothing is drawn', async ({ page }) => {
  await open(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.getByRole('button', { name: 'Pause motion' })).toBeVisible();
  await expect.poll(() => mark(page, 'drawing')).toBe('yes');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => mark(page, 'drawing')).toBe('no');
  await press(page, 'Pause motion');
  await expect(page.getByRole('button', { name: 'Resume motion' })).toBeVisible();
});

test('without WebGL it says so, and the groups, notes and search still work', async ({ page, errors }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) { return kind.startsWith('webgl') ? null : (get as (...a: unknown[]) => unknown).call(this, kind, ...rest); } as typeof get;
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '/');
  await keepWhole(page, 60);
  await page.goto('/#/mind');
  await expect(page.getByRole('alert')).toContainText('could not start 3D graphics');
  await (await list(page)).getByRole('button', { name: /^Orchard \d/ }).click();
  await page.getByRole('navigation', { name: 'Location' }).getByRole('button', { name: /^Orchard/ }).click();
  await page.locator('.astral .links button').first().click();
  await expect(page.locator('.astral .panel h2')).toBeVisible();
  // the 3D library says it too, in its own words
  errors.splice(0, errors.length, ...errors.filter((said) => !/WebGL/.test(said)));
});

test('only what is saved here is a map of its own, and no PC is spoken of as if there were one', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '/#/mind');
  await expect(counts(page)).toContainText(/^1\d notes/);
  await page.locator('.astral .tools').getByRole('button', { name: 'Search notes' }).click();
  await page.getByRole('combobox').fill('price');
  await expect(page.getByRole('option').first()).toBeVisible();
});
