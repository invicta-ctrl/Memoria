import type { Locator, Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, heading, openApp, test, screenLink } from './support';

// A Wednesday at noon, so the week has days behind it and ahead, and all ten sample habits are planned.
const NOON = new Date(2026, 2, 11, 12);

const open = async (page: Page, path = '/#/rhythm') => {
  await page.clock.setFixedTime(NOON);
  await openApp(page, path);
};
const rows = (page: Page) => page.getByRole('list', { name: 'Habits' }).getByRole('listitem');
/** The button that opens a habit, named by the habit alone. */
const habit = (page: Page, name: string) => page.getByRole('list', { name: 'Habits' }).getByRole('button', { name, exact: true });
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const sheet = (page: Page) => page.getByRole('dialog');
const closeSheet = async (page: Page) => {
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  await expect(sheet(page)).toBeHidden();
};
const amount = (at: Locator, value: string) => at.getByRole('button', { name: `${value}, type the amount` });
const checkPage = async (page: Page) => {
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
};

test('shows the heading, the week and a row for each habit of the day', async ({ page }) => {
  await open(page);
  await expect(heading(page, 'Rhythm')).toBeVisible();
  await expect(page.getByText('10 left today')).toBeVisible();
  await expect(page.getByText('0 of 10 habits done')).toBeVisible();
  const week = page.getByRole('list', { name: 'This week' });
  await expect(week.getByRole('listitem')).toHaveCount(7);
  // Days to come cannot be picked.
  await expect(week.getByRole('button')).toHaveCount(3);
  await expect(rows(page)).toHaveCount(10);
  await expect(habit(page, 'Drink water')).toHaveAccessibleDescription(/Every day, 1\.75 of 3 L\s+Not done, \d+ days? streak/);
  await expect(page.getByRole('region', { name: 'Mental reset' })).toContainText('No resets yet today');
});

test('adds steps to done and undoes them, and the change survives a reload', async ({ page }) => {
  await open(page);
  await habit(page, 'Drink water').click();
  const at = sheet(page);
  const undo = at.getByRole('button', { name: 'Undo' });
  await expect(undo).toBeDisabled();
  await at.getByRole('button', { name: 'Add 0.25 L' }).click();
  await at.getByRole('button', { name: 'Add 0.25 L' }).click();
  await expect(amount(at, '2.25')).toBeVisible();
  await undo.click();
  await expect(amount(at, '2')).toBeVisible();
  await undo.click();
  await expect(amount(at, '1.75')).toBeVisible();
  await expect(undo).toBeDisabled();

  await at.getByRole('button', { name: '+1.25 L to finish' }).click();
  await expect(at.getByText('Done', { exact: true })).toBeVisible();
  await expect(amount(at, '3')).toBeVisible();
  await undo.click();
  await expect(amount(at, '1.75')).toBeVisible();
  await at.getByRole('button', { name: 'Take away 0.25 L' }).click();
  await expect(amount(at, '1.5')).toBeVisible();
  await closeSheet(page);

  // One tap of the round button adds a step, and the last one only what is left.
  for (let i = 0; i < 6; i += 1) await button(page, /^Add .* L to Drink water$/).click();
  await expect(habit(page, 'Drink water')).toHaveAccessibleDescription(/3 L done\s+Done/);
  await expect(page.getByText('9 left today')).toBeVisible();
  await page.reload();
  await expect(button(page, 'Drink water: done, open')).toBeVisible();
});

test('takes a typed amount and refuses one out of range', async ({ page }) => {
  await open(page);
  await habit(page, 'Drink water').click();
  const at = sheet(page);
  await amount(at, '1.75').click();
  const box = at.getByRole('textbox', { name: 'Amount in L' });
  await expect(box).toHaveAttribute('inputmode', 'decimal');
  await box.fill('2.5');
  await box.press('Enter');
  await expect(amount(at, '2.5')).toBeFocused();
  await amount(at, '2.5').click();
  await box.fill('-1');
  await box.press('Enter');
  await expect(at.getByRole('alert').filter({ hasText: 'from 0 to 100,000' })).toBeVisible();
  await expect(amount(at, '2.5')).toBeVisible();
  await checkPage(page);
});

test('a skip keeps the streak, and a past day can be corrected', async ({ page }) => {
  await open(page);
  const read = habit(page, 'Read');
  const streak = /(\d+) days? streak/.exec((await rows(page).filter({ has: page.getByRole('button', { name: 'Read', exact: true }) }).textContent())!)![1];
  await read.click();
  await sheet(page).getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(sheet(page).getByRole('button', { name: 'Don’t skip' })).toBeVisible();
  await closeSheet(page);
  await expect(read).toHaveAccessibleDescription(new RegExp(`Every day, skipped\\s+Skipped, ${streak} days? streak`));
  await expect(page.getByText('9 left today')).toBeVisible();

  await button(page, /^Tuesday 10,/).click();
  await expect(page.getByText('Tuesday, 10 March')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Mental reset' })).toHaveCount(0);
  const plan = button(page, /^Mark Plan tomorrow (not )?done$/);
  const was = await plan.getAttribute('aria-label');
  await plan.click();
  await expect(plan).not.toHaveAttribute('aria-label', was!);
  const now = await plan.getAttribute('aria-label');
  await page.reload();
  await button(page, /^Tuesday 10,/).click();
  await expect(plan).toHaveAttribute('aria-label', now!);
  await button(page, /^Wednesday 11,/).click();
  await expect(page.getByText('9 left today')).toBeVisible();
});

test('a habit that ticks itself goes to where its tick comes from', async ({ page }) => {
  await open(page);
  await button(page, /^Train: .*, go there$/).click();
  await expect(page).toHaveURL(/#\/body$/);
  await page.goBack();
  await button(page, /^Capture one note: .*, go there$/).click();
  await expect(page).toHaveURL(/#\/notes$/);
});

test('says so when the day is all done', async ({ page }) => {
  await open(page);
  const names = await rows(page).locator('.ui-row-face:not(.ui-row-fill) .ui-row-title').allInnerTexts();
  for (const name of names) {
    await habit(page, name).click();
    await sheet(page).locator('.hs-main').click();
    await expect(sheet(page).locator('.hs-done')).toBeVisible();
    await closeSheet(page);
  }
  await expect(page.getByRole('status').filter({ hasText: 'All done for Wednesday' })).toBeAttached();
  await expect(heading(page, 'Rhythm')).toBeVisible();
  await expect(page.getByText('10 of 10 habits')).toBeVisible();
  await checkPage(page);
});

test('the sleep habit refuses a blank and ticks the habit only from 8 hours', async ({ page }) => {
  await open(page);
  await button(page, 'Log sleep for Sleep 8 hours').click();
  const at = sheet(page);
  const hours = at.getByLabel('Hours slept');
  const submit = at.getByRole('button', { name: /^(Log|Replace) sleep$/ });
  await submit.click();
  await expect(at.getByRole('alert').filter({ hasText: 'from 0 to 24' })).toBeVisible();
  await expect(hours).toHaveAttribute('aria-invalid', 'true');
  await checkTapTargets(page);
  await checkAccessibility(page);

  await hours.fill('8.5');
  await submit.click();
  await expect(at.getByText('Logged 8.5 h.')).toBeVisible();
  await expect(at.getByText('of 8 h', { exact: true })).toBeVisible();
  await expect(at.locator('.hs-done')).toBeVisible();
  await hours.fill('7');
  await submit.click();
  await expect(at.getByText('Logged 7 h.')).toBeVisible();
  await expect(at.getByRole('button', { name: 'Mark done' })).toBeVisible();
  await closeSheet(page);
  await expect(habit(page, 'Sleep 8 hours')).toHaveAccessibleDescription(/7 h, from your sleep log\s+Not done/);
});

test('adds a habit with an amount and days, edits it, archives it and brings it back', async ({ page }) => {
  await open(page);
  await button(page, 'New habit').click();
  const at = sheet(page);
  await at.getByRole('button', { name: 'Save' }).click();
  await expect(at.getByRole('alert').filter({ hasText: 'Name the habit.' })).toBeVisible();
  await at.getByLabel('Name').fill('Stretch');
  await at.getByRole('radio', { name: 'leaf' }).check();
  await at.getByRole('radio', { name: 'An amount' }).click();
  await at.getByLabel('Target').fill('10');
  await at.getByLabel('Unit').fill('min');
  await at.getByLabel('Each tap').fill('5');
  await at.getByRole('button', { name: 'Saturday' }).click();
  await at.getByRole('button', { name: 'Sunday' }).click();
  await checkPage(page);
  await at.getByRole('button', { name: 'Save' }).click();
  await expect(at).toBeHidden();
  await expect(habit(page, 'Stretch')).toHaveAccessibleDescription(/Mon to Fri, 0 of 10 min/);
  await button(page, 'Add 5 min to Stretch').click();
  await expect(habit(page, 'Stretch')).toHaveAccessibleDescription(/5 of 10 min/);

  await habit(page, 'Stretch').click();
  await at.getByRole('button', { name: 'Edit habit' }).click();
  await at.getByLabel('Name').fill('Mobility');
  await at.getByRole('button', { name: 'Save' }).click();
  await expect(habit(page, 'Mobility')).toHaveAccessibleDescription(/5 of 10 min/);

  await button(page, 'Edit habits').click();
  await checkTapTargets(page);
  await at.getByRole('button', { name: /^Mobility/ }).click();
  await at.getByRole('button', { name: 'Archive habit' }).click();
  await expect(habit(page, 'Mobility')).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Mobility archived.' })).toBeVisible();
  await button(page, 'Undo').click();
  await expect(habit(page, 'Mobility')).toBeVisible();

  await button(page, 'Edit habits').click();
  await at.getByRole('button', { name: /^Mobility/ }).click();
  await at.getByRole('button', { name: 'Archive habit' }).click();
  await button(page, 'Edit habits').click();
  await at.getByRole('button', { name: 'Bring back Mobility' }).click();
  await closeSheet(page);
  await expect(habit(page, 'Mobility')).toHaveAccessibleDescription(/5 of 10 min/);
});

test('shows statistics for all habits and for one', async ({ page }) => {
  await open(page);
  await screenLink(page, 'Rhythm', 'Statistics').click();
  await expect(page).toHaveURL(/#\/rhythm\/statistics$/);
  await expect(heading(page, 'Rhythm Statistics')).toBeAttached();
  await expect(page.getByRole('heading', { name: 'March 2026' })).toBeVisible();
  await expect(button(page, 'Later month')).toBeDisabled();
  await button(page, 'Earlier month').click();
  await expect(page.getByRole('heading', { name: 'February 2026' })).toBeVisible();
  const tiles = page.getByRole('list', { name: 'In numbers' });
  await expect(tiles.getByRole('listitem')).toHaveCount(4);
  await expect(tiles).toContainText('Every habit done');
  await page.getByRole('combobox', { name: 'Period' }).selectOption('Everything');
  const grid = page.getByRole('table', { name: 'Habits by day' });
  await expect(grid.getByRole('row')).toHaveCount(11);
  await expect(page.getByRole('heading', { name: '9 to 15 Mar' })).toBeVisible();
  await expect(button(page, 'Later week')).toBeDisabled();
  await button(page, 'Earlier week').click();
  await expect(page.getByRole('heading', { name: '2 to 8 Mar' })).toBeVisible();
  await expect(page.getByRole('img', { name: /^2026: \d+ days? fully done/ })).toBeVisible();
  await checkPage(page);

  await page.getByRole('combobox', { name: 'Habits' }).selectOption('Drink water');
  await expect(page).toHaveURL(/#\/rhythm\/statistics\/habit-water$/);
  await expect(page.getByRole('heading', { name: 'Drink water' })).toBeVisible();
  await expect(tiles).toContainText('Days done');
  await expect(grid.getByRole('row')).toHaveCount(2);
  await checkPage(page);

  await page.getByRole('link', { name: 'Close statistics' }).click();
  await habit(page, 'Read').click();
  await sheet(page).getByRole('link', { name: 'Statistics' }).click();
  await expect(page).toHaveURL(/#\/rhythm\/statistics\/habit-read$/);
  // Leaving from the sheet leaves nothing over the page.
  await page.getByRole('link', { name: 'Close statistics' }).click();
  await habit(page, 'Read').click();
  await expect(sheet(page)).toBeVisible();
});

test('one habit can be done with the keyboard alone', async ({ page }) => {
  await open(page);
  const water = habit(page, 'Drink water');
  await water.focus();
  await page.keyboard.press('Enter');
  const at = sheet(page);
  await expect(at).toBeFocused();
  const tabTo = async (name: string) => {
    const target = at.getByRole('button', { name, exact: true });
    for (let i = 0; i < 20 && !(await target.evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press('Tab');
    await expect(target).toBeFocused();
    await page.keyboard.press('Enter');
  };
  await tabTo('Add 0.25 L');
  await expect(amount(at, '2')).toBeVisible();
  await tabTo('Undo');
  await expect(amount(at, '1.75')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(at).toBeHidden();
  await expect(water).toBeFocused();
});

test('the reset timer follows the clock and records only a finished reset', async ({ page }) => {
  await page.clock.install({ time: NOON });
  await openApp(page, '/#/rhythm');
  const card = page.getByRole('region', { name: 'Mental reset' });
  const clock = page.getByRole('timer', { name: 'Time left' });
  const reset = habit(page, 'Mental reset');
  const arc = card.locator('.ui-ring-arc');
  await expect(clock).toHaveCount(0);
  await expect(card).toContainText('No resets yet today');

  await button(page, 'Start 1 min reset').click();
  await expect(clock).toHaveText('1:00');
  await page.clock.fastForward(30_000);
  await expect(clock).toHaveText(/^0:(30|2\d)$/);
  await button(page, 'Cancel reset').click();
  await expect(card.getByText('Nothing was recorded.')).toBeVisible();
  await expect(reset).toHaveAccessibleDescription(/Not done/);
  await expect(card).toContainText('No resets yet today');

  // The row starts the length picked last.
  await button(page, 'Start a reset for Mental reset').click();
  await expect(clock).toHaveText('1:00');
  await expect(button(page, 'Start 5 min reset')).toHaveCount(0);
  await expect(arc).toHaveCSS('transition-duration', '1s');
  await checkNoOverflow(page);
  await checkTapTargets(page);
  // Jumps the clock in one step, as a throttled or sleeping tab would.
  await page.clock.fastForward(30_000);
  await expect(clock).toHaveText(/^0:(30|2\d)$/);
  await page.clock.fastForward(31_000);
  await expect(card.getByText('1 minute reset finished and recorded.')).toBeVisible();
  await expect(reset).toHaveAccessibleDescription(/Done,/);
  await expect(card).toContainText('1 reset today');
});

for (const scheme of ['dark', 'light'] as const) {
  test(`fits and passes WCAG 2.2 AA, with a sheet and with a running timer (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
    await open(page, '/#/?core');
    await page.getByRole('dialog').getByText('System', { exact: true }).click();
    await page.goto('/#/rhythm');
    await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
    await checkPage(page);
    await page.screenshot({ path: `test-results/screens/${test.info().project.name}-${scheme}-rhythm.png`, fullPage: true });
    await habit(page, 'Drink water').click();
    await checkPage(page);
    await closeSheet(page);
    await button(page, 'Start 5 min reset').click();
    // Under reduced motion nothing slides.
    await expect(page.locator('.rhythm-reset .ui-ring-arc')).toHaveCSS('transition-duration', '0s');
    await expect(page.locator('.ui-row-fill').first()).toHaveCSS('transition-duration', '0s');
    await checkPage(page);
  });
}

test('fits the narrowest phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await open(page);
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await habit(page, 'Drink water').click();
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await closeSheet(page);
  await button(page, 'New habit').click();
  await sheet(page).getByRole('radio', { name: 'An amount' }).click();
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await closeSheet(page);
  await page.goto('/#/rhythm/statistics');
  await expect(page.getByRole('table', { name: 'Habits by day' })).toBeVisible();
  await checkNoOverflow(page);
  await checkTapTargets(page);
});
