import type { Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, heading, openApp, test } from './support';

const kawing = (page: Page) => page.getByRole('region', { name: 'Kawing & Co.', exact: true });
const active = (page: Page) => page.getByRole('meter', { name: 'Active tasks' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
// A task's row is the button that opens it: its name starts with the title, unlike "Finish <title>".
const taskRow = (page: Page, title: string) => kawing(page).getByRole('button', { name: new RegExp(`^${title}`) });
const sample = (day: number) => new Date(2026, 2, day, 12);

const kawingSheet = (page: Page) => page.getByRole('dialog', { name: 'New Kawing task' });

/** Opens Kawing's sheet from its heading and sends it; a refusal leaves the sheet open. */
async function addKawing(page: Page, title: string, delegate = '') {
  await kawing(page).getByRole('button', { name: 'New task', exact: true }).click();
  const form = kawingSheet(page);
  await form.getByLabel('Task', { exact: true }).fill(title);
  await form.getByLabel('Delegate to').fill(delegate);
  await form.getByRole('button', { name: 'Add task' }).click();
}

async function checkScreen(page: Page) {
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
}

test('shows the academic projects, the 48-cylinder matrix and the Astral pointers', async ({ page }) => {
  await openApp(page, '/#/focus');
  await expect(heading(page, 'Focus')).toBeVisible();
  for (const name of ['STEELDES', 'CELE MSTE', 'CELE HGE', 'CELE PSAD', 'RCA Thesis']) await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  for (const mix of ['0%', '25%', '50%', '75%']) await expect(page.getByRole('rowheader', { name: mix, exact: true })).toBeVisible();
  for (const age of ['7 days', '14 days', '28 days']) await expect(page.getByRole('columnheader', { name: age, exact: true })).toBeVisible();
  await expect(page.locator('.focus-cell')).toHaveCount(12);
  // The four 7-day cells are finished.
  await expect(page.locator('.focus-cell[data-done]')).toHaveCount(4);
  await expect(page.getByRole('region', { name: 'RCA Thesis', exact: true })).toContainText('2 active · Due tomorrow');
  await expect(page.getByRole('meter', { name: 'Cylinders tested' })).toHaveAttribute('aria-valuenow', '16');
  await expect(page.getByText('Astral Bridge')).toBeVisible();
});

test('the hero counts down to the next deadline and can finish it', async ({ page }) => {
  await openApp(page, '/#/focus');
  const hero = page.getByRole('region', { name: 'Next due' });
  await expect(hero).toContainText('1 day left');
  const title = await hero.locator('.hero-title').innerText();
  await hero.getByRole('button', { name: 'Mark done' }).click();
  await expect(hero.getByRole('status')).toHaveText(`${title} marked done.`);
  await expect(hero.locator('.hero-title')).not.toHaveText(title);
});

test('the next deadline brings up the notes that name it, and only those', async ({ page }) => {
  await openApp(page, '/#/focus');
  const hero = page.getByRole('region', { name: 'Next due' });
  const notes = page.getByRole('region', { name: 'From your notes' });
  await expect(hero).toContainText('RCA Thesis');
  await expect(notes.getByRole('link')).toHaveCount(1);
  await expect(notes).toContainText('#thesis');
  await checkScreen(page);
  await hero.getByRole('button', { name: 'Mark done' }).click();
  await expect(hero).toContainText('Kawing & Co.');
  await expect(notes).toContainText('#kawing');
  await expect(notes).not.toContainText('#thesis');
  await notes.getByRole('link').click();
  await expect(heading(page, 'Notes')).toBeVisible();
});

test('"After that" lists the next three deadlines, and a row opens its task', async ({ page }) => {
  await openApp(page, '/#/focus');
  const later = page.getByRole('region', { name: 'After that' });
  await expect(later.getByRole('button')).toHaveCount(3);
  await later.getByRole('button', { name: /^Send the sample quotation/ }).click();
  await expect(page.getByRole('dialog', { name: 'Edit task' }).getByLabel('Task', { exact: true })).toHaveValue('Send the sample quotation');
});

test('a missed deadline says overdue in the hero, its project and the calendar', async ({ page }) => {
  // The sample is saved on the 11th, then read again on the 14th.
  await page.clock.setFixedTime(sample(11));
  await openApp(page, '/#/focus');
  await page.clock.setFixedTime(sample(14));
  await page.reload();
  const hero = page.getByRole('region', { name: 'Next due' });
  await expect(hero.locator('.hero-label')).toHaveText('Overdue');
  await expect(hero).toContainText('2 days late');
  await expect(page.getByRole('region', { name: 'RCA Thesis', exact: true })).toContainText('2 active · Overdue since');
  await checkScreen(page);
  await page.getByRole('tab', { name: 'Calendar' }).click();
  await page.locator('[data-day="2026-03-12"]').click();
  await expect(page.getByRole('tabpanel').getByRole('button', { name: /Cure the next cylinder batch/ })).toContainText('Deadline, overdue');
});

test('Kawing takes a fourth task, refuses the fifth in words and takes it once a place frees up', async ({ page }) => {
  await openApp(page, '/#/focus');
  await expect(active(page)).toHaveAttribute('aria-valuenow', '3');
  await expect(active(page)).toHaveAttribute('aria-valuetext', '3 of 4 slots');
  await expect(kawing(page).getByText('1 slot free')).toBeVisible();
  await addKawing(page, 'Call the sample supplier', 'Ana Example');
  await expect(active(page)).toHaveAttribute('aria-valuenow', '4');
  await expect(kawing(page).getByText('All 4 slots in use')).toBeVisible();
  await expect(kawing(page).getByText('Delegated to Ana Example')).toBeVisible();

  await expect(kawing(page).getByText('All 4 places are taken.', { exact: false })).toBeVisible();
  await addKawing(page, 'A fifth thing');
  await expect(kawingSheet(page).getByRole('alert').filter({ hasText: 'already has 4 active tasks' })).toBeVisible();
  await expect(kawingSheet(page).getByLabel('Task', { exact: true })).toHaveValue('A fifth thing');
  await page.waitForTimeout(300);
  await checkScreen(page);
  await page.keyboard.press('Escape');
  await expect(kawingSheet(page)).toBeHidden();
  await expect(button(page, 'Finish A fifth thing')).toHaveCount(0);
  await expect(active(page)).toHaveAttribute('aria-valuenow', '4');
  await checkScreen(page);

  // Park one, fill its place, and the parked one cannot come back.
  await taskRow(page, 'Update the price sheet').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Park' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(active(page)).toHaveAttribute('aria-valuenow', '3');
  await addKawing(page, 'A fifth thing');
  await expect(active(page)).toHaveAttribute('aria-valuenow', '4');
  await button(page, 'Resume Update the price sheet').click();
  await expect(kawing(page).getByRole('alert').filter({ hasText: 'already has 4 active tasks' })).toBeVisible();

  await page.reload();
  await expect(active(page)).toHaveAttribute('aria-valuenow', '4');
});

test('a task can be finished, reopened, delegated and deleted', async ({ page }) => {
  await openApp(page, '/#/focus');
  await button(page, 'Finish Send the sample quotation').click();
  await expect(page.getByText('Finished: Send the sample quotation')).toBeVisible();
  // Finish sits beside the row, so it does not open the task.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(active(page)).toHaveAttribute('aria-valuenow', '2');
  await button(page, 'Reopen Send the sample quotation').click();
  await expect(active(page)).toHaveAttribute('aria-valuenow', '3');

  await taskRow(page, 'Send the sample quotation').click();
  const sheet = page.getByRole('dialog', { name: 'Edit task' });
  await sheet.getByLabel('Delegate to').fill('Gio Testcase');
  await page.waitForTimeout(300);
  await checkScreen(page);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  await expect(kawing(page).getByText('Delegated to Gio Testcase')).toBeVisible();

  await taskRow(page, 'Send the sample quotation').click();
  await sheet.getByRole('button', { name: 'Delete' }).click();
  await sheet.getByRole('button', { name: 'Confirm delete' }).click();
  await expect(sheet).toBeHidden();
  await expect(active(page)).toHaveAttribute('aria-valuenow', '2');
});

test('an academic task is added from a sheet, which returns focus when closed', async ({ page }) => {
  await openApp(page, '/#/focus');
  const trigger = page.getByRole('region', { name: 'Academic', exact: true }).getByRole('button', { name: 'New task', exact: true });
  await trigger.press('Enter');
  const sheet = page.getByRole('dialog', { name: 'New academic task' });
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await sheet.getByRole('button', { name: 'Add task' }).click();
  await expect(sheet.getByRole('alert').filter({ hasText: 'Name the task.' })).toBeVisible();
  await sheet.getByLabel('Project').selectOption('cele-hge');
  await sheet.getByLabel('Task', { exact: true }).fill('Seepage problem set');
  await sheet.getByRole('button', { name: 'Add task' }).click();
  await expect(sheet).toBeHidden();
  await expect(button(page, 'Finish Seepage problem set')).toBeVisible();
});

test('a tested cylinder records its strength', async ({ page }) => {
  await openApp(page, '/#/focus');
  await page.getByRole('button', { name: /^0% RCA at 28 days/ }).click();
  const sheet = page.getByRole('dialog', { name: '0% RCA, 28 days' });
  const first = sheet.getByRole('group', { name: 'Specimen 1' });
  await first.getByLabel('Status').selectOption('tested');
  await first.getByLabel('Strength, MPa').fill('900');
  await sheet.getByRole('button', { name: 'Save cylinders' }).click();
  await expect(sheet.getByRole('alert').filter({ hasText: 'from 0 to 200' })).toBeVisible();
  await first.getByLabel('Strength, MPa').fill('24.5');
  await page.waitForTimeout(300);
  await checkScreen(page);
  await sheet.getByRole('button', { name: 'Save cylinders' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('button', { name: /^0% RCA at 28 days: ?1\/4 ?tested, ?24\.5 MPa/ })).toBeVisible();
});

test('the calendar tab shows a month and an agenda for the chosen day', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 2, 11, 12));
  await openApp(page, '/#/focus');
  await page.getByRole('tab', { name: 'Projects' }).press('ArrowRight');
  await expect(page).toHaveURL(/#\/focus\/calendar$/);
  await expect(page.getByRole('tab', { name: 'Calendar' })).toBeFocused();
  await expect(page.getByRole('heading', { name: 'March 2026' })).toBeVisible();
  await expect(page.locator('.focus-day')).toHaveCount(31);
  await expect(page.locator('[data-day="2026-03-11"]')).toHaveAttribute('aria-current', 'date');

  // Tomorrow holds the deadlines due in one day, and the planned Thursday sessions.
  await page.locator('[data-day="2026-03-12"]').click();
  await expect(page.locator('[data-day="2026-03-12"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /Cure the next cylinder batch/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Tempo run/ })).toHaveAttribute('href', '#/body');
  await page.locator('[data-day="2026-03-11"]').click();
  // Only today's session that is not logged yet opens its logger.
  await expect(page.getByRole('link', { name: /Upper B/ })).toHaveAttribute('href', '#/body/train/upper-b');
  await expect(page.getByRole('link', { name: /Legs felt heavy/ })).toHaveAttribute('href', '#/notes/note-1');
  await checkScreen(page);

  await button(page, 'Next month').click();
  await expect(page.getByRole('heading', { name: 'April 2026' })).toBeVisible();
  await button(page, 'Today').click();
  await expect(page.getByRole('heading', { name: 'March 2026' })).toBeVisible();
});

for (const theme of ['dark', 'light'] as const) {
  test(`both tabs fit and pass WCAG 2.2 AA (${theme})`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
    await openApp(page, '/#/?core');
    await page.getByRole('dialog').getByText('System', { exact: true }).click();
    for (const tab of ['', '/calendar']) {
      await page.goto(`/#/focus${tab}`);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(page.getByRole('tabpanel')).toBeVisible();
      await checkScreen(page);
      await page.screenshot({ path: `test-results/screens/${info.project.name}-${theme}-focus${tab.replace('/', '-')}.png`, fullPage: true });
    }
  });
}

test('the month grid keeps 44 px days on the narrowest phones', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openApp(page, '/#/focus/calendar');
  await checkNoOverflow(page);
  await checkTapTargets(page);
});
