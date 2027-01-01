import type { Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, heading, openApp, test } from './support';

// The first 3D draw downloads and starts 1.7 MB of libraries, which is slow when every worker is drawing.
const DRAWN = { timeout: 20_000 };
const row = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(name) });
const checkAll = async (page: Page) => {
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
};

test('draws the 3D web, and one tap makes it flat', async ({ page }) => {
  await openApp(page, '/#/network');
  await expect(heading(page, 'Network')).toBeVisible();
  await expect(page.getByRole('img', { name: /^3D map of 14 people/ })).toBeVisible(DRAWN);
  await expect(page.locator('.network-canvas canvas')).toHaveCount(1);
  await page.getByText('Flat', { exact: true }).click();
  await expect(page.getByRole('img', { name: /^Flat map of 14 people/ })).toBeVisible();
  await expect(page.locator('.network-friction')).toHaveCount(2);
  await checkAll(page);
  await page.getByText('3D', { exact: true }).click();
  await expect(page.locator('.network-canvas canvas')).toHaveCount(1);
});

/** Pixel rows of the 3D view holding crimson. The two friction dots alone cover about 40. */
async function crimsonRows(page: Page) {
  const png = (await page.locator('.network-canvas').screenshot()).toString('base64');
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, image.width, image.height).data;
    const rows = new Set<number>();
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i]! > 130 && pixels[i + 1]! < 100 && pixels[i]! - pixels[i + 1]! > 70) rows.add(Math.floor(i / 4 / image.width));
    return rows.size;
  }, png);
}

test('the 3D web draws its links, friction in crimson', async ({ page }) => {
  await openApp(page, '/#/network');
  await expect(page.locator('.network-canvas canvas')).toBeVisible(DRAWN);
  await expect.poll(() => crimsonRows(page), DRAWN).toBeGreaterThan(90);
  // The filter and the theme each build the scene's objects again.
  await page.getByText('Bloodlines', { exact: true }).click();
  await page.getByText('Everyone', { exact: true }).click();
  await expect.poll(() => crimsonRows(page), DRAWN).toBeGreaterThan(90);
});

/** Counts WebGL draw calls on the page, to see whether the 3D view is drawing. */
async function countDraws(page: Page) {
  await page.addInitScript(() => {
    const counter = window as unknown as { draws: number };
    counter.draws = 0;
    for (const name of ['drawArrays', 'drawElements'] as const) {
      const original = WebGL2RenderingContext.prototype[name] as (...args: unknown[]) => void;
      WebGL2RenderingContext.prototype[name] = function (this: WebGL2RenderingContext, ...args: unknown[]) {
        counter.draws += 1;
        original.apply(this, args);
      };
    }
  });
}

/** Draw calls over a few frames, after giving a pause or a resume time to take hold. */
const drawing = (page: Page) =>
  page.evaluate(async () => {
    const counter = window as unknown as { draws: number };
    const frames = async (n: number) => {
      for (let i = 0; i < n; i += 1) await new Promise(requestAnimationFrame);
    };
    await frames(5);
    const before = counter.draws;
    await frames(10);
    return counter.draws - before;
  });

test('the 3D web draws only while it can be seen', async ({ page }) => {
  await countDraws(page);
  // A short phone, where the map starts below the fold. From 1100 px it is sticky and cannot leave the screen.
  await page.setViewportSize({ width: 390, height: 500 });
  await openApp(page, '/#/network');
  const canvas = page.locator('.network-canvas canvas');
  await expect(canvas).toBeAttached(DRAWN);
  await expect(canvas).not.toBeInViewport();
  await expect.poll(() => drawing(page), DRAWN).toBe(0);
  // It starts drawing the first time it scrolls into view.
  await canvas.scrollIntoViewIfNeeded();
  await expect.poll(() => drawing(page), DRAWN).toBeGreaterThan(0);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect(canvas).not.toBeInViewport();
  await expect.poll(() => drawing(page), DRAWN).toBe(0);
  await canvas.scrollIntoViewIfNeeded();
  await expect.poll(() => drawing(page), DRAWN).toBeGreaterThan(0);
  const hide = (hidden: boolean) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  await hide(true);
  await expect.poll(() => drawing(page), DRAWN).toBe(0);
  await hide(false);
  await expect.poll(() => drawing(page), DRAWN).toBeGreaterThan(0);
});

test('below the two-column width, Show map goes to the map', async ({ page }) => {
  await openApp(page, '/#/network');
  const button = page.getByRole('button', { name: 'Show map' });
  if (page.viewportSize()!.width >= 1100) {
    await expect(button).toBeHidden();
    return;
  }
  await button.click();
  const map = page.getByRole('heading', { name: 'Map', exact: true });
  await expect(map).toBeFocused();
  await expect(map).toBeInViewport();
});

test('the Bloodlines filter and search narrow the list', async ({ page }) => {
  await openApp(page, '/#/network');
  await page.getByText('Bloodlines', { exact: true }).click();
  await expect(page.getByText('4 of 4 people')).toBeVisible();
  await expect(page.getByRole('img', { name: /map of 4 people/ })).toBeVisible(DRAWN);
  await expect(row(page, 'Ana Example')).toHaveCount(0);
  await page.getByLabel('Search people').fill('zzz');
  await expect(page.getByRole('heading', { name: 'No one matches' })).toBeVisible();
  await checkAll(page);
  await page.getByLabel('Search people').fill('lola');
  await expect(row(page, 'Lola Sample')).toBeVisible();
});

test('a profile keeps own and derived facts apart and says it is private', async ({ page }) => {
  // Without it, axe can read colors part way through the theme change below.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '/#/network');
  await row(page, 'Ana Example').click();
  const sheet = page.getByRole('dialog', { name: 'Ana Example' });
  const card = sheet.getByRole('region', { name: 'Ana Example' });
  await expect(card.getByText('Private', { exact: true })).toBeVisible();
  for (const words of ['AE', 'Best friend', '@ana', 'Groups: school']) await expect(card).toContainText(words);
  await expect(card.getByRole('meter', { name: 'Closeness' })).toHaveAttribute('aria-valuetext', '9 of 10');
  await expect(sheet.getByRole('region', { name: 'Your own facts' })).toContainText('Studies with me on Saturdays');
  await expect(sheet.getByRole('region', { name: 'Derived facts' })).toContainText('Often appears in study notes');
  await checkAll(page);
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await checkAccessibility(page);
  await sheet.getByRole('button', { name: /Carlo Example/ }).click();
  await expect(page.getByRole('dialog', { name: 'Carlo Example' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Carlo Example' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a person can be changed, and removed after a last yes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page, '/#/network');
  await row(page, 'Ana Example').click();
  const ana = page.getByRole('dialog', { name: 'Ana Example' });
  await ana.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(ana.getByLabel('Groups')).toHaveValue('school');
  await ana.getByLabel('Name', { exact: true }).fill('Ana Changed');
  await ana.getByLabel('Groups').fill('school, climbing');
  await checkAll(page);
  await ana.getByRole('button', { name: 'Save', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Ana Changed' });
  const card = sheet.getByRole('region', { name: 'Ana Changed' });
  await expect(card).toContainText('climbing');
  // What was not touched is still there.
  await expect(card).toContainText('@ana');
  await expect(sheet.getByRole('region', { name: 'Derived facts' })).toContainText('Often appears in study notes');

  await sheet.getByRole('button', { name: 'Remove this person' }).click();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Remove this person' }).click();
  await sheet.getByRole('button', { name: 'Remove for good' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(row(page, 'Ana Changed')).toHaveCount(0);
  await expect(row(page, 'Eli Fixture')).toBeVisible();
});

test('a tap on the flat map opens that person', async ({ page }) => {
  await openApp(page, '/#/network');
  await page.getByText('Flat', { exact: true }).click();
  await page.locator('[data-person="eli"] circle:not(.network-hit)').click();
  await expect(page.getByRole('dialog', { name: 'Eli Fixture' })).toBeVisible();
});

test('without WebGL the flat map and the list still work', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type.startsWith('webgl') ? null : (original as (...args: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof original;
  });
  await openApp(page, '/#/network');
  await expect(page.getByText('3D is not available here')).toBeVisible();
  await expect(page.getByRole('img', { name: /^Flat map/ })).toBeVisible();
  await expect(page.getByRole('radio', { name: '3D' })).toHaveCount(0);
  await row(page, 'Jo Stand-In').click();
  await expect(page.getByRole('dialog', { name: 'Jo Stand-In' })).toContainText('With friction. Drawn with a dashed link.');
  await checkAll(page);
});

test('a profile without a closeness says so instead of drawing a meter', async ({ page }) => {
  await openApp(page, '/#/network/person/me');
  const card = page.getByRole('dialog', { name: 'Me' }).getByRole('region', { name: 'Me' });
  await expect(card).toContainText('Not set');
  await expect(card.getByRole('meter')).toHaveCount(0);
});

test('a link opens a profile, and closing it leaves the region address', async ({ page }) => {
  await openApp(page, '/#/network/person/ana');
  const sheet = page.getByRole('dialog', { name: 'Ana Example' });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/#\/network$/);
  await expect(heading(page, 'Network')).toBeVisible();
});
