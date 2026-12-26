import type { Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, heading, openApp, test } from './support';

const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
const meter = (page: Page, name: string) => page.getByRole('meter', { name });
const now = async (page: Page, name: string) => Number(await meter(page, name).getAttribute('aria-valuenow'));
const checkAll = async (page: Page) => {
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
};

/** A Wednesday noon: Upper B at 07:00 and BJJ at 18:00 are set, and nothing is logged yet. */
const wednesday = (page: Page) => page.clock.setFixedTime(new Date(2026, 2, 11, 12));

test('four tabs that have links, and Train holds the weekly plan', async ({ page }) => {
  await openApp(page, '/#/body');
  await expect(heading(page, 'Body')).toBeVisible();
  await expect(tab(page, 'Today')).toHaveAttribute('aria-selected', 'true');
  await tab(page, 'Train').click();
  await expect(page).toHaveURL(/#\/body\/train$/);
  const plan = page.getByRole('region', { name: 'The weekly plan' });
  for (const name of ['Upper A', 'Upper B', 'Upper C', 'Lower A', 'Lower B', 'Easy run', 'Tempo run', 'Interval run', 'Long run']) await expect(plan.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  await expect(plan.getByRole('link', { name: /BJJ/ })).toHaveCount(3);
  await tab(page, 'Eat').click();
  await expect(page).toHaveURL(/#\/body\/fuel$/);
  await page.reload();
  await expect(tab(page, 'Eat')).toHaveAttribute('aria-selected', 'true');
});

test('Today is the day in time order, and its next session starts from there', async ({ page }) => {
  await wednesday(page);
  await openApp(page, '/#/body');
  const day = page.getByRole('region', { name: 'The day in time order' }).getByRole('listitem');
  const times = await day.locator('time').allInnerTexts();
  expect(times.length).toBeGreaterThan(2);
  expect([...times].sort()).toEqual(times);
  await expect(page.getByText('sessions', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Start Upper B' }).click();
  await expect(page).toHaveURL(/#\/body\/train\/upper-b$/);
  await page.getByRole('button', { name: 'Overhead press set 1 done' }).click();
  await page.getByRole('radio', { name: '7', exact: true }).check();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByText('Upper B saved with 1 set.')).toBeVisible();
  await tab(page, 'Today').click();
  await expect(day.getByRole('link', { name: /Upper B/ })).toContainText('Done');
  await expect(page.getByRole('link', { name: 'Start Upper B' })).toHaveCount(0);
});

test('a session moves to another day, comes back, and can be let go', async ({ page }) => {
  await wednesday(page);
  await openApp(page, '/#/body');
  const sheet = page.getByRole('dialog', { name: 'Upper B' });
  const change = page.getByRole('button', { name: 'Change Upper B' });
  await change.click();
  await page.waitForTimeout(500);
  await checkAll(page);
  await sheet.getByRole('button', { name: /^Saturday/ }).click();
  await expect(sheet).toBeHidden();
  await expect(change).toHaveCount(0);
  await tab(page, 'Train').click();
  const row = page.getByRole('region', { name: 'The weekly plan' }).getByRole('listitem').filter({ hasText: 'Upper B' });
  await expect(row).toContainText('Saturday');
  // Once it is back on today, the next-session card has the same button, so ask for the plan's.
  const inPlan = row.getByRole('button', { name: 'Change Upper B' });
  await inPlan.click();
  await sheet.getByRole('button', { name: 'Back to Wednesday' }).click();
  await expect(sheet).toBeHidden();
  await expect(row).not.toContainText('Saturday');
  await inPlan.click();
  await sheet.getByRole('button', { name: 'Let it go' }).click();
  await expect(sheet).toBeHidden();
  await expect(row).toContainText('Let go');
  await expect(page.getByText(/1 let go/)).toBeVisible();
});

test('a run is typed in, a likely duplicate is caught, and it can be changed and deleted', async ({ page }) => {
  await wednesday(page);
  await openApp(page, '/#/body/run');
  const sheet = page.getByRole('dialog');
  const fill = async () => {
    await sheet.getByLabel('Start').fill('06:40');
    await sheet.getByLabel('Distance (km)').fill('5');
    await sheet.getByLabel('Time (min:sec)').fill('31:40');
  };
  await expect(sheet.getByRole('heading', { name: 'Add a run' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Save run' }).click();
  await expect(sheet.getByRole('alert').filter({ hasText: 'distance and a time' })).toBeVisible();
  await fill();
  await expect(sheet.getByText('Pace 6:20 /km')).toBeVisible();
  await page.waitForTimeout(500);
  await checkAll(page);
  await sheet.getByRole('button', { name: 'Save run' }).click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/#\/body\/train$/);
  const row = page.getByRole('link', { name: /Run · 5 km.*06:40/ });
  await expect(row).toHaveCount(1);

  await page.getByRole('link', { name: 'Add a run' }).click();
  await fill();
  await sheet.getByRole('button', { name: 'Save run' }).click();
  await expect(sheet.getByText('You may have this one already')).toBeVisible();
  await sheet.getByRole('button', { name: 'Replace' }).click();
  await expect(sheet).toBeHidden();
  await expect(row).toHaveCount(1);

  await row.click();
  await sheet.getByLabel('Distance (km)').fill('6');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toBeHidden();
  await page.getByRole('link', { name: /Run · 6 km/ }).click();
  await sheet.getByRole('button', { name: 'Delete this workout' }).click();
  await sheet.getByRole('button', { name: 'Delete for good' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('link', { name: /Run · 6 km/ })).toHaveCount(0);
});

test('a change can be undone, recovery corrected, and a pattern turned off', async ({ page }) => {
  await wednesday(page);
  await openApp(page, '/#/body');
  const changed = page.getByRole('region', { name: 'Changed for you' });
  const undo = changed.getByRole('button', { name: /^Undo / });
  const before = await undo.count();
  expect(before).toBeGreaterThan(0);
  const name = (await undo.first().getAttribute('aria-label'))!;
  await undo.first().click();
  await expect(changed.getByRole('button', { name, exact: true })).toHaveCount(0);

  const recovery = page.getByRole('region', { name: 'Recovery' });
  await recovery.getByRole('button', { name: 'Correct' }).click();
  await recovery.getByRole('radiogroup', { name: 'Legs' }).getByText('Sore', { exact: true }).click();
  await expect(recovery.getByRole('listitem').filter({ hasText: 'Legs' })).toContainText('Still recovering, you said');
  await checkAll(page);

  await page.getByRole('link', { name: /What I’ve learned/ }).click();
  await expect(heading(page, 'What I’ve learned')).toBeVisible();
  await page.getByRole('switch', { name: 'Loads follow your last sets' }).click();
  await expect(page.getByText('Off, so it changes nothing.')).toBeVisible();
  await checkAll(page);
  await page.getByRole('link', { name: 'Body', exact: true }).last().click();
  await expect(page.getByRole('button', { name: /^Undo / })).toHaveCount(0);
});

test('Eat shows the calories left', async ({ page }) => {
  await wednesday(page);
  await page.goto('/#/body/fuel');
  const fuel = page.getByRole('region', { name: 'Fuel left today' }).locator('.hero-number');
  const before = await fuel.innerText();
  await page.getByRole('button', { name: /Three boiled eggs/ }).filter({ hasText: '230 kcal' }).click();
  await expect(fuel).not.toHaveText(before);
});

test('logs a lift with a rest timer and reaches Rhythm', async ({ page }) => {
  await page.clock.install();
  await openApp(page, '/#/body/train/upper-a');
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'at least one set' })).toBeVisible();

  await page.getByRole('button', { name: 'Bench press set 1 done' }).click();
  const rest = page.getByRole('timer', { name: 'Rest left' });
  await expect(rest).toHaveText(/^1:(30|29)$/);
  await checkAll(page);
  await page.clock.fastForward(91_000);
  await expect(page.getByText('Rest over. Next set.')).toBeVisible();

  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByText('Upper A saved with 1 set.')).toBeVisible();
  await page.goto('/#/rhythm');
  await expect(page.getByRole('button', { name: 'Train', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('a BJJ class raises the current week on the body', async ({ page }) => {
  const back = () => page.getByRole('listitem').filter({ hasText: /^Back/ });
  const count = async () => Number(/([\d.]+) sets?$/.exec((await back().innerText()).trim())?.[1]);
  await openApp(page, '/#/body/3d');
  const before = await count();
  await page.goto('/#/body/train/bjj-mon');
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByText(/BJJ, 6 to 8 PM saved/)).toBeVisible();
  await tab(page, 'Progress').click();
  await expect.poll(count).toBe(before + 2);
});

test('a run needs a time, and heat adjust slows the aim', async ({ page }) => {
  await openApp(page, '/#/body/train/run-easy');
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'distance and a time' })).toBeVisible();
  await page.getByRole('switch', { name: 'Pampanga Heat Adjust' }).click();
  await expect(page.getByText(/Run 7% slower today/)).toBeVisible();
  await checkAll(page);
  await page.getByLabel('Minutes').fill('32');
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByText('Easy run saved.')).toBeVisible();
});

test('a usual logs in one tap and can be removed', async ({ page }) => {
  await openApp(page, '/#/body/fuel');
  await page.getByText('Heavy', { exact: true }).click();
  await expect(meter(page, 'Calories')).toHaveAttribute('aria-valuemax', '2000');
  const before = await now(page, 'Calories');
  await page.getByRole('button', { name: /Three boiled eggs/ }).filter({ hasText: '230 kcal' }).click();
  await expect(page.getByText('Three boiled eggs logged.')).toBeVisible();
  await expect(meter(page, 'Calories')).toHaveAttribute('aria-valuenow', String(before + 230));
  await checkAll(page);
  await page.getByRole('button', { name: 'Remove Three boiled eggs' }).click();
  await expect(meter(page, 'Calories')).toHaveAttribute('aria-valuenow', String(before));
});

test('the 3D tab scrubs weeks and saves this month', async ({ page }) => {
  await openApp(page, '/#/body/3d');
  await expect(page.getByRole('img', { name: /3D body\./ })).toBeVisible();
  await expect(page.locator('.body-canvas canvas')).toHaveCount(1);
  const week = page.getByRole('slider', { name: /Week/ });
  const last = await week.getAttribute('aria-valuetext');
  await week.press('ArrowLeft');
  await expect(week).not.toHaveAttribute('aria-valuetext', last!);
  await page.getByRole('slider', { name: 'Muscle' }).press('ArrowRight');
  await page.getByRole('button', { name: /^Save / }).click();
  await expect(page.getByRole('status').filter({ hasText: 'saved' })).toBeVisible();
  await checkAll(page);
  await tab(page, 'Train').click();
  await expect(page.locator('canvas')).toHaveCount(0);
});

test('draws the flat view without WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === 'webgl2' ? null : (original as (...args: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof original;
  });
  await openApp(page, '/#/body/3d');
  await expect(page.getByRole('img', { name: /Front view\./ })).toBeVisible();
  await expect(page.getByRole('img', { name: /Back view\./ })).toBeVisible();
  await checkAll(page);
});

test('loads three only when Progress opens', async ({ page }) => {
  const rig: string[] = [];
  page.on('request', (request) => { if (/\/assets\/rig-/.test(request.url())) rig.push(request.url()); });
  await openApp(page, '/#/body');
  await page.waitForLoadState('networkidle');
  expect(rig).toEqual([]);
});

for (const scheme of ['dark', 'light'] as const) {
  test(`every tab fits and passes WCAG 2.2 AA (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
    await openApp(page, '/#/?core');
    await page.getByRole('dialog').getByText('System', { exact: true }).click();
    for (const [path, name] of [['/#/body', 'today'], ['/#/body/train', 'train'], ['/#/body/learned', 'learned'], ['/#/body/train/upper-a', 'logger'], ['/#/body/fuel', 'fuel'], ['/#/body/3d', '3d']] as const) {
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      if (name === '3d') await expect(page.locator('.body-canvas canvas')).toHaveCount(1);
      await checkAll(page);
      await page.screenshot({ path: `test-results/screens/${test.info().project.name}-${scheme}-body-${name}.png`, fullPage: true });
    }
  });
}

test('the monthly shape follows the saved data after a reset', async ({ page }) => {
  await openApp(page, '/#/body/3d');
  const height = page.getByLabel('Height (cm)');
  const sample = await height.inputValue();
  await height.fill('199');
  await page.getByRole('button', { name: /^Save / }).click();
  await expect(page.getByRole('status').filter({ hasText: 'saved.' })).toBeVisible();

  // The Core sheet opens over the screen, which stays mounted.
  await page.goto('/#/body/3d?core');
  const sheet = page.getByRole('dialog', { name: 'Core' });
  await sheet.getByRole('button', { name: 'Reset sample data' }).click();
  await sheet.getByRole('button', { name: 'Delete and reset' }).click();
  await expect(sheet.getByText('Sample data restored.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(height).toHaveValue(sample);
});
