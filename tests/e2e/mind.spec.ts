import type { Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, heading, openApp, test } from './support';

const canvas = (page: Page) => page.locator('.mind-canvas');
const pick = (page: Page, group: string, name: string) => page.getByRole('radiogroup', { name: group }).getByText(name, { exact: true }).click();

async function checkScreen(page: Page) {
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
}

test('shows the node count, draws the field and lists every node', async ({ page }) => {
  await openApp(page, '/#/mind');
  await expect(heading(page, 'Mind')).toBeVisible();
  const total = Number(/^(\d+) nodes/.exec(await page.locator('.mind-total').innerText())![1]);
  expect(total).toBeGreaterThan(7);
  await expect(canvas(page)).toHaveAttribute('aria-label', new RegExp(`${total} nodes`));
  await expect(canvas(page).locator('canvas')).toHaveCount(1);
  // Dots answer to touch and mouse only, and the screen says where the keyboard goes instead.
  await expect(page.getByText('With a keyboard, use All nodes below.')).toBeVisible();

  const sections = page.locator('.mind-all details');
  for (const summary of await sections.locator('summary').all()) await summary.click();
  await expect(sections.locator('.row-item')).toHaveCount(total);
  await checkScreen(page);
});

test('pressing a person in a list opens their sheet', async ({ page }) => {
  await openApp(page, '/#/mind');
  const people = page.locator('.mind-all details').filter({ hasText: 'People' });
  await people.locator('summary').click();
  const row = people.locator('a.row[href^="#/network/person/"]').first();
  const name = await row.locator('.row-title').innerText();
  await row.click();
  await expect(page.getByRole('dialog', { name, exact: true })).toBeVisible();
});

test('pressing a tag deep in a list brings the search box and its matches into view', async ({ page }) => {
  await openApp(page, '/#/mind');
  for (const summary of await page.locator('.mind-all summary').all()) await summary.click();
  const tag = page.locator('.mind-all button.row').filter({ hasText: 'Tag ·' }).last();
  const label = await tag.locator('.row-title').innerText();
  await tag.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
  await tag.click();
  const box = page.getByRole('searchbox', { name: 'Search Mind' });
  await expect(box).toHaveValue(label);
  await expect(box).toBeFocused();
  await expect(box).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.mind-results .row-item').first()).toBeInViewport({ ratio: 1 });
});

test('a pillar shows one count in the clusters legend and in All nodes', async ({ page }) => {
  await openApp(page, '/#/mind');
  await pick(page, 'Shape', 'Pillar clusters');
  const legend = await page.getByRole('list', { name: 'Pillar clusters' }).getByRole('listitem').locator('.num').allInnerTexts();
  const all = await page.locator('.mind-all summary .mind-count').allInnerTexts();
  expect(all.map((text) => /^\d+/.exec(text)![0])).toEqual(legend);
});

test('every quality and both shapes draw one canvas', async ({ page }) => {
  await openApp(page, '/#/mind');
  for (const [name, tier] of [['2D', 'flat'], ['Full', 'full'], ['Light', 'light'], ['2D', 'flat']] as const) {
    await pick(page, 'Quality', name);
    await expect(canvas(page)).toHaveAttribute('data-tier', tier);
    await expect(canvas(page).locator('canvas')).toHaveCount(1);
  }
  await pick(page, 'Quality', 'Full');
  await pick(page, 'Shape', 'Pillar clusters');
  await expect(page.getByRole('list', { name: 'Pillar clusters' }).getByRole('listitem')).toHaveCount(6);
  await checkScreen(page);
});

test('without WebGL the 2D map is shown and says why', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === 'webgl2' ? null : (real as (...args: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof real;
  });
  await openApp(page, '/#/mind');
  await pick(page, 'Quality', 'Full');
  await expect(canvas(page)).toHaveAttribute('data-tier', 'flat');
  await expect(page.getByText('3D is not available here, so this is the 2D map.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Turn left' })).toHaveCount(0);
});

test('reduced motion offers no idle motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '/#/mind');
  await pick(page, 'Quality', 'Full');
  await expect(page.getByRole('button', { name: 'Turn left' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pause motion' })).toHaveCount(0);
});

test('search finds by title and tag, stays in view and opens the record', async ({ page }) => {
  await openApp(page, '/#/mind');
  const box = page.getByRole('searchbox', { name: 'Search Mind' });
  await box.fill('zzzz-nothing');
  await expect(page.getByRole('heading', { name: 'No matches' })).toBeVisible();
  await box.fill('#cele');
  await expect(page.getByRole('heading', { name: /^\d+ match(es)?$/ })).toBeVisible();
  await expect(page.locator('a.row[href^="#/notes/"]').first()).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(box).toBeInViewport();
  await checkScreen(page);
  await page.locator('a.row[href^="#/notes/"]').first().click();
  await expect(heading(page, 'Notes')).toBeVisible();
});

test('search finds a note by words that are not in its title, once', async ({ page }) => {
  await openApp(page, '/#/mind');
  await page.getByRole('searchbox', { name: 'Search Mind' }).fill('aggregate hours');
  await expect(page.getByRole('heading', { name: '1 match', exact: true })).toBeVisible();
  await expect(page.locator('a.row[href="#/notes/note-5"]')).toHaveCount(1);
});

test('the lenses are linkable and fit', async ({ page }) => {
  await openApp(page, '/#/mind');
  await page.getByRole('tab', { name: 'Open Loops' }).click();
  await expect(page).toHaveURL(/#\/mind\/loops$/);
  await expect(page.getByRole('heading', { name: /open loops?$/ })).toBeVisible();
  // A task row opens that task, not just Focus.
  await expect(page.locator('.tab-panel:visible a.row[href^="#/focus/task/"]').first()).toBeVisible();
  await checkScreen(page);

  await page.getByRole('tab', { name: 'Treemap' }).click();
  await expect(page).toHaveURL(/#\/mind\/treemap$/);
  const tile = page.getByRole('button', { name: /^Body/ });
  await tile.click();
  await expect(tile).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Body', exact: true })).toBeVisible();
  // The pick is announced, and its first row is brought up from below the fold.
  await expect(page.getByRole('status').filter({ hasText: 'selected' })).toHaveText(/^Body selected, \d+ nodes? listed below$/);
  await expect(page.locator('.mind-treemap-list li').first()).toBeInViewport();
  await checkScreen(page);

  await page.getByRole('tab', { name: 'Days' }).click();
  await expect(page).toHaveURL(/#\/mind\/days$/);
  await expect(page.locator('.tab-panel:visible .group').first()).toBeVisible();
  await checkScreen(page);
});

for (const theme of ['dark', 'light'] as const) {
  test(`the field fits and passes WCAG 2.2 AA in ${theme}`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
    await openApp(page);
    await page.getByRole('button', { name: 'Core' }).click();
    await page.getByRole('dialog').getByText(theme === 'light' ? 'Light' : 'Dark', { exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.goto('/#/mind');
    await pick(page, 'Quality', 'Full');
    await pick(page, 'Shape', 'Pillar clusters');
    await checkScreen(page);
    await page.screenshot({ path: `test-results/screens/${info.project.name}-${theme}-mind-clusters.png`, fullPage: true });
  });
}
