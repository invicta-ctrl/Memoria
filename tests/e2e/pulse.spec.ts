import type { Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, heading, openApp, test } from './support';

const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const days = (page: Page) => region(page, 'Last 14 days');
const show = (page: Page, view: string) => page.getByRole('radiogroup', { name: 'Screen detail' }).getByText(view, { exact: true }).click();

async function logSleep(page: Page, hours: string) {
  const sleep = region(page, 'Sleep');
  await sleep.getByRole('button', { name: 'Change sleep' }).click();
  await sleep.getByLabel('Hours slept last night').fill(hours);
  await sleep.getByRole('button', { name: 'Log sleep' }).click();
}

async function checkScreen(page: Page) {
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
}

test('the priority can be set, edited and completed, and is kept', async ({ page }) => {
  await openApp(page, '/#/pulse');
  await expect(heading(page, 'Pulse')).toBeVisible();
  const priority = region(page, 'Top priority');
  await priority.getByRole('button', { name: 'Edit' }).click();
  await priority.getByLabel('The one thing for today').fill('');
  await priority.getByRole('button', { name: 'Save priority' }).click();
  await expect(priority.getByText('Write the priority first.')).toBeVisible();
  await priority.getByLabel('The one thing for today').fill('Sample errand');
  await priority.getByRole('button', { name: 'Save priority' }).click();
  await expect(priority.getByText('Sample errand')).toBeVisible();
  await expect(priority.getByRole('button', { name: 'Edit' })).toBeFocused();
  await priority.getByRole('button', { name: 'Mark done' }).click();
  await expect(priority.getByRole('button', { name: 'Not done yet' })).toBeVisible();
  await page.reload();
  await expect(priority.getByText('Sample errand')).toBeVisible();
  await expect(priority.getByRole('button', { name: 'Not done yet' })).toBeVisible();
});

test('a linked task that is no longer active still shows and can be unlinked', async ({ page }) => {
  await openApp(page, '/#/pulse');
  const priority = region(page, 'Top priority');
  // Any write saves the sample data, which is then edited: no screen can park a task yet.
  await priority.getByRole('button', { name: 'Mark done' }).click();
  await expect(priority.getByRole('button', { name: 'Not done yet' })).toBeVisible();
  await page.evaluate(() => {
    const stored = JSON.parse(localStorage.getItem('memoria:data')!);
    const { taskId } = stored.data.priority;
    stored.data.focus.tasks.find((t: { id: string }) => t.id === taskId).status = 'parked';
    localStorage.setItem('memoria:data', JSON.stringify(stored));
  });
  await page.reload();
  await priority.getByRole('button', { name: 'Edit' }).click();
  const select = priority.getByLabel('Or take a Focus task');
  await expect(select).not.toHaveValue('');
  await select.selectOption('');
  await priority.getByRole('button', { name: 'Save priority' }).click();
  await expect(priority.getByRole('button', { name: 'Edit' })).toBeVisible();
  await expect(priority.getByText('finishes its Focus task')).toHaveCount(0);
});

test('a short night narrows the screen, and Full brings it back', async ({ page }) => {
  await openApp(page, '/#/pulse');
  await expect(days(page)).toBeVisible();
  await logSleep(page, '5.5');
  await expect(days(page)).toBeHidden();
  await expect(page.locator('.pulse-notice')).toContainText('You slept 5.5 h today. Showing essentials only.');
  await show(page, 'Full');
  await expect(days(page)).toBeVisible();
  await show(page, 'Auto');
  await expect(days(page)).toBeHidden();
  await logSleep(page, '8');
  await expect(days(page)).toBeVisible();
});

test('a new day drops yesterday\u2019s priority while the screen stays open', async ({ page }) => {
  await page.clock.install({ time: new Date(2030, 0, 1, 23, 59) });
  await openApp(page, '/#/pulse');
  const priority = region(page, 'Top priority');
  await expect(priority.getByRole('button', { name: 'Edit' })).toBeVisible();
  await expect(page.locator('.screen-subtitle')).toContainText('Tuesday, January 1');
  await page.clock.fastForward('02:00');
  await expect(priority.getByRole('button', { name: 'Set priority' })).toBeVisible();
  await expect(page.locator('.screen-subtitle')).toContainText('Wednesday, January 2');
});

test('the Essentials preview logs nothing', async ({ page }) => {
  await openApp(page, '/#/pulse');
  const before = await page.evaluate(() => localStorage.getItem('memoria:data'));
  await show(page, 'Essentials');
  await expect(days(page)).toBeHidden();
  await expect(page.locator('.pulse-notice')).toContainText('No sleep was logged.');
  expect(await page.evaluate(() => localStorage.getItem('memoria:data'))).toBe(before);
});

test('the Last 14 days card is one link to Rhythm', async ({ page }) => {
  await openApp(page, '/#/pulse');
  await expect(days(page).getByRole('link')).toHaveCount(1);
  await expect(days(page).getByRole('link', { name: 'Last 14 days' })).toHaveAttribute('href', '#/rhythm');
  await expect(page.getByRole('link', { name: 'Open Rhythm' })).toHaveCount(0);
  // The middle of the box, not the title: the whole board goes there.
  await days(page).locator('.board').click();
  await expect(page).toHaveURL(/#\/rhythm$/);
});

test('#/pulse/sleep opens the sleep form on the hours field and closes back to Pulse', async ({ page }) => {
  await openApp(page, '/#/pulse/sleep');
  const sleep = region(page, 'Sleep');
  const hours = sleep.getByLabel('Hours slept last night');
  const change = sleep.getByRole('button', { name: 'Change sleep' });
  // Freshly opened: the form holds the night already logged.
  await expect(hours).toBeFocused();
  await expect(hours).toHaveValue(/^\d+(\.\d+)?$/);
  await sleep.getByRole('button', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(/#\/pulse$/);
  await expect(hours).toHaveCount(0);
  await expect(change).toBeFocused();

  // With Pulse already open, Back closes the form too.
  const ask = () => page.evaluate(() => { location.hash = '#/pulse/sleep'; });
  await ask();
  await expect(hours).toBeFocused();
  await expect(hours).toHaveValue(/^\d+(\.\d+)?$/);
  await page.goBack();
  await expect(page).toHaveURL(/#\/pulse$/);
  await expect(hours).toHaveCount(0);

  await ask();
  await expect(hours).toBeFocused();
  await hours.fill('7');
  await sleep.getByRole('button', { name: 'Log sleep' }).click();
  await expect(page).toHaveURL(/#\/pulse$/);
  await expect(sleep.locator('.hero-number')).toContainText('7');
  await expect(change).toBeFocused();
});

test('a rail row is pressable as a whole, and a due workout logs from its own button', async ({ page }) => {
  // A Wednesday noon: the 07:00 lift is due and unlogged.
  await page.clock.setFixedTime(new Date(2026, 2, 11, 12));
  await openApp(page, '/#/pulse');
  const today = region(page, 'Today');
  await expect(today.locator('.pulse-now')).toBeVisible();
  await expect(today.locator('a a, a button, button a')).toHaveCount(0);
  await expect(today.getByRole('link', { name: 'Open Rhythm' })).toHaveCount(0);
  await expect(today.getByRole('link', { name: 'Log Upper B', exact: true })).toHaveAttribute('href', '#/body/train/upper-b');

  // A corner of the row, away from its words.
  await today.getByRole('link', { name: /still open/ }).click({ position: { x: 8, y: 8 } });
  await expect(page).toHaveURL(/#\/rhythm$/);
  await page.goBack();
  await today.getByRole('link', { name: /Upper B\s*Not logged/ }).click();
  await expect(page).toHaveURL(/#\/body$/);
});

test('a due run logs from its own logger', async ({ page }) => {
  // A Saturday noon: the 06:00 interval run is due and unlogged.
  await page.clock.setFixedTime(new Date(2026, 2, 14, 12));
  await openApp(page, '/#/pulse');
  await expect(region(page, 'Today').getByRole('link', { name: 'Log Interval run' })).toHaveAttribute('href', '#/body/train/run-intervals');
});

test('open loops say what is due by tomorrow and link to their region', async ({ page }) => {
  await openApp(page, '/#/pulse');
  await expect(region(page, 'Open loops').locator('b').first()).toHaveText(/^(Due today|Due tomorrow|Overdue since .+)$/);
  const first = region(page, 'Open loops').getByRole('link').first();
  // Each task row opens its own task; the priority has no task and stays a button.
  await expect(first).toHaveAttribute('href', /^#\/focus\/task\/(?!priority$)[^/]+$/);
  const title = await first.locator('strong').innerText();
  await first.click();
  await expect(page).toHaveURL(/#\/focus\/task\/[^/]+$/);
  await expect(page.getByRole('dialog', { name: 'Edit task' }).getByLabel('Task', { exact: true })).toHaveValue(title);
});

test('marking the priority done finishes its task, and a usual meal logs in one tap', async ({ page }) => {
  await openApp(page, '/#/pulse');
  const loops = region(page, 'Open loops');
  const count = async () => Number(/(\d+) open/.exec(await loops.innerText())![1]);
  const before = await count();
  await region(page, 'Top priority').getByRole('button', { name: 'Mark done' }).click();
  await expect.poll(count).toBe(before - 1);

  const fuel = region(page, 'Fuel today');
  const chip = fuel.getByRole('group', { name: 'Log a usual in one tap' }).getByRole('button').first();
  const name = /Log (.+), \d+ kcal/.exec((await chip.getAttribute('aria-label'))!)![1]!;
  await chip.click();
  await expect(fuel.getByRole('status')).toHaveText(`${name} logged.`);
  await expect(region(page, 'Today')).toContainText(name);
});

test('a swipe shows Done, and the circle completes a loop', async ({ page }) => {
  await openApp(page, '/#/pulse');
  const loops = region(page, 'Open loops');
  const row = loops.locator('.pulse-swipe').last();
  await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await row.boundingBox())!;
  // A drag too short to open the row is not a press either.
  await page.mouse.move(box.x + box.width - 20, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 50, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(page).toHaveURL(/#\/pulse$/);
  await page.mouse.move(box.x + box.width - 20, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 140, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(row.getByRole('button', { name: /^Done: / })).toBeVisible();
  // The swipe does not count as a tap on the row.
  await expect(page).toHaveURL(/#\/pulse$/);
  const items = await loops.locator('.pulse-swipe').count();
  await loops.getByRole('button', { name: /^Mark done: / }).first().click();
  await expect(loops.locator('.pulse-swipe')).toHaveCount(items - 1);
});

for (const theme of ['dark', 'light'] as const) {
  test(`every Pulse state fits and passes WCAG 2.2 AA (${theme})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openApp(page, '/#/pulse?core');
    // The sheet loads lazily: wait for it, or Escape arrives before it exists and it then covers the screen.
    await expect(page.getByRole('dialog')).toBeVisible();
    if (theme === 'light') await page.getByRole('dialog').getByText('Light', { exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await checkScreen(page);
    await region(page, 'Top priority').getByRole('button', { name: 'Edit' }).click();
    await region(page, 'Sleep').getByRole('button', { name: 'Change sleep' }).click();
    await region(page, 'Sleep').getByRole('button', { name: 'Log sleep' }).waitFor();
    await checkScreen(page);
    await show(page, 'Essentials');
    await checkScreen(page);
  });
}
