import type { Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, heading, homeHeading, openApp, readSaved, test, writeSaved } from './support';

const REGIONS = [
  ['pulse', 'Pulse'],
  ['mind', 'Mind'],
  ['notes', 'Notes'],
  ['body', 'Body'],
  ['rhythm', 'Rhythm'],
  ['focus', 'Focus'],
  ['network', 'Network'],
] as const;

for (const theme of ['dark', 'light'] as const) {
  test(`every screen fits, is reachable by touch and passes WCAG 2.2 AA (${theme})`, async ({ page }, info) => {
    // The theme follows the device until the person picks one.
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
    await openApp(page);

    for (const [name, path] of [['home', '#/'], ['me', '#/me'], ...REGIONS.map(([id]) => [id, `#/${id}`]), ['not-found', '#/nowhere']] as const) {
      await page.goto(`/${path}`);
      await expect(page.locator('h1')).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await checkNoOverflow(page);
      // On a computer Mind has the sizes of Astral Brain's own window, which is worked with a mouse.
      if (name !== 'mind' || info.project.name !== 'desktop') await checkTapTargets(page);
      await checkAccessibility(page);
      await page.screenshot({ path: `test-results/screens/${info.project.name}-${theme}-${name}.png` });
    }

    await openApp(page);
    await page.getByRole('button', { name: 'Core' }).click();
    const sheet = page.getByRole('dialog', { name: 'Core' });
    await expect(sheet).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await page.waitForTimeout(300);
    await checkNoOverflow(page);
    await checkTapTargets(page);
    await checkAccessibility(page);
    await page.screenshot({ path: `test-results/screens/${info.project.name}-${theme}-core.png` });
  });
}

test('home lists the seven regions by name, without the brain names', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('.home-grid a')).toHaveCount(7);
  await expect(page.locator('.home-grid h3')).toHaveText(['Pulse', 'Body', 'Rhythm', 'Focus', 'Network', 'Mind', 'Notes']);
  await expect(page.getByText(/Cortex|Connectome|Gyrus|Ganglia|Hippocampus|Prefrontal/)).toHaveCount(0);
  // The three numbers stand on the page itself, with no box around each.
  await expect(page.locator('.home .stats a').first()).toHaveCSS('box-shadow', 'none');
});

test('the area tiles are read in the order they are seen', async ({ page }) => {
  await openApp(page);
  const seen = await page.locator('.home-grid > li').evaluateAll((tiles) => tiles.map((tile) => {
    const { top, left } = tile.getBoundingClientRect();
    return { top: Math.round(top), left: Math.round(left) };
  }));
  expect(seen).toEqual([...seen].sort((a, b) => a.top - b.top || a.left - b.left));
});

// A fade draws text below AA contrast for a moment, so each value is read the moment the element is added.
test('the bar title and a new place are never drawn faded', async ({ page }) => {
  // Short enough that Home's heading can be scrolled under the bar: on a PC the whole of Home nearly fits.
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 400 });
  await openApp(page);
  const bar = await page.evaluate(() => new Promise<{ opacity: string; glass: string }>((resolve) => {
    const topbar = document.querySelector('.topbar')!;
    new MutationObserver((_, observer) => {
      const title = topbar.querySelector('.topbar-title');
      if (!title) return;
      observer.disconnect();
      resolve({ opacity: getComputedStyle(title).opacity, glass: getComputedStyle(topbar).backgroundColor });
    }).observe(topbar, { childList: true });
    window.scrollTo(0, document.body.scrollHeight);
  }));
  expect(bar.opacity).toBe('1');
  // The glass under the title is already what it will stay.
  await expect(page.locator('.topbar')).toHaveCSS('background-color', bar.glass);

  const entrance = await page.evaluate(() => new Promise<string>((resolve) => {
    const main = document.getElementById('main')!;
    new MutationObserver((_, observer) => {
      const screen = main.querySelector('.screen:not(.home)');
      if (!screen) return;
      observer.disconnect();
      resolve(getComputedStyle(screen).opacity);
    }).observe(main, { childList: true, subtree: true });
    window.location.hash = '#/rhythm';
  }));
  expect(entrance).toBe('1');
});

test('the dock is for narrow screens and the sidebar for wide ones', async ({ page }) => {
  await openApp(page);
  const narrow = (page.viewportSize()?.width ?? 0) < 768;
  await expect(page.locator('.dock')).toBeVisible({ visible: narrow });
  await expect(page.locator('.sidebar')).toBeVisible({ visible: !narrow });
  await expect(page.getByRole('navigation', { name: 'Regions' })).toHaveCount(1);
});

test.describe('the first screens', () => {
  // Without the service worker, every script the page needs is a request the page makes.
  test.use({ serviceWorkers: 'block' });

  /** Counts the scripts holding a 3D library, by the same text the bundle budget looks for. */
  function watch3d(page: Page) {
    const scripts: Promise<string>[] = [];
    page.on('response', (response) => {
      if (!response.url().endsWith('.js')) return;
      const body = response.text();
      // A body still on its way when the test ends must not fail it. One that fails earlier still fails the reads below.
      body.catch(() => {});
      scripts.push(body);
    });
    return async () => (await Promise.all(scripts)).filter((text) => /THREE\.|WebGLRenderer|forceEngine|nodeThreeObject/.test(text)).length;
  }

  test('Home, the profile and Pulse ask for no 3D library or model, and Network does', async ({ page }) => {
    const threeD = watch3d(page);
    const models: string[] = [];
    page.on('request', (request) => { if (request.url().endsWith('.glb')) models.push(request.url()); });
    for (const path of ['/#/', '/#/me', '/#/pulse']) {
      await openApp(page, path);
      await page.waitForLoadState('networkidle');
    }
    expect(await threeD()).toBe(0);
    expect(models).toEqual([]);

    await page.goto('/#/network');
    await expect.poll(threeD).toBeGreaterThan(0);
  });
});

test('every Home box goes into its place', async ({ page }) => {
  await openApp(page);
  const home = async () => {
    await page.goto('/#/');
    await expect(page.locator('.home-grid a')).toHaveCount(7);
  };
  // The whole tile is the target, not just its title.
  for (const [id, name] of REGIONS) {
    await page.locator(`.home-grid .area-${id} .board`).click();
    await expect(heading(page, name)).toBeVisible();
    await home();
  }
  await page.locator('.home-mission .board').click({ position: { x: 8, y: 8 } });
  await expect(heading(page, 'Pulse')).toBeVisible();
  await home();
  const numbers = page.getByRole('list', { name: 'Today in numbers' });
  for (const [label, name] of [['Day streak', 'Rhythm'], ['Due soon', 'Focus'], ['Workouts', 'Body']] as const) {
    await numbers.getByRole('link', { name: new RegExp(label) }).click();
    await expect(heading(page, name)).toBeVisible();
    await home();
  }
  await page.getByRole('link', { name: /, your profile$/ }).click();
  await expect(page).toHaveURL(/#\/me$/);
  await page.getByRole('link', { name: 'Back' }).click();
  await expect(homeHeading(page)).toBeVisible();
});

test("today's workout has the one orange button, and a day done or a rest day has no Start", async ({ page }) => {
  // A Monday morning: Upper A, then BJJ.
  await page.clock.setFixedTime(new Date(2026, 2, 16, 8));
  await openApp(page);
  const hero = page.getByRole('region', { name: "Today's workout" });
  const mark = page.getByRole('button', { name: /^Mark done: / }).first();
  await expect(hero.getByRole('heading', { name: 'Upper A' })).toBeVisible();
  await expect(hero).toContainText(/About \d+ min/);
  await expect(hero.getByRole('link', { name: 'Start Upper A' })).toHaveAttribute('href', '#/body/train/upper-a');
  await expect(page.getByRole('region', { name: 'Up next' }).getByRole('link', { name: 'Log BJJ, 6 to 8 PM' })).toHaveAttribute('href', '#/body/train/bjj-mon');
  await expect(page.locator('main .btn-primary')).toHaveCount(1);
  await expect(mark).toHaveClass(/btn-secondary/);

  const done = (p: number, splitId: string, title: string) => ({ c: 'body.sessions', p, v: { id: `made-${p}`, date: '2026-03-16', completedAt: '2026-03-16T09:00:00.000Z', splitId, type: 'lift', title, sets: [], durationMin: 30, muscles: { chest: 4 }, intensity: 'moderate' } });
  await writeSaved(page, [done(900, 'upper-a', 'Upper A'), done(901, 'bjj-mon', 'BJJ, 6 to 8 PM')]);
  await page.reload();
  await expect(hero.getByRole('heading', { name: 'Done for today' })).toBeVisible();
  await expect(hero.getByRole('link')).toHaveCount(0);
  await expect(hero.getByRole('img', { name: 'Body figure. Worked today: chest.' })).toBeVisible();
  await expect(mark).toHaveClass(/btn-primary/);

  // Nothing is planned before its first day.
  await openApp(page);
  const rows = await readSaved(page, 'body.split');
  await writeSaved(page, rows.map((row) => ({ ...row, v: { ...(row.v as object), since: '2999-01-01' } })));
  await page.clock.setFixedTime(new Date(2026, 2, 17, 8));
  await page.reload();
  await expect(hero.getByRole('heading', { name: 'Rest day' })).toBeVisible();
  await expect(hero.getByRole('link')).toHaveCount(0);
  await expect(hero.getByRole('img', { name: 'Body figure.' })).toBeVisible();
  await checkNoOverflow(page);
  await checkAccessibility(page);
});

test('a very long workout name stays whole on the narrowest screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.clock.setFixedTime(new Date(2026, 2, 16, 8));
  await openApp(page);
  const title = 'Upperbodystrengthandconditioning, the long Monday version';
  const rows = await readSaved(page, 'body.split');
  await writeSaved(page, rows.map((row) => ({ ...row, v: { ...(row.v as object), ...((row.v as { id: string }).id === 'upper-a' && { title }) } })));
  await page.reload();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await checkNoOverflow(page);
  await checkTapTargets(page);
});

test('the mission can be marked done and undone, and an empty day opens Pulse', async ({ page }) => {
  await openApp(page);
  const mission = page.getByRole('region', { name: 'Current mission' });
  await mission.getByRole('button', { name: /^Mark done: / }).click();
  await expect(mission.getByText('Done. Nice work.')).toBeVisible();
  await mission.getByRole('button', { name: /^Undo done: / }).click();
  await expect(mission.getByRole('button', { name: /^Mark done: / })).toBeVisible();

  await writeSaved(page, [{ c: 'priority', p: 0, v: null }]);
  await page.reload();
  await mission.getByRole('link', { name: 'No mission yet' }).click();
  await expect(heading(page, 'Pulse')).toBeVisible();
});

test('completing a task on Home leaves the focus on the list', async ({ page }) => {
  await openApp(page);
  const attention = page.getByRole('region', { name: 'Up next' });
  const checks = attention.getByRole('button', { name: /^Mark done: / });
  const first = await checks.first().getAttribute('aria-label');
  await checks.first().press('Enter');
  await expect(attention.getByRole('button', { name: first!, exact: true })).toHaveCount(0);
  await expect(attention.getByRole('heading', { name: 'Up next' })).toBeFocused();
});

test('navigation is linkable and the back button works', async ({ page }) => {
  await openApp(page);
  await page.locator('.home-grid').getByRole('link', { name: /Body/ }).click();
  await expect(page).toHaveURL(/#\/body$/);
  await expect(heading(page, 'Body')).toBeVisible();
  await expect(page.locator('main')).toBeFocused();
  await expect(page).toHaveTitle('Body · Memoria');

  const nav = page.getByRole('navigation', { name: 'Regions' });
  await nav.getByRole('link', { name: /Focus/ }).click();
  await expect(heading(page, 'Focus')).toBeVisible();
  await expect(nav.getByRole('link', { name: /Focus/ })).toHaveAttribute('aria-current', 'page');

  await page.goBack();
  await expect(heading(page, 'Body')).toBeVisible();
  await page.goBack();
  await expect(heading(page, 'Good morning').or(heading(page, 'Good afternoon')).or(heading(page, 'Good evening'))).toBeVisible();
  await page.goForward();
  await expect(heading(page, 'Body')).toBeVisible();

  await page.goto('/#/network/person/ana');
  await page.reload();
  // Found by its tag, not its role: a region may open a sheet over its heading for a deep link.
  await expect(page.locator('main h1')).toHaveText('Network');
});

test('the narrowest phones reach every region from the tab bar or More', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openApp(page);
  const tabs = page.locator('.dock a, .dock button');
  await expect(tabs).toHaveCount(5);
  for (const tab of [...(await tabs.all()), page.getByRole('button', { name: 'Add' })]) await expect(tab).toBeInViewport({ ratio: 1 });
  await checkNoOverflow(page);
  await checkTapTargets(page);

  const more = page.getByRole('dialog', { name: 'More' });
  await page.locator('.dock').getByRole('button', { name: 'More' }).click();
  await expect(more.getByRole('link')).toHaveText([/^Notes/, /^Rhythm/, /^Mind/, /^Network/]);
  await expect(more.getByRole('button', { name: /^Core/ })).toBeVisible();
  await page.waitForTimeout(500);
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
  await more.getByRole('link', { name: /Rhythm/ }).click();
  await expect(more).toBeHidden();
  await expect(heading(page, 'Rhythm')).toBeVisible();
  await expect(page.locator('main')).toBeFocused();
});

test('the add button captures a note from any screen', async ({ page }) => {
  await openApp(page, '/#/body');
  const add = page.getByRole('button', { name: 'Add', exact: true });
  const sheet = page.getByRole('dialog', { name: 'Add' });
  await add.click();
  // Ready to type, with nothing more to press.
  await expect(sheet.getByLabel('Note')).toBeFocused();
  await expect(page.locator('.keyboard-hold')).toHaveCount(0);
  await page.waitForTimeout(500);
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
  await sheet.getByRole('button', { name: 'Save note' }).click();
  await expect(sheet.getByRole('alert')).not.toBeEmpty();
  await sheet.getByLabel('Note').fill('captured from the plus button');
  await sheet.getByRole('button', { name: 'Save note' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: 'Saved to Notes' })).toBeVisible();
  await expect(add).toBeFocused();
  await checkTapTargets(page);
  await checkAccessibility(page);

  // Taking it back opens the box with the words still in it.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(sheet.getByLabel('Note')).toHaveValue('captured from the plus button');
  await expect(sheet.getByLabel('Note')).toBeFocused();
  expect(JSON.stringify(await readSaved(page, 'notes'))).not.toContain('captured from the plus button');
  await sheet.getByRole('button', { name: 'Save note' }).click();
  await expect(sheet).toBeHidden();
  await page.goto('/#/notes/all');
  await expect(page.getByText('captured from the plus button').first()).toBeVisible();
});

test('the Core sheet closes with Escape, its button or back, and returns focus', async ({ page }) => {
  await openApp(page, '/#/notes/all');
  const pill = page.getByRole('button', { name: 'Core' });
  const sheet = page.getByRole('dialog', { name: 'Core' });
  for (const close of [() => page.keyboard.press('Escape'), () => sheet.getByRole('button', { name: 'Close' }).click(), () => page.goBack()]) {
    await pill.click();
    await expect(sheet).toBeVisible();
    await expect(page).toHaveURL(/#\/notes\/all\?core$/);
    await close();
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/#\/notes\/all$/);
    await expect(heading(page, 'Notes')).toBeVisible();
  }
  await pill.click();
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(pill).toBeFocused();
});

test('the chosen appearance is kept and System follows the device', async ({ page }) => {
  await openApp(page, '/#/?core');
  const sheet = page.getByRole('dialog', { name: 'Core' });
  await sheet.getByText('Light', { exact: true }).click();
  // The device is light too, so the choice is what says that it was saved.
  await expect(sheet.getByRole('radio', { name: 'Light' })).toBeChecked();
  // The app opened following the device, and must have stopped.
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  expect(await page.locator('html').getAttribute('data-theme')).toBe('light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  await page.getByRole('dialog').getByText('System', { exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  // The choice holds on every screen.
  await page.getByRole('dialog').getByText('Light', { exact: true }).click();
  await expect(sheet.getByRole('radio', { name: 'Light' })).toBeChecked();
  await page.emulateMedia({ colorScheme: 'dark' });
  for (const [hash, theme] of [['#/notes', 'light'], ['#/', 'light'], ['#/me', 'light']] as const) {
    await page.goto(`/${hash}`);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  }
});

test('glass can be turned off on this device, and stays off', async ({ page }) => {
  await openApp(page);
  const blur = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--blur').trim());
  expect(await blur()).not.toBe('none');
  await page.getByRole('button', { name: 'Core' }).click();
  await page.getByRole('switch', { name: 'Reduce transparency' }).click();
  expect(await blur()).toBe('none');
  await checkAccessibility(page);
  // Core has an address, so a reload opens it again.
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Reduce transparency' })).toBeChecked();
  expect(await blur()).toBe('none');
});

test('damaged saved data is kept aside and said so', async ({ page }) => {
  await openApp(page);
  await writeSaved(page, [{ c: 'settings', p: 0, v: 'broken' }]);
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Saved data could not be read');
  const [now] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save the copy' }).click()]);
  expect(now.suggestedFilename()).toBe('memoria-unreadable-copy.json');
  // The warning goes with the next opening; the copy does not.
  await page.reload();
  await expect(homeHeading(page)).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Core' }).click();
  await page.getByRole('button', { name: /^Replaced copies/ }).click();
  await page.getByRole('button', { name: /^Saved data that could not be read/ }).click();
  const [later] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save the unreadable copy' }).click()]);
  expect(later.suggestedFilename()).toBe('memoria-unreadable-copy.json');
});

test('a sheet takes the focus and gives it back', async ({ page }) => {
  await openApp(page, '/#/notes/all');
  const pill = page.getByRole('button', { name: 'Core' });
  await pill.press('Enter');
  const sheet = page.getByRole('dialog', { name: 'Core' });
  await expect(sheet).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(pill).toBeFocused();
});

test('Home links a due run and a task to their own screens, and a finished task can be undone', async ({ page }) => {
  // A Saturday noon: the interval run is set and unlogged, and sample tasks are due.
  await page.clock.setFixedTime(new Date(2026, 2, 14, 12));
  await openApp(page);
  const attention = page.getByRole('region', { name: 'Up next' });
  const hero = page.getByRole('region', { name: "Today's workout" });
  await expect(hero.getByRole('link', { name: 'Start Interval run' })).toHaveAttribute('href', '#/body/train/run-intervals');
  await expect(hero).toContainText('6 km at 06:00');
  await expect(hero.getByRole('img', { name: 'Figure mid-stride in a run.' })).toBeVisible();
  await expect(attention.getByText('Interval run')).toHaveCount(0);

  const check = attention.getByRole('button', { name: /^Mark done: / }).first();
  const title = (await check.getAttribute('aria-label'))!.replace('Mark done: ', '');
  await expect(attention.getByRole('link', { name: title })).toHaveAttribute('href', /^#\/focus\/task\/[^/]+$/);
  await check.click();
  await expect(attention.getByRole('status')).toHaveText(`Finished: ${title}`);
  await expect(attention.getByRole('button', { name: `Mark done: ${title}`, exact: true })).toHaveCount(0);
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);

  await attention.getByRole('button', { name: `Undo: ${title}`, exact: true }).click();
  await expect(attention.getByRole('button', { name: `Mark done: ${title}`, exact: true })).toBeVisible();
  await expect(attention.getByRole('status')).toBeEmpty();
  await expect(attention.getByRole('heading', { name: 'Up next' })).toBeFocused();
});

// The closing Add sheet hands the focus to the page after the form has taken it, so the form must end up with it.
const SHORTCUTS = [
  { name: 'Voice note', area: 'notes', url: /#\/notes\/voice$/, field: (page: Page) => page.getByRole('button', { name: 'Start recording' }) },
  { name: 'Log sleep', area: 'pulse', url: /#\/pulse\/sleep$/, field: (page: Page) => page.getByLabel('Hours slept last night') },
  { name: 'New task', area: 'focus', url: /#\/focus\/new$/, field: (page: Page) => page.getByRole('dialog', { name: 'New task' }).getByLabel('Project') },
];

for (const { name, area, url, field } of SHORTCUTS) {
  test(`the Add sheet's ${name} lands on its control, from another screen and from its own`, async ({ page }) => {
    await page.addInitScript(() => {
      const spy = window as unknown as { micAsks: number };
      spy.micAsks = 0;
      navigator.mediaDevices.getUserMedia = async () => {
        spy.micAsks += 1;
        throw new DOMException('no', 'NotAllowedError');
      };
    });
    await openApp(page, '/#/body');
    for (const from of ['body', area]) {
      await page.evaluate((hash) => { location.hash = hash; }, `#/${from}`);
      await expect(page.locator('main h1')).toHaveText(new RegExp(`^${from}$`, 'i'));
      await page.getByRole('button', { name: 'Add', exact: true }).click();
      await page.getByRole('dialog', { name: 'Add' }).getByRole('link', { name }).click();
      await expect(page).toHaveURL(url);
      await expect(page.getByRole('dialog', { name: 'Add' })).toBeHidden();
      await expect(field(page)).toBeFocused();
      // Still there once every sheet has finished moving.
      await page.waitForTimeout(700);
      await expect(field(page)).toBeFocused();

      if (area === 'pulse') await page.getByRole('region', { name: 'Sleep' }).getByRole('button', { name: 'Cancel' }).click();
      else await page.keyboard.press('Escape');
      await expect(page).toHaveURL(new RegExp(`#/${area}$`));
      await page.goBack();
      await expect(page).toHaveURL(new RegExp(`#/${from}$`));
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(field(page)).toHaveCount(0);
    }
    expect(await page.evaluate(() => (window as unknown as { micAsks: number }).micAsks)).toBe(0);
  });
}

