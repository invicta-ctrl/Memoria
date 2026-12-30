import type { Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, heading, openApp, test } from './support';

interface Dot { id: string; x: number; y: number }

const map = (page: Page) => page.locator('.mind-graph-canvas');
/** The map carries its view as `.graph`; dots() gives each node's place, in CSS pixels from the map's corner. */
const dots = (page: Page) => map(page).evaluate((el) => (el as HTMLElement & { graph: { dots(): Dot[] } }).graph.dots());
const ids = async (page: Page) => (await dots(page)).map((d) => d.id);
/** How wide the drawn graph is: it grows with zoom. */
const span = async (page: Page) => {
  const xs = (await dots(page)).map((d) => d.x);
  return Math.max(...xs) - Math.min(...xs);
};
const picked = (page: Page) => page.locator('.mind-graph-picked:visible');
const chip = (page: Page, name: string) => page.getByRole('group', { name: 'Show in the graph' }).getByRole('button', { name: new RegExp(`^${name} \\d`) });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const brain = (page: Page) => page.locator('.mind-canvas');
const pick = (page: Page, group: string, name: string) => page.getByRole('radiogroup', { name: group }).getByText(name, { exact: true }).click();
const choice = (page: Page, name: string) => page.getByRole('radiogroup', { name: 'View' }).getByRole('radio', { name, exact: true });

async function pressNode(page: Page, id: string) {
  const dot = (await dots(page)).find((d) => d.id === id)!;
  await map(page).click({ position: { x: dot.x, y: dot.y } });
}

/** A spot on the map well away from every node. */
async function emptySpot(page: Page) {
  const all = await dots(page);
  const size = await map(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  for (let y = 24; y < size.height - 24; y += 12) {
    for (let x = 24; x < size.width - 24; x += 12) if (all.every((d) => Math.hypot(d.x - x, d.y - y) > 30)) return { x, y };
  }
  throw new Error('no empty spot on the map');
}

/** Still, so a node's place is final as soon as the screen is up. */
async function openStill(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '/#/mind');
  await expect.poll(async () => (await dots(page)).length).toBeGreaterThan(7);
}

async function checkScreen(page: Page) {
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
}

/** The 3D library is large, and a busy test server takes seconds to hand it over. */
const SCENE = { timeout: 15_000 };

test('shows the node count, draws the graph and lists every node', async ({ page }) => {
  await openApp(page, '/#/mind');
  await expect(heading(page, 'Mind')).toBeVisible();
  const total = Number(/^(\d+) nodes/.exec(await page.locator('.mind-total').innerText())![1]);
  expect(total).toBeGreaterThan(7);
  await expect(page.getByRole('tab', { name: 'Map', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(map(page)).toHaveAttribute('aria-label', new RegExp(`${total} nodes`));
  await expect(map(page)).toHaveAttribute('role', 'img');
  await expect(map(page).locator('canvas')).toHaveCount(1);
  // Dots answer to touch and mouse only, and the screen says where the keyboard goes instead.
  await expect(page.getByText('With a keyboard, use All nodes below.')).toBeVisible();

  const sections = page.locator('.mind-all details');
  for (const summary of await sections.locator('summary').all()) await summary.click();
  await expect(sections.locator('.row-item')).toHaveCount(total);
  await checkScreen(page);
});

test('Graph is the default view, Brain has its own address and Back goes between them', async ({ page }) => {
  await openApp(page, '/#/mind');
  await expect(choice(page, 'Graph')).toBeChecked();
  await expect(map(page)).toHaveCount(1);
  await expect(brain(page)).toHaveCount(0);

  await pick(page, 'View', 'Brain');
  await expect(page).toHaveURL(/#\/mind\/brain$/);
  await expect(brain(page).locator('canvas')).toHaveCount(1, SCENE);
  await expect(map(page)).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Map', exact: true })).toHaveAttribute('aria-selected', 'true');
  await checkScreen(page);

  await page.goBack();
  await expect(page).toHaveURL(/#\/mind$/);
  await expect(choice(page, 'Graph')).toBeChecked();
  await expect(brain(page)).toHaveCount(0);
  await page.goForward();
  await expect(choice(page, 'Brain')).toBeChecked();

  // A link straight to the brain opens it, and the other lenses still leave from it.
  await openApp(page, '/#/mind/brain');
  await expect(choice(page, 'Brain')).toBeChecked();
  await page.getByRole('tab', { name: 'Treemap' }).click();
  await expect(page).toHaveURL(/#\/mind\/treemap$/);
});

test('the brain says the node count, draws the field and lists every node', async ({ page }) => {
  await openApp(page, '/#/mind/brain');
  await expect(heading(page, 'Mind')).toBeVisible();
  const total = Number(/^(\d+) nodes/.exec(await page.locator('.mind-total').innerText())![1]);
  expect(total).toBeGreaterThan(7);
  await expect(brain(page)).toHaveAttribute('aria-label', new RegExp(`${total} nodes`));
  await expect(brain(page).locator('canvas')).toHaveCount(1, SCENE);
  // Dots answer to touch and mouse only, and the screen says where the keyboard goes instead.
  await expect(page.getByText('With a keyboard, use All nodes below.')).toBeVisible();

  const sections = page.locator('.mind-all details');
  for (const summary of await sections.locator('summary').all()) await summary.click();
  await expect(sections.locator('.row-item')).toHaveCount(total);
  await checkScreen(page);
});

test('a pillar shows one count in the clusters legend and in All nodes', async ({ page }) => {
  await openApp(page, '/#/mind/brain');
  await pick(page, 'Shape', 'By area');
  const legend = await page.getByRole('list', { name: 'By area', exact: true }).getByRole('listitem').locator('.num').allInnerTexts();
  const all = await page.locator('.mind-all summary .mind-count').allInnerTexts();
  expect(all.map((text) => /^\d+/.exec(text)![0])).toEqual(legend);
});

test('every quality and both shapes draw one canvas', async ({ page }) => {
  await openApp(page, '/#/mind/brain');
  for (const [name, tier] of [['2D', 'flat'], ['Full', 'full'], ['Light', 'light'], ['2D', 'flat']] as const) {
    await pick(page, 'Quality', name);
    await expect(brain(page)).toHaveAttribute('data-tier', tier);
    await expect(brain(page).locator('canvas')).toHaveCount(1, SCENE);
  }
  await pick(page, 'Quality', 'Full');
  await pick(page, 'Shape', 'By area');
  // One per area that holds something, as the list below has.
  await expect(page.getByRole('list', { name: 'By area', exact: true }).getByRole('listitem')).toHaveCount(await page.locator('.mind-all summary').count());
  await checkScreen(page);
});

test('without WebGL the 2D map is shown and says why', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === 'webgl2' ? null : (real as (...args: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof real;
  });
  await openApp(page, '/#/mind/brain');
  await pick(page, 'Quality', 'Full');
  await expect(brain(page)).toHaveAttribute('data-tier', 'flat');
  await expect(page.getByText('3D is not available here, so this is the 2D map.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Turn left' })).toHaveCount(0);
});

test('reduced motion offers no idle motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '/#/mind/brain');
  await pick(page, 'Quality', 'Full');
  await expect(page.getByRole('button', { name: 'Turn left' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pause motion' })).toHaveCount(0);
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
  // Each section draws its rows after its press, and the last tag must be the last of them all.
  await expect(page.locator('.mind-all .row-item')).toHaveCount(Number(/^\d+/.exec(await page.locator('.mind-total').innerText())![0]));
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

test('a pillar shows one count on its chip and in All nodes', async ({ page }) => {
  await openApp(page, '/#/mind');
  const chips = page.getByRole('group', { name: 'Show in the graph' }).getByRole('button').filter({ hasNotText: 'Tags' }).locator('.num');
  const all = await page.locator('.mind-all summary .mind-count').allInnerTexts();
  // A pillar with no nodes has no chip.
  expect(await chips.allInnerTexts()).toEqual(all.map((text) => /^\d+/.exec(text)![0]).filter((count) => count !== '0'));
});

test('pressing a node shows its row, and pressing empty space clears it', async ({ page }) => {
  await openStill(page);
  await expect(picked(page)).toHaveCount(0);
  await pressNode(page, 'note:note-1');
  await expect(picked(page).locator('a.row[href="#/notes/note-1"]')).toBeInViewport();
  await checkScreen(page);
  await map(page).click({ position: await emptySpot(page) });
  await expect(picked(page)).toHaveCount(0);
});

test('on a wide window the map is wider than the lists, and the page does not move sideways', async ({ page }) => {
  await openStill(page);
  const width = async (selector: string) => (await page.locator(selector).first().boundingBox())!.width;
  const [stage, list] = [await width('.mind-graph-stage'), await width('.mind-all')];
  if (page.viewportSize()!.width >= 1100) expect(stage).toBeGreaterThan(list * 1.2);
  else expect(stage).toBeCloseTo(list, 0);
  await checkNoOverflow(page);
});

test('a search clears the selection, so its matches are the ones lit', async ({ page }) => {
  await openStill(page);
  await pressNode(page, 'note:note-1');
  await expect(picked(page)).toHaveCount(1);
  await page.getByRole('searchbox', { name: 'Search Mind' }).fill('#cele');
  await expect(picked(page)).toHaveCount(0);
});

test('Zoom in, Zoom out and Fit move the view', async ({ page }) => {
  await openStill(page);
  const fitted = await span(page);
  await button(page, 'Zoom in').click();
  await expect.poll(() => span(page)).toBeGreaterThan(fitted * 1.2);
  await button(page, 'Zoom out').click();
  await button(page, 'Zoom out').click();
  await expect.poll(() => span(page)).toBeLessThan(fitted * 0.9);
  await button(page, 'Fit').click();
  await expect.poll(() => span(page)).toBeCloseTo(fitted, 0);
});

test('a chip hides its nodes, and a region hub shows only while something links to it', async ({ page }) => {
  await openStill(page);
  const before = await ids(page);
  expect(before.some((id) => id.startsWith('person:'))).toBe(true);
  // Every hub drawn has a link: one with none is left out.
  expect(before).toContain('hub:notes');
  expect(before).not.toContain('hub:rhythm');

  await chip(page, 'People').click();
  await expect(chip(page, 'People')).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(async () => (await ids(page)).filter((id) => id.startsWith('person:') || id === 'hub:network')).toEqual([]);
  await chip(page, 'People').click();
  await expect.poll(async () => (await ids(page)).length).toBe(before.length);

  expect(before.some((id) => id.startsWith('tag:'))).toBe(true);
  await chip(page, 'Tags').click();
  await expect.poll(async () => (await ids(page)).some((id) => id.startsWith('tag:'))).toBe(false);
  for (const pillar of await page.getByRole('group', { name: 'Show in the graph' }).getByRole('button').filter({ hasNotText: 'Tags' }).all()) await pillar.click();
  await expect.poll(() => ids(page)).toEqual([]);
  await checkScreen(page);
});

test('"Only its links" shows the neighbourhood, and pressing it again shows all', async ({ page }) => {
  await openStill(page);
  const before = await ids(page);
  const workout = before.find((id) => id.startsWith('workout:'))!;
  await pressNode(page, workout);
  const only = button(page, 'Only its links');
  await only.click();
  await expect(only).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await ids(page)).filter((id) => !/^(workout:|hub:body)/.test(id))).toEqual([]);
  expect(await ids(page)).toContain(workout);
  await only.click();
  await expect(only).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(async () => (await ids(page)).length).toBe(before.length);
});

test('full screen traps focus and closes with Escape and Back to the same place', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page);
  await page.goto('/#/mind');
  const open = button(page, 'Full screen');
  const dialog = page.getByRole('dialog', { name: 'Graph, full screen' });
  await open.scrollIntoViewIfNeeded();
  const scroll = await page.evaluate(() => window.scrollY);
  const inline = (await map(page).boundingBox())!.height;

  for (const leave of [() => page.keyboard.press('Escape'), () => page.goBack(), () => dialog.getByRole('button', { name: 'Close' }).click()]) {
    await open.click();
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.mind-graph-canvas canvas')).toHaveCount(1);
    expect((await map(page).boundingBox())!.height).toBeGreaterThan(inline);
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press('Tab');
      // Past the last control the browser may hand focus to its own bars, never to the page behind.
      expect(await page.evaluate(() => document.activeElement === document.body || document.activeElement?.closest('dialog') !== null)).toBe(true);
    }
    await leave();
    await expect(dialog).toBeHidden();
    // The history entry goes a moment after the dialog does.
    await expect.poll(() => page.evaluate(() => window.history.state)).toBeNull();
    await expect(open).toBeFocused();
    await expect(page).toHaveURL(/#\/mind$/);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scroll);
  }
  // No history entry is left over: one step back is Home.
  await page.goBack();
  await expect(page).toHaveURL(/\/(#\/)?$/);
});

test('a record opened from full screen is one step back from Mind', async ({ page }) => {
  await openStill(page);
  await button(page, 'Full screen').click();
  const dialog = page.getByRole('dialog', { name: 'Graph, full screen' });
  await expect.poll(async () => (await ids(page)).length).toBeGreaterThan(7);
  await pressNode(page, 'note:note-1');
  await checkScreen(page);
  await dialog.locator('a.row[href="#/notes/note-1"]').click();
  await expect(heading(page, 'Notes')).toBeVisible();
  await page.goBack();
  await expect(heading(page, 'Mind')).toBeVisible();
  await expect(dialog).toBeHidden();
});

test('reduced motion shows the graph settled', async ({ page }) => {
  await openStill(page);
  const first = await dots(page);
  await page.waitForTimeout(400);
  expect(await dots(page)).toEqual(first);
});

test.describe('the libraries', () => {
  // Without the service worker, every script the page needs is a request the page makes.
  test.use({ serviceWorkers: 'block' });

  test('the graph asks for no 3D library, and the brain does', async ({ page }) => {
    const scripts: Promise<string>[] = [];
    page.on('response', (response) => {
      if (!response.url().endsWith('.js')) return;
      const body = response.text();
      // A body still on its way when the test ends must not fail it. One that fails earlier still fails the reads below.
      body.catch(() => {});
      scripts.push(body);
    });
    // The same text the bundle budget looks for in three and react-force-graph-3d.
    const threeD = async () => (await Promise.all(scripts)).filter((text) => /THREE\.|WebGLRenderer|forceEngine|nodeThreeObject/.test(text)).length;
    await openApp(page, '/#/mind');
    await expect(map(page).locator('canvas')).toHaveCount(1);
    await button(page, 'Full screen').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    await page.waitForLoadState('networkidle');
    expect(await threeD()).toBe(0);

    await pick(page, 'View', 'Brain');
    // A software renderer is given the 2D map by itself, so 3D is asked for by name.
    await pick(page, 'Quality', 'Full');
    await expect.poll(threeD).toBeGreaterThan(0);
  });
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
  test(`the graph fits and passes WCAG 2.2 AA in ${theme}`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
    await openApp(page);
    await page.getByRole('button', { name: 'Core' }).click();
    await page.getByRole('dialog').getByText(theme === 'light' ? 'Light' : 'Dark', { exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.goto('/#/mind');
    await expect.poll(async () => (await dots(page)).length).toBeGreaterThan(7);
    await chip(page, 'Body').click();
    await checkScreen(page);
    await page.screenshot({ path: `test-results/screens/${info.project.name}-${theme}-mind-graph.png`, fullPage: true });
  });
}

for (const theme of ['dark', 'light'] as const) {
  test(`the brain fits and passes WCAG 2.2 AA in ${theme}`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
    await openApp(page);
    await page.getByRole('button', { name: 'Core' }).click();
    await page.getByRole('dialog').getByText(theme === 'light' ? 'Light' : 'Dark', { exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.goto('/#/mind/brain');
    await pick(page, 'Quality', 'Full');
    await pick(page, 'Shape', 'By area');
    await checkScreen(page);
    await page.screenshot({ path: `test-results/screens/${info.project.name}-${theme}-mind-clusters.png`, fullPage: true });
  });
}
