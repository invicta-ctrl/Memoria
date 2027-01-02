import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import { SAMPLE_SCRIPT } from './sample-script';

export { expect };

/**
 * The one place a test gets the made-up sample. The app ships none, so it is put where a release from before the
 * database saved, and the app moves it into its own database. It is built when the app first asks, so that a test's
 * own clock dates it.
 */
export async function loadSample(context: BrowserContext): Promise<void> {
  await context.addInitScript({ path: SAMPLE_SCRIPT });
  await context.addInitScript(() => {
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      const saved = get.call(this, key);
      if (saved !== null || key !== 'memoria:data') return saved;
      const sample = (window as unknown as { memoriaSample: () => string }).memoriaSample();
      this.setItem(key, sample);
      return sample;
    };
  });
}

/**
 * Every test fails on any console error or uncaught exception, CSP refusals included. `sample` says whether the app
 * starts with the sample or as a new app does.
 */
export const test = base.extend<{ errors: string[]; sample: boolean }>({
  sample: [true, { option: true }],
  context: async ({ context, sample }, use) => {
    if (sample) await loadSample(context);
    await use(context);
  },
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
      page.on('pageerror', (error) => errors.push(error.message));
      await use(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

export const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
/** Home's heading is a greeting for the time of day. */
export const homeHeading = (page: Page) => page.getByRole('heading', { level: 1, name: /^Good (morning|afternoon|evening)$/ });

/** One of an app's own screens, in the bar that only that app has. */
export const screenLink = (page: Page, app: string, name: string) => page.getByRole('navigation', { name: app, exact: true }).getByRole('link', { name, exact: true });

/** Waits until the data has loaded and the screen's heading is up, whatever the screen shows. */
export async function openApp(page: Page, path = '/') {
  await page.goto(path);
  await expect(page.locator('.app[data-ready]')).toBeAttached();
  await expect(page.locator('main h1')).toBeAttached();
}

export async function checkNoOverflow(page: Page) {
  const offenders = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const out: string[] = [];
    if (document.documentElement.scrollWidth > width) out.push(`document scrolls to ${document.documentElement.scrollWidth}`);
    // overflow-x: clip hides overflow from scrollWidth, so each element is measured too.
    for (const el of document.body.querySelectorAll('*')) {
      const box = el.getBoundingClientRect();
      if (!box.width || !el.checkVisibility() || (box.right <= width + 0.5 && box.left >= -0.5)) continue;
      let scrolls = false;
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (['auto', 'scroll'].includes(getComputedStyle(p).overflowX)) scrolls = true;
      if (!scrolls) out.push(`${el.tagName}.${el.getAttribute('class')} spans ${box.left} to ${box.right}`);
    }
    // The dock and segmented controls can scroll sideways, but should not need to at these sizes.
    for (const el of document.querySelectorAll('.dock, .segmented')) if (el.checkVisibility() && el.scrollWidth > el.clientWidth) out.push(`${el.getAttribute('class')} needs sideways scrolling`);
    return out;
  });
  expect(offenders).toEqual([]);
}

export async function checkTapTargets(page: Page) {
  const small = await page.evaluate(() =>
    [...document.querySelectorAll('a[href], button, input:not([type="radio"]):not([type="checkbox"]), select, textarea, [role="radio"], [role="tab"], [role="switch"]')]
      // What is hidden from everything but the eye, such as a name on a drawing, is a shortcut: its way in is elsewhere.
      .filter((el) => el.checkVisibility() && !el.closest('[aria-hidden="true"]'))
      .map((el) => ({ el: `${el.tagName} ${el.getAttribute('aria-label') ?? el.textContent}`, box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.width < 43.5 || box.height < 43.5)
      .map(({ el, box }) => `${el}: ${box.width}x${box.height}`),
  );
  expect(small).toEqual([]);
}

export async function checkAccessibility(page: Page) {
  // Contrast is judged on the settled screen, not halfway through a fade.
  await page.evaluate(() => Promise.all(document.getAnimations().filter((x) => x.effect?.getTiming().iterations !== Infinity).map((x) => x.finished.catch(() => {}))));
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  // A row can happen to lie under the floating tab bar at this scroll position. Each such target is checked
  // again in the middle of the screen, and still fails if something covers it there.
  for (const violation of violations.filter((v) => v.id === 'target-size')) {
    const scroll = await page.evaluate(() => window.scrollY);
    const stillSmall = [];
    for (const node of violation.nodes) {
      const selector = node.target.join(' ');
      await page.locator(selector).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const again = await new AxeBuilder({ page }).include(selector).withRules(['target-size']).analyze();
      if (again.violations.length) stillSmall.push(node);
    }
    violation.nodes = stillSmall;
    await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), scroll);
  }
  expect(violations.filter((v) => v.nodes.length).map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} (${n.failureSummary})`).join('; ')}`)).toEqual([]);
}

export interface SavedRow { c: string; p: number; v: unknown }

/** The rows of some lists in the app's database, or of all. */
export const readSaved = (page: Page, ...lists: string[]) =>
  page.evaluate((wanted) => new Promise<SavedRow[]>((resolve, reject) => {
    const open = indexedDB.open('memoria', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const all = open.result.transaction('rows').objectStore('rows').getAll();
      all.onsuccess = () => { open.result.close(); resolve((all.result as SavedRow[]).filter((r) => !wanted.length || wanted.includes(r.c))); };
    };
  }), lists);

/** The pictures of the still figures on screen have all arrived and have a size. */
export async function checkFigures(page: Page, count: number) {
  const figures = page.locator('main .figure');
  await expect(figures).toHaveCount(count);
  for (const figure of await figures.all()) {
    await figure.scrollIntoViewIfNeeded();
    const box = (await figure.boundingBox())!;
    expect(Math.min(box.width / 100, box.height / 200)).toBeGreaterThan(1);
    await expect(figure.locator('img[data-part="figure"]')).toHaveCount(1);
    await expect.poll(() => figure.locator('img').evaluateAll((images) => images.every((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalHeight > 300))).toBe(true);
  }
}

/** Writes rows as another tab would. Reload to see them. */
export const writeSaved = (page: Page, rows: SavedRow[]) =>
  page.evaluate((added) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('memoria', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const t = open.result.transaction(['rows', 'meta'], 'readwrite');
      for (const row of added) t.objectStore('rows').put(row);
      const meta = t.objectStore('meta').get('now');
      meta.onsuccess = () => t.objectStore('meta').put({ ...meta.result, rev: meta.result.rev + 1 }, 'now');
      t.oncomplete = () => { open.result.close(); resolve(); };
      t.onabort = () => reject(t.error);
    };
  }), rows);
