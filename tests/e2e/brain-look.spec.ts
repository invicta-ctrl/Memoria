// The brain's look: what the dots and the legend say, the AI layer, and pictures of every state. Made-up data only.
import type { Page } from '@playwright/test';
import { madeUp } from './brain-data';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, openApp, test } from './support';

test.use({ sample: false });

interface Dot { id: string; x: number; y: number }

const brain = (page: Page) => page.locator('.mind-canvas');
const dots = (page: Page) => brain(page).evaluate((el) => (el as HTMLElement & { field?: { dots(): Dot[] } }).field?.dots() ?? []);
const states = (page: Page) => page.getByRole('list', { name: 'States' }).getByRole('listitem');
const aiSwitch = (page: Page) => page.getByRole('switch', { name: 'Show AI’s words' });
const pick = (page: Page, group: string, name: string) => page.getByRole('radiogroup', { name: group }).getByText(name, { exact: true }).click();
const show = (page: Page) => brain(page).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
/** The 3D library is large, and a busy test server takes seconds to hand it over. */
const SCENE = { timeout: 20_000 };

/** Gives the app these records as a release from before the database saved them. */
async function give(page: Page, text: string) {
  await page.addInitScript((saved) => {
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      const held = get.call(this, key);
      if (held !== null || key !== 'memoria:data') return held;
      this.setItem(key, saved);
      return saved;
    };
  }, text);
}

async function open(page: Page, count: number, theme: 'light' | 'dark', quality = 'Full') {
  const made = madeUp(count, theme);
  await give(page, made.text);
  await openApp(page, '/#/mind/brain');
  if (count) {
    await pick(page, 'Quality', quality);
    await expect.poll(async () => (await dots(page)).length, SCENE).toBe(made.records - made.counts.ai);
  }
  return { ...made.counts, records: made.records };
}

/** The dot with the most room around it among those wanted, so that a press on it can mean no other. */
async function lone(page: Page, wanted: (id: string) => boolean) {
  const all = await dots(page);
  const { width, height } = await brain(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  const room = (dot: Dot) => Math.min(...all.filter((d) => d.id !== dot.id).map((d) => Math.hypot(d.x - dot.x, d.y - dot.y)));
  return all.filter((d) => wanted(d.id) && d.x > 8 && d.y > 8 && d.x < width - 8 && d.y < height - 8).sort((a, b) => room(b) - room(a))[0]!;
}
/** madeUp numbers its records, and each tenth is one kind. */
const turn = (id: string) => Number(id.split('-').pop()) % 10;

for (const theme of ['dark', 'light'] as const) {
  test(`the legend counts every state, the AI layer is off until asked for, and it all passes, in ${theme}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
    const counts = await open(page, 50, theme);
    await expect(states(page)).toHaveText([`Settled ${counts.settled}`, `Organising ${counts.organising}`, `Orphan ${counts.orphan}`, `AI’s words ${counts.ai} hidden`]);
    // In the whole brain an area's color is a settled record's, so the areas add up to the settled.
    const areas = async () => (await page.getByRole('list', { name: 'Settled, by area' }).getByRole('listitem').allInnerTexts()).reduce((sum, text) => sum + Number(/\d+$/.exec(text.trim())![0]), 0);
    expect(await areas()).toBe(counts.settled);
    await expect(aiSwitch(page)).not.toBeChecked();
    await expect(page.getByText(`${counts.ai} hidden.`)).toBeVisible();
    await expect(brain(page)).toHaveAttribute('aria-label', new RegExp(`${counts.settled} settled, ${counts.organising} organising, ${counts.orphan} orphans, ${counts.ai} AI’s words hidden`));
    await checkNoOverflow(page);
    await checkTapTargets(page);
    await checkAccessibility(page);

    await aiSwitch(page).click();
    await expect(aiSwitch(page)).toBeChecked();
    await expect.poll(async () => (await dots(page)).length).toBe(counts.records);
    await expect(states(page)).toHaveText([`Settled ${counts.settled}`, `Organising ${counts.organising}`, `Orphan ${counts.orphan}`, `AI’s words ${counts.ai}`]);
    await checkNoOverflow(page);
    await checkAccessibility(page);

    await aiSwitch(page).click();
    await expect.poll(async () => (await dots(page)).length).toBe(counts.records - counts.ai);
  });
}

test('a press selects the dot aimed at, in every state, and says how it stands', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const counts = await open(page, 50, 'dark');
  await aiSwitch(page).click();
  await expect.poll(async () => (await dots(page)).length).toBe(counts.records);
  await show(page);
  for (const [wanted, said] of [[5, 'Settled'], [1, 'Organising'], [2, 'Orphan'], [0, 'AI’s words']] as const) {
    const dot = await lone(page, (id) => turn(id) === wanted);
    await brain(page).hover({ position: dot });
    await expect(page.locator('.mind-tip')).toContainText(`, ${said}`);
    await brain(page).click({ position: dot });
    await expect(page.locator('.mind-field [data-node]')).toHaveAttribute('data-node', dot.id);
    await expect(page.getByRole('group', { name: new RegExp(`^Selected node: .*, ${said}$`) })).toBeVisible();
  }
});

test('search flies to a record that is drawn, and opens one that the AI layer hides', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 50, 'dark');
  const find = async (words: string) => {
    await page.keyboard.press('Control+k');
    const sheet = page.getByRole('dialog', { name: 'Search' });
    await sheet.getByRole('searchbox').fill(words);
    const result = sheet.getByRole('link', { name: new RegExp(words) }).first();
    await result.focus();
    await page.keyboard.press('Enter');
    await expect(sheet).toBeHidden();
  };
  await find('Made-up record 2 ');
  await expect(page).toHaveURL(/#\/mind\/brain$/);
  await expect(page.getByRole('group', { name: /^Selected node: / })).toBeFocused();
  await find('Made-up record 10 ');
  await expect(page).toHaveURL(/#\/notes\/made-10$/);
});

test('with motion the field moves, and with reduced motion nothing does', async ({ page }) => {
  const framesAsked = () => brain(page).evaluate((el) => (el as HTMLElement & { framesAsked?: number }).framesAsked ?? 0);
  const asked = async () => {
    const before = await framesAsked();
    await page.waitForTimeout(400);
    return (await framesAsked()) - before;
  };
  await open(page, 50, 'dark');
  await show(page);
  await expect.poll(asked).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Pause motion' }).click();
  await expect.poll(asked).toBe(0);
  await page.getByRole('button', { name: 'Play motion' }).click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await show(page);
  await expect.poll(asked).toBe(0);
  const still = await brain(page).screenshot();
  await page.waitForTimeout(500);
  expect((await brain(page).screenshot()).equals(still)).toBe(true);
});

test('a lost graphics context comes back with the same picture, states and all', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 50, 'dark');
  await aiSwitch(page).click();
  await show(page);
  await page.mouse.move(0, 0);
  const before = await brain(page).screenshot();
  await brain(page).locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    const extension = canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!;
    (window as unknown as { context: typeof extension }).context = extension;
    extension.loseContext();
  });
  const lost = page.getByRole('status').filter({ hasText: 'The 3D view is paused' });
  await expect(lost).toBeVisible();
  await page.evaluate(() => (window as unknown as { context: WEBGL_lose_context }).context.restoreContext());
  await expect(lost).toHaveCount(0);
  await show(page);
  await expect.poll(async () => (await brain(page).screenshot()).equals(before)).toBe(true);
});

test('the 2D map shows the same states, and light quality draws them too', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const counts = await open(page, 50, 'light', '2D');
  const legend = [`Settled ${counts.settled}`, `Organising ${counts.organising}`, `Orphan ${counts.orphan}`, `AI’s words ${counts.ai} hidden`];
  await expect(states(page)).toHaveText(legend);
  await show(page);
  const dot = await lone(page, (id) => turn(id) === 2);
  await brain(page).click({ position: dot });
  await expect(page.getByRole('group', { name: /, Orphan$/ })).toBeVisible();
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
  await pick(page, 'Quality', 'Light');
  await expect.poll(async () => (await dots(page)).length, SCENE).toBe(counts.records - counts.ai);
  await expect(states(page)).toHaveText(legend);
});

for (const theme of ['dark', 'light'] as const) {
  for (const count of [0, 1, 50, 500, 5000]) {
    test(`a picture of ${count} records in ${theme}`, async ({ page }, info) => {
      test.skip(info.project.name === 'ipad', 'pictures are taken at phone and desktop size');
      test.slow(count > 500);
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
      const counts = await open(page, count, theme);
      const path = (name: string) => `test-results/brain/${info.project.name}-${theme}-${name}.png`;
      if (!count) {
        await page.screenshot({ path: path('0') });
        return;
      }
      const picture = async (name: string) => {
        await show(page);
        await page.mouse.move(0, 0);
        await page.locator('.mind-stage').screenshot({ path: path(name) });
      };
      await picture(`${count}`);
      await checkNoOverflow(page);
      if (count < 50) return;
      await aiSwitch(page).click();
      await expect.poll(async () => (await dots(page)).length, SCENE).toBe(counts.records);
      await picture(`${count}-ai`);
      await pick(page, 'Quality', '2D');
      await expect(brain(page)).toHaveAttribute('data-tier', 'flat');
      await picture(`${count}-2d`);
      if (count > 500) return;
      // A picked record's own lines, in both drawings. Each record with a number ending 5 to 9 is held by something.
      await show(page);
      await brain(page).click({ position: await lone(page, (id) => turn(id) >= 5) });
      await expect(page.locator('.mind-field [data-node]')).toHaveCount(1);
      await picture(`${count}-2d-picked`);
      await pick(page, 'Quality', 'Full');
      await expect(brain(page)).toHaveAttribute('data-tier', 'full');
      await expect.poll(async () => (await dots(page)).length, SCENE).toBe(counts.records);
      await picture(`${count}-picked`);
    });
  }
}

for (const motion of ['no-preference', 'reduce'] as const) {
  test(`a note added while the brain is open lights its path for a moment (motion: ${motion})`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: motion });
    await open(page, 50, 'dark');
    // With the sway off, any frame asked for is the signal's.
    if (motion === 'no-preference') await page.getByRole('button', { name: 'Pause motion' }).click();
    await show(page);
    const framesAsked = () => brain(page).evaluate((el) => (el as HTMLElement & { framesAsked?: number }).framesAsked ?? 0);
    await page.waitForTimeout(600);
    const before = await framesAsked();

    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const add = page.getByRole('dialog', { name: 'Add' });
    await add.getByLabel('Note').fill('made up, about [[Made Topic 0]]');
    await add.getByRole('button', { name: 'Save note' }).click();
    await expect(brain(page)).toHaveAttribute('data-signal', /^note:/);
    await show(page);
    const lit = await brain(page).screenshot({ path: `test-results/brain/${info.project.name}-signal-${motion}.png` });
    await expect(brain(page)).not.toHaveAttribute('data-signal', /./, { timeout: 6000 });
    await show(page);
    expect((await brain(page).screenshot()).equals(lit)).toBe(false);
    const asked = (await framesAsked()) - before;
    if (motion === 'reduce') expect(asked).toBe(0);
    else expect(asked).toBeGreaterThan(10);
    await checkNoOverflow(page);
  });
}

test('with the notes that have no links on their own, the counts say they are of the records shown', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const counts = await open(page, 50, 'dark');
  await expect(page.getByText('Counting only the records shown')).toHaveCount(0);
  await page.getByRole('button', { name: /^No links yet/ }).click();
  const shown = Number(/\d+/.exec(await page.getByRole('button', { name: /^No links yet/ }).innerText())![0]);
  expect(shown).toBeLessThan(counts.records);
  await expect(page.getByText(`Counting only the records shown: ${shown}.`)).toBeVisible();
  await expect(brain(page)).toHaveAttribute('aria-label', new RegExp(`Counting only the records shown: ${shown}\\.`));
  // Those on their own are still settled or not by all that is saved.
  await expect(states(page).first()).toHaveText(/^Settled \d+$/);
  await checkNoOverflow(page);
  await checkAccessibility(page);
});

test('the areas say which records they count', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 50, 'dark');
  await expect(page.getByRole('list', { name: 'Settled, by area' })).toBeVisible();
  await expect(page.getByText('Settled, by area', { exact: true })).toBeVisible();
  await pick(page, 'Shape', 'By area');
  await expect(page.getByRole('list', { name: 'By area', exact: true })).toBeVisible();
});

for (const theme of ['dark', 'light'] as const) {
  test(`the colour of an AI’s words is no area’s and stands out from the card, in ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await open(page, 10, theme);
    const found = await page.evaluate(() => {
      const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
      /** A token's colour over what is under it. */
      const paint = (...names: string[]) => {
        context.clearRect(0, 0, 1, 1);
        for (const name of names) {
          context.fillStyle = 'transparent';
          context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name).trim() || 'transparent';
          context.fillRect(0, 0, 1, 1);
        }
        return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
      };
      const light = (rgb: number[]) => rgb.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
      const ratio = (a: number[], b: number[]) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
      const ai = paint('--ai-words');
      const card = paint('--bg', '--row');
      const areas = ['academic', 'kawing', 'astral', 'body', 'mind', 'people', 'none'].map((pillar) => paint(`--pillar-${pillar}`));
      return { onCard: ratio(ai, card), onPage: ratio(ai, paint('--bg')), nearest: Math.min(...areas.map((area) => Math.hypot(...area.map((v, i) => v - ai[i]!)))) };
    });
    expect(found.onCard).toBeGreaterThanOrEqual(3);
    expect(found.onPage).toBeGreaterThanOrEqual(3);
    expect(found.nearest).toBeGreaterThan(40);
  });
}

test('a region can still be opened from the brain, and the drawing’s links are the header’s', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 50, 'dark');
  const links = /(\d+) links?/.exec(await page.locator('.mind-total').innerText())![1];
  await expect(brain(page)).toHaveAttribute('aria-label', new RegExp(`and ${links} links\\.`));

  const regions = page.locator('.mind-regions');
  await expect(regions.getByRole('link').first()).toBeHidden();
  await regions.locator('summary').press('Enter');
  await expect(regions.locator('.row-item')).toHaveCount(7);
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
  await regions.getByRole('link', { name: /^Notes/ }).press('Enter');
  await expect(page).toHaveURL(/#\/notes$/);
});
