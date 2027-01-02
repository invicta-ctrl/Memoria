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

const apps = (page: Page) => page.getByRole('navigation', { name: 'Apps' });

test('the launcher has one icon for each app, large enough and named, without the brain names', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('.app-icon b')).toHaveText(['Pulse', 'Mind', 'Notes', 'Body', 'Rhythm', 'Focus', 'Network', 'Profile', 'Core']);
  for (const tile of await page.locator('.app-tile').all()) expect((await tile.boundingBox())!.width).toBeGreaterThanOrEqual(68);
  await expect(page.getByText(/Cortex|Connectome|Gyrus|Ganglia|Hippocampus|Prefrontal/)).toHaveCount(0);
  // Nothing of an open app's frame stands here.
  await expect(page.getByRole('link', { name: 'All apps' })).toHaveCount(0);
  await expect(page.locator('.topbar')).toHaveCount(0);
});

// A fade draws text below AA contrast for a moment, so each value is read the moment the element is added.
test('the bar title and a new place are never drawn faded', async ({ page }) => {
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 400 });
  await openApp(page, '/#/pulse');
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
      const screen = main.querySelector('.screen:not(.pulse)');
      if (!screen) return;
      observer.disconnect();
      resolve(getComputedStyle(screen).opacity);
    }).observe(main, { childList: true, subtree: true });
    window.location.hash = '#/rhythm';
  }));
  expect(entrance).toBe('1');
});

test('an open app has its own bar with its own screens, at the bottom of a phone and at the top of a wide screen', async ({ page }) => {
  await openApp(page, '/#/body');
  const bar = page.getByRole('navigation', { name: 'Body', exact: true });
  await expect(bar.getByRole('link')).toHaveText(['Apps', 'Today', 'Train', 'Eat', 'Progress']);
  await expect(page.getByRole('navigation', { name: 'Apps' })).toHaveCount(0);
  const narrow = page.viewportSize()!.width < 768;
  const { y } = (await bar.boundingBox())!;
  expect(y > page.viewportSize()!.height / 2).toBe(narrow);
  // None of it lies under the buttons at its end.
  const ends = await page.evaluate(() => ({ bar: document.querySelector('.dock ul')!.getBoundingClientRect().right, next: Math.min(...[...document.querySelectorAll('.fab, .search-button')].filter((el) => Math.abs(el.getBoundingClientRect().top - document.querySelector('.dock')!.getBoundingClientRect().top) < 20).map((el) => el.getBoundingClientRect().left)) }));
  expect(ends.bar).toBeLessThan(ends.next);

  // Its screens take each other's place, so Back leaves the app.
  await page.goto('/#/');
  await apps(page).getByRole('link', { name: /^Body/ }).click();
  await bar.getByRole('link', { name: 'Train' }).click();
  await expect(page).toHaveURL(/#\/body\/train$/);
  await expect(bar.getByRole('link', { name: 'Train' })).toHaveAttribute('aria-current', 'page');
  await bar.getByRole('link', { name: 'Eat' }).click();
  await expect(page).toHaveURL(/#\/body\/fuel$/);
  await page.goBack();
  await expect(homeHeading(page)).toBeVisible();
});

test('an app that fails leaves the launcher and the other apps working', async ({ page, errors }) => {
  await page.route(/\/assets\/rhythm-[^/]+\.js$/, (route) => route.abort());
  await openApp(page);
  await apps(page).getByRole('link', { name: /^Rhythm/ }).click();
  await expect(page.getByRole('alert')).toContainText('Your other apps still work.');
  await page.getByRole('link', { name: 'All apps' }).click();
  await apps(page).getByRole('link', { name: /^Notes/ }).click();
  await expect(heading(page, 'Notes')).toBeVisible();
  expect(errors.length).toBeGreaterThan(0);
  errors.splice(0, errors.length);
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

  test('the launcher, the profile and Pulse ask for no 3D library or model, and Network does', async ({ page }) => {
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

test('every icon opens its app, and Apps comes back', async ({ page }) => {
  await openApp(page);
  for (const [id, name] of REGIONS) {
    await page.locator(`.app-icon[data-area="${id}"] .app-tile`).click();
    await expect(page).toHaveURL(new RegExp(`#/${id}$`));
    await expect(page.locator('main h1')).toHaveText(new RegExp(name));
    await page.getByRole('link', { name: 'All apps' }).click();
    await expect(homeHeading(page)).toBeVisible();
  }
  await apps(page).getByRole('link', { name: 'Profile' }).click();
  await expect(page).toHaveURL(/#\/me$/);
  await page.getByRole('link', { name: 'All apps' }).click();
  await apps(page).getByRole('button', { name: 'Core' }).click();
  await expect(page.getByRole('dialog', { name: 'Core' })).toBeVisible();
});

const todayCard = (page: Page) => page.getByRole('region', { name: 'Today' });

test('the launcher starts the next workout, and has no Start on a day done', async ({ page }) => {
  // A Monday morning: Upper A, then BJJ.
  await page.clock.setFixedTime(new Date(2026, 2, 16, 8));
  await openApp(page);
  await expect(todayCard(page)).toContainText(/Upper A.*About \d+ min/);
  await expect(todayCard(page).getByRole('link', { name: 'Start Upper A' })).toHaveAttribute('href', '#/body/train/upper-a');
  await expect(page.locator('main .btn-primary')).toHaveCount(1);

  const done = (p: number, splitId: string, title: string) => ({ c: 'body.sessions', p, v: { id: `made-${p}`, date: '2026-03-16', completedAt: '2026-03-16T09:00:00.000Z', splitId, type: 'lift', title, sets: [], durationMin: 30, muscles: { chest: 4 }, intensity: 'moderate' } });
  await writeSaved(page, [done(900, 'upper-a', 'Upper A')]);
  await page.reload();
  await expect(todayCard(page).getByRole('link', { name: /^Start BJJ/ })).toBeVisible();
  await writeSaved(page, [done(901, 'bjj-mon', 'BJJ, 6 to 8 PM')]);
  await page.reload();
  await expect(page.getByText('Nicely done')).toBeVisible();
  await expect(todayCard(page).getByRole('link', { name: /^Start/ })).toHaveCount(0);

  // A Saturday noon: the interval run.
  await page.clock.setFixedTime(new Date(2026, 2, 21, 12));
  await page.reload();
  await expect(todayCard(page).getByRole('link', { name: 'Start Interval run' })).toHaveAttribute('href', '#/body/train/run-intervals');
  await expect(todayCard(page)).toContainText('6 km at 06:00');
  await checkNoOverflow(page);
  await checkAccessibility(page);
});

test('a very long workout name fits the narrowest screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.clock.setFixedTime(new Date(2026, 2, 16, 8));
  await openApp(page);
  const title = 'Upperbodystrengthandconditioning, the long Monday version';
  const rows = await readSaved(page, 'body.split');
  await writeSaved(page, rows.map((row) => ({ ...row, v: { ...(row.v as object), ...((row.v as { id: string }).id === 'upper-a' && { title }) } })));
  await page.reload();
  await expect(todayCard(page).getByText(title)).toBeVisible();
  await checkNoOverflow(page);
  await checkTapTargets(page);
});

test('the mission can be marked done and undone, and an empty day opens Pulse', async ({ page }) => {
  await openApp(page);
  const check = todayCard(page).getByRole('button', { name: /^Done: / });
  await expect(check).toHaveAttribute('aria-pressed', 'false');
  await check.click();
  await expect(check).toHaveAttribute('aria-pressed', 'true');
  await expect(todayCard(page)).toContainText('Done. Nice work.');
  await check.click();
  await expect(check).toHaveAttribute('aria-pressed', 'false');

  await writeSaved(page, [{ c: 'priority', p: 0, v: null }]);
  await page.reload();
  await todayCard(page).getByRole('link', { name: 'Pick your one thing for today' }).click();
  await expect(heading(page, 'Pulse')).toBeVisible();
});

test('navigation is linkable and the back button works', async ({ page }) => {
  await openApp(page);
  await apps(page).getByRole('link', { name: /^Body/ }).click();
  await expect(page).toHaveURL(/#\/body$/);
  await expect(heading(page, 'Body')).toBeVisible();
  await expect(page.locator('main')).toBeFocused();
  await expect(page).toHaveTitle('Body · Memoria');

  await page.goBack();
  await expect(heading(page, 'Good morning').or(heading(page, 'Good afternoon')).or(heading(page, 'Good evening'))).toBeVisible();
  await page.goForward();
  await expect(heading(page, 'Body')).toBeVisible();

  await page.goto('/#/network/person/ana');
  await page.reload();
  // Found by its tag, not its role: a region may open a sheet over its heading for a deep link.
  await expect(page.locator('main h1')).toHaveText('Network');
});

test('the narrowest phones reach every app, and every screen of the widest one', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openApp(page);
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
  await expect(page.locator('.app-icon')).toHaveCount(9);

  await page.goto('/#/focus');
  await expect(heading(page, 'Focus')).toBeVisible();
  const links = page.getByRole('navigation', { name: 'Focus', exact: true }).getByRole('link');
  await expect(links).toHaveCount(5);
  for (const link of [...(await links.all()), page.getByRole('button', { name: 'Add', exact: true })]) await expect(link).toBeInViewport({ ratio: 1 });
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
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

