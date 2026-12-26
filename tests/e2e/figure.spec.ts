import type { Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, openApp, test } from './support';

// The requests the page makes are what is counted here, so the service worker stays out of it.
test.use({ serviceWorkers: 'block' });
// Software drawing with every worker at it can take a while.
const DRAWN = { timeout: 30_000 };

const UPPER = '/#/body/workout/workout-upper-a/details';
const LOWER = '/#/body/workout/workout-lower-a/details';
const live = (page: Page) => page.locator('.live');
const picture = (page: Page) => page.getByRole('img', { name: / view\./ });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const side = (page: Page, name: 'Front' | 'Back') => page.getByRole('radio', { name, exact: true });
const choice = (page: Page, name: string) => page.getByRole('group', { name: 'Show exercise' }).getByRole('button', { name, exact: true });
const box = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!;

async function openLive(page: Page, path = LOWER) {
  await openApp(page, path);
  await expect(live(page)).toHaveAttribute('data-live', /./, DRAWN);
}

/** Counts WebGL draw calls on the page, to see whether the figure is drawing. */
const countDraws = (page: Page) =>
  page.addInitScript(() => {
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
/** Draw calls over a few frames, after giving a change time to take hold. */
const drawing = (page: Page, settle = 40) =>
  page.evaluate(async (wait) => {
    const counter = window as unknown as { draws: number };
    const frames = async (n: number) => {
      for (let i = 0; i < n; i += 1) await new Promise(requestAnimationFrame);
    };
    await frames(wait);
    const before = counter.draws;
    await frames(10);
    return counter.draws - before;
  }, settle);

/** The requests for the 3D view's code and model. */
function watch3d(page: Page) {
  const asked: string[] = [];
  page.on('request', (request) => { if (/\/assets\/(live-|three|[^/]*\.glb)/.test(request.url())) asked.push(request.url()); });
  return asked;
}

test('Home, Pulse and Train ask for no 3D library or model, and a workout does', async ({ page }) => {
  const asked = watch3d(page);
  for (const path of ['/#/', '/#/pulse', '/#/body', '/#/body/train']) {
    await openApp(page, path);
    await page.waitForLoadState('networkidle');
  }
  expect(asked).toEqual([]);
  await openLive(page);
  expect(asked.filter((url) => /live-[^/]*\.glb$/.test(url))).toHaveLength(1);
  // Too large to save on install: kept after its first use, like the other models.
  expect(await (await page.request.get('/sw.js')).text()).not.toMatch(/live-[^"]*\.glb/);
});

test('the still picture shows first and gives way to the 3D body in the same place', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/*.glb', async (route) => { await held; await route.continue(); });
  await openApp(page, LOWER);
  await expect(picture(page).locator('img[data-part="figure"]')).toBeVisible();
  await expect(picture(page).locator('img[data-part="quads"]')).toHaveCount(1);
  await expect(button(page, 'Turn left')).toHaveCount(0);
  // A new place settles in; it is measured once it has.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
  const before = [await box(page, '.live-safe'), await box(page, '.body-stage'), await box(page, '.body-frost')];
  release();
  await expect(live(page)).toHaveAttribute('data-live', 'squat', DRAWN);
  await expect(picture(page).locator('img')).toHaveCount(0);
  await expect(picture(page).locator('canvas')).toBeVisible();
  expect([await box(page, '.live-safe'), await box(page, '.body-stage'), await box(page, '.body-frost')]).toEqual(before);
});

test('choosing an exercise changes the motion and what is lit', async ({ page }) => {
  await openLive(page, UPPER);
  await expect(choice(page, 'Bench press')).toHaveAttribute('aria-pressed', 'true');
  await expect(picture(page)).toHaveAccessibleName('Front view. Works chest, shoulders, triceps. Showing Bench press.');
  await choice(page, 'Dumbbell curl').click();
  await expect(choice(page, 'Dumbbell curl')).toHaveAttribute('aria-pressed', 'true');
  await expect(choice(page, 'Bench press')).toHaveAttribute('aria-pressed', 'false');
  await expect(live(page)).toHaveAttribute('data-live', 'curl');
  await expect(picture(page)).toHaveAccessibleName('Front view. Works biceps, forearms. Showing Dumbbell curl.');
  await expect(button(page, 'Pause the motion')).toBeVisible();
  // The rest of the screen is the workout's, whichever exercise is shown.
  await expect(page.getByRole('list', { name: 'Muscles' }).getByRole('listitem')).toHaveText(['Chest', 'Triceps', 'Biceps', 'Back']);
});

test('it turns by buttons, keyboard, drag and Front and Back, and pauses', async ({ page }) => {
  await countDraws(page);
  await openLive(page);
  await expect(side(page, 'Front')).toBeChecked();
  expect(await drawing(page, 2)).toBeGreaterThan(0);
  // One row under the figure, so that nothing covers what is held.
  const middle = async (of: ReturnType<typeof button>) => {
    const at = (await of.boundingBox())!;
    return Math.round(at.y + at.height / 2);
  };
  const row = await middle(button(page, 'Turn left'));
  expect(await middle(button(page, 'Turn right'))).toBe(row);
  expect(await middle(side(page, 'Front'))).toBe(row);
  const safe = await box(page, '.live-safe');
  expect(row).toBeGreaterThan(safe.y + safe.height);

  await button(page, 'Turn right').click();
  await expect(picture(page)).toHaveAccessibleName(/^Turned view\./);
  await expect(side(page, 'Front')).not.toBeChecked();
  await side(page, 'Back').click();
  await expect(picture(page)).toHaveAccessibleName(/^Back view\./);
  await side(page, 'Front').click();
  await expect(picture(page)).toHaveAccessibleName(/^Front view\./);

  await button(page, 'Turn left').focus();
  await page.keyboard.press('Enter');
  await expect(picture(page)).toHaveAccessibleName(/^Turned view\./);
  await button(page, 'Pause the motion').focus();
  await page.keyboard.press('Space');
  await expect(button(page, 'Play the motion')).toBeFocused();
  await expect(live(page)).not.toHaveAttribute('data-playing');
  // Paused and still, nothing is drawn.
  await expect.poll(() => drawing(page)).toBe(0);
  await page.keyboard.press('Space');
  await expect.poll(() => drawing(page)).toBeGreaterThan(0);

  await side(page, 'Front').click();
  const canvas = picture(page).locator('canvas');
  await expect(canvas).toHaveCSS('touch-action', 'pan-y');
  const at = (await canvas.boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 3);
  await page.mouse.down();
  await page.mouse.move(at.x + at.width / 2 + 90, at.y + at.height / 3, { steps: 4 });
  await page.mouse.up();
  await expect(picture(page)).toHaveAccessibleName(/^Turned view\./);
});

test('nothing is drawn while it is off screen or the page is hidden', async ({ page }) => {
  await countDraws(page);
  await openLive(page);
  const hide = (hidden: boolean) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  await hide(true);
  expect(await drawing(page, 5)).toBe(0);
  await hide(false);
  await expect.poll(() => drawing(page, 2)).toBeGreaterThan(0);
  // A short window, scrolled past the figure.
  await page.setViewportSize({ width: page.viewportSize()!.width < 1100 ? page.viewportSize()!.width : 800, height: 320 });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => drawing(page, 5)).toBe(0);
});

test('with reduced motion the body stands still until Play is pressed', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await countDraws(page);
  await openLive(page);
  await expect(live(page)).not.toHaveAttribute('data-playing');
  await expect.poll(() => drawing(page)).toBe(0);
  await button(page, 'Turn right').click();
  await expect(picture(page)).toHaveAccessibleName(/^Turned view\./);
  await expect.poll(() => drawing(page)).toBe(0);
  await button(page, 'Play the motion').click();
  await expect(live(page)).toHaveAttribute('data-playing', 'true');
  expect(await drawing(page, 2)).toBeGreaterThan(0);
});

test('without WebGL, or when saving data, the still picture stays and no 3D is asked for', async ({ page }) => {
  const asked = watch3d(page);
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === 'webgl2' ? null : (original as (...args: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof original;
  });
  await openApp(page, UPPER);
  await expect(picture(page).locator('img[data-part="figure"]')).toBeVisible();
  await page.waitForLoadState('networkidle');
  // Front and Back and the choice of exercise still change the picture.
  await choice(page, 'Dumbbell curl').click();
  await expect(picture(page).locator('img[data-part="biceps"]')).toHaveCount(1);
  await side(page, 'Back').click();
  await expect(picture(page)).toHaveAccessibleName(/^Back view\./);
  await expect(button(page, 'Turn left')).toHaveCount(0);
  expect(asked).toEqual([]);
});

test('a browser asked to save data keeps the still picture', async ({ page }) => {
  const asked = watch3d(page);
  await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { configurable: true, get: () => ({ saveData: true }) }));
  await openApp(page, LOWER);
  await expect(picture(page).locator('img[data-part="figure"]')).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(asked).toEqual([]);
});

test('a model that cannot be had, or a lost context, leaves the still picture', async ({ page, errors }) => {
  await page.route('**/*.glb', (route) => route.fulfill({ status: 404 }));
  await openApp(page, LOWER);
  await page.waitForLoadState('networkidle');
  await expect(picture(page).locator('img[data-part="figure"]')).toBeVisible();
  await expect(picture(page).locator('canvas')).toHaveCount(0);
  // The browser itself reports the refused file.
  errors.length = 0;

  await page.unroute('**/*.glb');
  await page.reload();
  await expect(live(page)).toHaveAttribute('data-live', 'squat', DRAWN);
  await picture(page).locator('canvas').evaluate((canvas: HTMLCanvasElement) => canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext());
  await expect(picture(page).locator('img[data-part="figure"]')).toBeVisible();
  await expect(picture(page).locator('canvas')).toHaveCount(0);
  await expect(button(page, 'Turn left')).toHaveCount(0);
});

test('passes the accessibility and size checks in light and dark, and at 320 px', async ({ page }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await openLive(page, UPPER);
    await checkNoOverflow(page);
    await checkTapTargets(page);
    await checkAccessibility(page);
  }
  await page.setViewportSize({ width: 320, height: 640 });
  await checkNoOverflow(page);
  await checkTapTargets(page);
});

test('a long workout name takes two lines with Start still clear, and the saved note stays behind', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // Sixty characters, on a workout with five muscles.
  const name = 'Lower body strength with the hinge, the squat and a finisher';
  await openApp(page, '/#/body/workout/workout-lower-b');
  await page.getByRole('textbox', { name: 'Workout name' }).fill(name);
  await button(page, 'Save workout').click();
  await expect(page.getByRole('status').filter({ hasText: `${name} saved.` })).toBeAttached();
  await page.getByRole('link', { name, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeAttached();
  await expect(page.getByText(`${name} saved.`)).toHaveCount(0);
  const title = page.getByRole('heading', { level: 2, name, exact: true });
  expect(await title.evaluate((el) => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight))).toBeLessThanOrEqual(2.1);
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
  const start = (await page.getByRole('link', { name: `Start ${name}` }).boundingBox())!;
  const bar = await box(page, '.dock');
  expect(start.y + start.height).toBeLessThanOrEqual(bar.y);
});
