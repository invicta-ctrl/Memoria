import type { Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, openApp, test } from './support';

interface Dot { id: string; x: number; y: number }

const brain = (page: Page) => page.locator('.mind-canvas');
/** The drawing carries its view as `.field`; dots() gives each node's place, in CSS pixels from its corner. */
const dots = (page: Page) => brain(page).evaluate((el) => (el as HTMLElement & { field?: { dots(): Dot[] } }).field?.dots() ?? []);
const size = (page: Page) => brain(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
const chosen = (page: Page) => page.getByRole('group', { name: /^Selected node: / });
/** Carries the picked record's id. */
const selected = (page: Page) => page.locator('.mind-field [data-node]');
const tip = (page: Page) => page.locator('.mind-tip');
const lost = (page: Page) => page.getByRole('status').filter({ hasText: 'The 3D view is paused' });
const pick = (page: Page, group: string, name: string) => page.getByRole('radiogroup', { name: group }).getByText(name, { exact: true }).click();

/** The 3D library is large, and a busy test server takes seconds to hand it over. */
const SCENE = { timeout: 15_000 };

/** Full 3D, whatever this computer's drawing would choose by itself, with its first picture up. */
async function openBrain(page: Page) {
  await openApp(page, '/#/mind/brain');
  await pick(page, 'Quality', 'Full');
  await expect.poll(async () => (await dots(page)).length, SCENE).toBeGreaterThan(7);
}

/** The dot with the most room around it, so that a press on it can mean no other. */
async function loneDot(page: Page, not?: string) {
  const all = await dots(page);
  const { width, height } = await size(page);
  const room = (dot: Dot) => Math.min(...all.filter((d) => d.id !== dot.id).map((d) => Math.hypot(d.x - dot.x, d.y - dot.y)));
  const inside = all.filter((d) => d.id !== not && d.x > 8 && d.y > 8 && d.x < width - 8 && d.y < height - 8);
  return inside.sort((a, b) => room(b) - room(a))[0]!;
}

/** A spot well away from every node, and in from the card's round corners. */
async function emptySpot(page: Page) {
  const all = await dots(page);
  const { width, height } = await size(page);
  for (let y = 24; y < height - 24; y += 8) for (let x = 24; x < width - 24; x += 8) if (all.every((d) => Math.hypot(d.x - x, d.y - y) > 30)) return { x, y };
  throw new Error('no empty spot in the drawing');
}

/** To the middle of the window, clear of the pinned bar and search box. */
const show = (page: Page) => brain(page).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));

/** How many frames the drawing's own loop has asked for so far. Nothing else on the page counts. */
const framesSoFar = (page: Page) => brain(page).evaluate((el) => (el as HTMLElement & { framesAsked?: number }).framesAsked ?? 0);
const asked = async (page: Page, forMs = 500) => {
  const before = await framesSoFar(page);
  await page.waitForTimeout(forMs);
  return (await framesSoFar(page)) - before;
};
/** How many the loop asks for while the browser draws this many. One loop asks for about as many, two for twice. */
const askedDuring = (page: Page, frames: number) => brain(page).evaluate(async (el, count) => {
  const host = el as HTMLElement & { framesAsked?: number };
  const before = host.framesAsked ?? 0;
  for (let i = 0; i < count; i += 1) await new Promise((done) => requestAnimationFrame(done));
  return (host.framesAsked ?? 0) - before;
}, frames);

const hidePage = (page: Page, hidden: boolean) => page.evaluate((value) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);

test('the mouse names the dot under it, a press selects it, and a press on empty space clears it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openBrain(page);
  await show(page);
  const dot = await loneDot(page);

  await brain(page).hover({ position: dot });
  await expect(tip(page)).toBeVisible();
  const name = await tip(page).innerText();
  expect(name).not.toBe('');
  await expect(brain(page)).toHaveCSS('cursor', 'pointer');
  await checkNoOverflow(page);

  await brain(page).click({ position: dot });
  // The very record aimed at, and the name that hovering it gave.
  await expect(selected(page)).toHaveAttribute('data-node', dot.id);
  await expect(chosen(page)).toHaveAccessibleName(`Selected node: ${name}`);

  await brain(page).hover({ position: await emptySpot(page) });
  await expect(tip(page)).toBeHidden();
  await brain(page).click({ position: await emptySpot(page) });
  await expect(chosen(page)).toHaveCount(0);
});

/** Takes the graphics context away as a driver would, and keeps the way to give it back. */
const loseContext = async (page: Page) => {
  await brain(page).locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    const extension = canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!;
    (window as unknown as { context: typeof extension }).context = extension;
    extension.loseContext();
  });
  await expect(lost(page)).toBeVisible();
};
const restoreContext = async (page: Page) => {
  await page.evaluate(() => (window as unknown as { context: WEBGL_lose_context }).context.restoreContext());
  await expect(lost(page)).toHaveCount(0);
};

test('a lost graphics context shows a calm card, and the restored one goes on where it was', async ({ page }) => {
  await openBrain(page);
  await show(page);
  const first = await loneDot(page);
  await brain(page).click({ position: first });
  await expect(selected(page)).toHaveAttribute('data-node', first.id);

  // Lost while the field is swaying: the mouse is taken off it, as a resting mouse would hold it still.
  await page.mouse.move(0, 0);
  await expect.poll(() => asked(page, 200)).toBeGreaterThan(0);
  await loseContext(page);
  await expect(brain(page).locator('canvas')).toBeHidden();
  expect(await asked(page)).toBe(0);
  await checkNoOverflow(page);
  await checkAccessibility(page);
  await restoreContext(page);
  await expect(brain(page).locator('canvas')).toBeVisible();
  await expect(selected(page)).toHaveAttribute('data-node', first.id);
  await show(page);
  await expect.poll(() => asked(page, 200)).toBeGreaterThan(0);
  expect(await askedDuring(page, 20)).toBeLessThanOrEqual(22);

  // Again, turned away from where it opened and still, so that the places can be compared.
  await page.getByRole('button', { name: 'Turn left' }).click();
  await show(page);
  const before = await dots(page);
  await loseContext(page);
  await restoreContext(page);
  await show(page);
  expect(await dots(page)).toEqual(before);
  // The shapes and colors are on the graphics chip again: a press still finds the dot aimed at.
  const other = await loneDot(page, first.id);
  await brain(page).click({ position: other });
  await expect(selected(page)).toHaveAttribute('data-node', other.id);
});

test('a context that does not come back gives way to the 2D map, and 3D can be tried again', async ({ page }) => {
  // It waits eight seconds on purpose.
  test.slow();
  await openBrain(page);
  await show(page);
  await loseContext(page);
  await expect(page.getByText('3D did not come back, so this is the 2D map.')).toBeVisible({ timeout: 15_000 });
  await expect(brain(page)).toHaveAttribute('data-tier', 'flat');
  await expect(lost(page)).toHaveCount(0);
  // The choice of quality is still the person's.
  await expect(page.getByRole('radiogroup', { name: 'Quality' }).getByRole('radio', { name: 'Full', exact: true })).toBeChecked();
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);

  await page.getByRole('button', { name: 'Try 3D again' }).click();
  await expect(brain(page)).toHaveAttribute('data-tier', 'full');
  await expect.poll(async () => (await dots(page)).length, SCENE).toBeGreaterThan(7);
  await expect(page.getByRole('button', { name: 'Try 3D again' })).toHaveCount(0);
});

test('no frame is asked for while the page or the drawing is out of sight, and one loop comes back', async ({ page }) => {
  await openBrain(page);
  await show(page);
  await expect.poll(() => asked(page, 200)).toBeGreaterThan(0);

  const oneLoop = async () => {
    await expect.poll(() => asked(page, 200)).toBeGreaterThan(0);
    const frames = await askedDuring(page, 20);
    expect(frames).toBeGreaterThan(0);
    expect(frames).toBeLessThanOrEqual(22);
  };

  await hidePage(page, true);
  expect(await asked(page)).toBe(0);
  await hidePage(page, false);
  await hidePage(page, false);
  await oneLoop();

  // Off screen: below the open lists.
  for (const summary of await page.locator('.mind-all summary').all()) await summary.click();
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await expect(brain(page)).not.toBeInViewport();
  await expect.poll(() => asked(page, 200)).toBe(0);
  await show(page);
  await oneLoop();
});

test('reduced motion turned on while the brain is open stops every frame', async ({ page }) => {
  await openBrain(page);
  await show(page);
  await expect.poll(() => asked(page, 200)).toBeGreaterThan(0);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.getByRole('button', { name: 'Pause motion' })).toHaveCount(0);
  await show(page);
  await expect.poll(() => asked(page, 200)).toBe(0);
  // A change of shape jumps.
  await pick(page, 'Shape', 'By area');
  await show(page);
  const jumped = await dots(page);
  expect(await asked(page)).toBe(0);
  expect(await dots(page)).toEqual(jumped);
});

/** Opens search by its shortcut and presses Enter on the note's result, as a keyboard does. */
async function findNote(page: Page) {
  await page.keyboard.press('Control+k');
  const sheet = page.getByRole('dialog', { name: 'Search' });
  await sheet.getByRole('searchbox').fill('column interaction diagram');
  const result = sheet.getByRole('link', { name: /column interaction diagram/i }).first();
  await result.focus();
  await page.keyboard.press('Enter');
  await expect(sheet).toBeHidden();
}

/** How far the found note's dot is from the middle of the drawing. */
const offCentre = async (page: Page) => {
  const dot = (await dots(page)).find((d) => d.id === 'note:note-2');
  const { width, height } = await size(page);
  return dot ? Math.hypot(dot.x - width / 2, dot.y - height / 2) : Infinity;
};

for (const motion of ['no-preference', 'reduce'] as const) {
  test(`search flies to a result's dot and selects it (motion: ${motion})`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: motion });
    await openBrain(page);
    await findNote(page);

    await expect(page).toHaveURL(/#\/mind\/brain$/);
    await expect(chosen(page)).toBeFocused();
    await expect(chosen(page)).toHaveAccessibleName(/column interaction diagram/i);
    await expect(brain(page)).toBeInViewport();
    await expect.poll(() => offCentre(page)).toBeLessThan(2);
    // The sway waits, so the dot stays in the middle; with reduced motion nothing moved to get there.
    await expect.poll(() => asked(page, 200)).toBe(0);
    expect(await offCentre(page)).toBeLessThan(2);
    await checkNoOverflow(page);
    await checkTapTargets(page);
    await checkAccessibility(page);
  });
}

test('search opens the record as before from the 2D map and from the graph', async ({ page }) => {
  await openApp(page, '/#/mind/brain');
  await pick(page, 'Quality', '2D');
  await findNote(page);
  await expect(page).toHaveURL(/#\/notes\/note-2$/);

  await openApp(page, '/#/mind');
  await findNote(page);
  await expect(page).toHaveURL(/#\/notes\/note-2$/);
});
