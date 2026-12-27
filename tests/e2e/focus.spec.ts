import type { Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, heading, openApp, readSaved, test, writeSaved } from './support';

/** A Wednesday, so the sample's days are known: nothing is due today, the quotation is due tomorrow. */
const sample = (day: number) => new Date(2026, 2, day, 12);
const open = async (page: Page, path = '/#/focus', day = 11) => {
  await page.clock.setFixedTime(sample(day));
  await openApp(page, path);
};

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** A row of a named list, found by the button that opens it: that one is named by the title alone. */
const row = (page: Page, title: string, list = 'Tasks') => page.getByRole('list', { name: list, exact: true }).getByRole('listitem').filter({ has: button(page, title) });
const titles = (page: Page) => page.getByRole('list', { name: 'Tasks', exact: true }).locator('.ui-row-open').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')));
const active = (page: Page) => page.getByRole('meter', { name: 'Active tasks' });
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });

async function checkScreen(page: Page) {
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
}

/** Adds a task from the round button. A refusal leaves the sheet open. */
async function addTask(page: Page, project: string, title: string, delegate = '') {
  await button(page, 'New task').click();
  const form = page.getByRole('dialog', { name: 'New task' });
  await form.getByLabel('Project').selectOption(project);
  await form.getByLabel('Task', { exact: true }).fill(title);
  await form.getByLabel('Delegate to').fill(delegate);
  await form.getByRole('button', { name: 'Add task' }).click();
}

test('today lists by due date, fills what has an amount and shows the projects and four places', async ({ page }) => {
  await open(page);
  await expect(heading(page, 'Focus')).toBeVisible();
  await expect(page.getByText('Nothing due today')).toBeVisible();
  const shown = await titles(page);
  expect(shown.slice(0, 3)).toEqual(['Send the sample quotation', 'Beam design problem set', 'Surveying mock exam']);
  await expect(row(page, 'Beam design problem set')).toContainText('STEELDES, Friday, 3 of 8');
  await expect(row(page, 'Photograph the sample stock')).toContainText('With Ben Sample-Cruz');
  await expect(active(page)).toHaveAttribute('aria-valuetext', '3 of 4 places');
  await expect(page.getByText('One place left before the limit.')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Next projects' }).getByRole('listitem')).toHaveCount(3);
  await expect(page.locator('main')).not.toContainText(/cylinder|Draft the methodology/i);
  await checkScreen(page);
});

test('the set-aside thesis shows nowhere', async ({ page }) => {
  await open(page, '/#/focus/projects');
  await expect(page.locator('main')).not.toContainText(/thesis|cylinder/i);
  // Its own address opens no task.
  await page.evaluate(() => { location.hash = '#/focus/task/task-rca-1'; });
  await expect(heading(page, 'Focus')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto('/#/');
  await expect(page.locator('main h1')).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/thesis|cylinder/i);
});

test('a finished row moves to the end and can be taken back, and the Kawing limit holds', async ({ page }) => {
  await open(page);
  await button(page, 'Finish Send the sample quotation').click();
  await expect(page.getByRole('status').filter({ hasText: 'Finished: Send the sample quotation' })).toBeVisible();
  // The round button sits beside the row, so it does not open the task.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(active(page)).toHaveAttribute('aria-valuenow', '2');
  await expect(row(page, 'Send the sample quotation')).toContainText('finished');
  expect((await titles(page)).at(-1)).toBe('Send the sample quotation');
  await button(page, 'Undo: Send the sample quotation').click();
  await expect(active(page)).toHaveAttribute('aria-valuenow', '3');
  await expect(button(page, 'Finish Send the sample quotation')).toBeVisible();

  await addTask(page, 'kawing', 'Call the sample supplier', 'Ana Example');
  await expect(active(page)).toHaveAttribute('aria-valuenow', '4');
  await expect(page.getByText('All 4 places are taken.', { exact: false })).toBeVisible();
  await expect(row(page, 'Call the sample supplier')).toContainText('With Ana Example');
  await addTask(page, 'kawing', 'A fifth thing');
  const form = page.getByRole('dialog', { name: 'New task' });
  await expect(form.getByRole('alert').filter({ hasText: 'already has 4 active tasks' })).toBeVisible();
  await expect(form.getByLabel('Task', { exact: true })).toHaveValue('A fifth thing');
  await page.waitForTimeout(300);
  await checkScreen(page);
  await page.keyboard.press('Escape');
  await expect(form).toBeHidden();
  await expect(button(page, 'Finish A fifth thing')).toHaveCount(0);

  await page.reload();
  await expect(active(page)).toHaveAttribute('aria-valuenow', '4');
});

test('a parked task leaves Today, keeps its place in its project and cannot come back over the limit', async ({ page }) => {
  await open(page);
  await button(page, 'Update the price sheet').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Edit task' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Park' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(button(page, 'Update the price sheet')).toHaveCount(0);
  await expect(active(page)).toHaveAttribute('aria-valuenow', '2');
  await addTask(page, 'kawing', 'Third place');
  await addTask(page, 'kawing', 'Fourth place');
  await expect(active(page)).toHaveAttribute('aria-valuenow', '4');

  await tab(page, 'Projects').click();
  await button(page, 'Kawing & Co.').click();
  await expect(page).toHaveURL(/#\/focus\/projects\/kawing$/);
  await button(page, 'Resume Update the price sheet').click();
  await expect(page.getByRole('alert').filter({ hasText: 'already has 4 active tasks' })).toBeVisible();
  await expect(row(page, 'Update the price sheet', 'Parked and finished')).toContainText('parked');
  await checkScreen(page);
});

test('a task with an amount fills by steps, can be typed, finishes at its target and undoes', async ({ page }) => {
  await open(page);
  await button(page, 'Add 1 problem to Beam design problem set').click();
  await expect(row(page, 'Beam design problem set')).toContainText('4 of 8');

  await button(page, 'Beam design problem set').click();
  const sheet = page.getByRole('dialog', { name: 'Beam design problem set' });
  await expect(sheet.getByText('STEELDES, due Friday, in 2 days')).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await sheet.getByRole('button', { name: 'Add 1 problem' }).click();
  await expect(sheet.getByRole('button', { name: '5, type the amount' })).toBeVisible();
  await sheet.getByRole('button', { name: '5, type the amount' }).click();
  await sheet.getByLabel('Amount in problems').fill('2');
  await sheet.getByLabel('Amount in problems').press('Enter');
  await expect(sheet.getByRole('button', { name: '2, type the amount' })).toBeFocused();
  await sheet.getByRole('button', { name: '+6 to finish' }).click();
  await expect(sheet.getByRole('button', { name: 'Reopen' })).toBeVisible();
  await page.waitForTimeout(300);
  await checkScreen(page);
  // Back step by step: the finish, the typed number, the tap.
  for (const amount of [2, 5, 4]) {
    await sheet.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(sheet.getByRole('button', { name: `${amount}, type the amount` })).toBeVisible();
  }
  await expect(sheet.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(row(page, 'Beam design problem set')).toContainText('4 of 8');
});

const undoButton = (page: Page) => page.getByRole('dialog').getByRole('button', { name: 'Undo', exact: true });
const amountShown = (page: Page, amount: number) => page.getByRole('dialog').getByRole('button', { name: `${amount}, type the amount` });

test('undo still covers the sheet’s changes after its form is saved', async ({ page }) => {
  await open(page);
  await button(page, 'Beam design problem set').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Add 1 problem' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Edit task' }).click();
  await page.getByRole('dialog', { name: 'Edit task' }).getByRole('button', { name: 'Save' }).click();
  await expect(amountShown(page, 4)).toBeVisible();
  await undoButton(page).click();
  await expect(amountShown(page, 3)).toBeVisible();
  await expect(undoButton(page)).toBeDisabled();
});

test('a target lowered to what is done finishes the task, and Undo brings both back', async ({ page }) => {
  await open(page);
  await button(page, 'Beam design problem set').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Edit task' }).click();
  const form = page.getByRole('dialog', { name: 'Edit task' });
  await form.getByLabel('Target').fill('3');
  await form.getByRole('button', { name: 'Save' }).click();
  const sheet = page.getByRole('dialog', { name: 'Beam design problem set' });
  await expect(sheet.getByRole('button', { name: 'Reopen' })).toBeVisible();
  await expect(sheet.getByText('of 3 problems')).toBeVisible();
  await undoButton(page).click();
  await expect(sheet.getByText('of 8 problems')).toBeVisible();
  await expect(amountShown(page, 3)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(row(page, 'Beam design problem set')).toContainText('3 of 8');
});

test('the amount typed and sent with Enter is one step, and so is one left by a press elsewhere', async ({ page }) => {
  await open(page);
  await button(page, 'Beam design problem set').click();
  const type = async (leave: () => Promise<void>) => {
    await amountShown(page, 3).click();
    await page.getByLabel('Amount in problems').fill('6');
    await leave();
    await expect(amountShown(page, 6)).toBeVisible();
    await undoButton(page).click();
    await expect(amountShown(page, 3)).toBeVisible();
    await expect(undoButton(page)).toBeDisabled();
  };
  await type(() => page.getByLabel('Amount in problems').press('Enter'));
  await type(() => page.getByRole('dialog').getByText('Tap the number to type it.', { exact: false }).click());
});

test('an undo step that only half runs says why and is not offered again', async ({ page }) => {
  await open(page);
  await button(page, 'Beam design problem set').click();
  await page.getByRole('dialog').getByRole('button', { name: '+5 to finish' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Reopen' })).toBeVisible();
  // Another tab takes the amount away: reopening still works, taking the five back cannot.
  const saved = (await readSaved(page, 'focus.tasks')).find((r) => (r.v as { id: string }).id === 'task-steel-1')!;
  const { target: _, unit: _unit, step: _step, amount: _amount, ...plain } = saved.v as Record<string, unknown>;
  await writeSaved(page, [{ ...saved, v: plain }]);
  await undoButton(page).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText('That task has no amount to count.');
  await expect(undoButton(page)).toBeDisabled();
});

test('finishing by keyboard keeps the focus with the row, the last one too', async ({ page }) => {
  await open(page);
  await button(page, 'Finish Send the sample quotation').press('Enter');
  await expect(button(page, 'Send the sample quotation: done, open')).toBeFocused();
  await button(page, 'Undo: Send the sample quotation').press('Enter');
  await expect(button(page, 'Finish Send the sample quotation')).toBeFocused();
  // The only open task of a project leaves its list for the one below.
  await page.goto('/#/focus/projects/cele-mste');
  await button(page, 'Finish Surveying mock exam').press('Enter');
  await expect(page.getByText('No open tasks.')).toBeVisible();
  await expect(button(page, 'Surveying mock exam: done, open')).toBeFocused();
});

test('with no project to add to, the form says so instead of failing', async ({ page }) => {
  await open(page);
  // As a restored copy without projects would be.
  await page.evaluate(() => new Promise<void>((resolve) => {
    const db = indexedDB.open('memoria', 1);
    db.onsuccess = () => {
      const t = db.result.transaction(['rows', 'meta'], 'readwrite');
      const rows = t.objectStore('rows');
      const all = rows.openCursor();
      all.onsuccess = () => {
        const cursor = all.result;
        if (!cursor) return;
        if (cursor.value.c === 'focus.projects') cursor.delete();
        cursor.continue();
      };
      const meta = t.objectStore('meta').get('now');
      meta.onsuccess = () => t.objectStore('meta').put({ ...meta.result, rev: meta.result.rev + 1 }, 'now');
      t.oncomplete = () => { db.result.close(); resolve(); };
    };
  }));
  await page.reload();
  await button(page, 'New task').first().click();
  const form = page.getByRole('dialog', { name: 'New task' });
  await expect(form).toContainText('There are no projects to add to. Restoring a copy from Core brings them back.');
  await expect(form.getByRole('button', { name: 'Add task' })).toHaveCount(0);
  await checkScreen(page);
});

test('one task by keyboard: move its day, hand it over, give it an amount, finish and delete it', async ({ page }) => {
  await open(page);
  await button(page, 'Surveying mock exam').press('Enter');
  const sheet = page.getByRole('dialog', { name: 'Surveying mock exam' });
  await expect(sheet).toBeFocused();
  await sheet.getByRole('button', { name: 'Move' }).press('Enter');
  const form = page.getByRole('dialog', { name: 'Edit task' });
  await expect(form.getByLabel('Due date')).toBeFocused();
  await form.getByLabel('Due date').fill('2026-03-09');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByText('CELE MSTE, was due Monday, 2 days ago')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(row(page, 'Surveying mock exam')).toContainText('CELE MSTE, was due Monday');
  await expect(page.getByText('1 overdue')).toBeVisible();

  await button(page, 'Surveying mock exam').click();
  await sheet.getByRole('button', { name: /^With/ }).click();
  await expect(form.getByLabel('Delegate to')).toBeFocused();
  await form.getByLabel('Delegate to').fill('Gio Testcase');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(row(page, 'Surveying mock exam')).toContainText('With Gio Testcase');

  await button(page, 'Surveying mock exam').click();
  await sheet.getByRole('button', { name: 'Add an amount' }).click();
  await expect(form.getByLabel('Target')).toBeFocused();
  await form.getByLabel('Target').fill('3');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form.getByRole('alert').filter({ hasText: 'The step must be above 0' })).toBeVisible();
  await form.getByLabel('Unit').fill('papers');
  await form.getByLabel('Each tap').fill('1');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await button(page, 'Add 1 paper to Surveying mock exam').click();
  await expect(row(page, 'Surveying mock exam')).toContainText('1 of 3');

  await button(page, 'Surveying mock exam').click();
  await sheet.getByRole('button', { name: '+2 to finish' }).click();
  await sheet.getByRole('button', { name: 'Reopen' }).click();
  await sheet.getByRole('button', { name: 'Edit task' }).click();
  await form.getByRole('button', { name: 'Delete' }).click();
  await form.getByRole('button', { name: 'Confirm delete' }).click();
  await expect(form).toBeHidden();
  await expect(button(page, 'Surveying mock exam')).toHaveCount(0);
});

test('a task’s sheet opens its project’s statistics, and Focus still answers afterwards', async ({ page }) => {
  await open(page);
  await button(page, 'Beam design problem set').click();
  await page.getByRole('dialog').getByRole('link', { name: 'Statistics', exact: true }).click();
  await expect(page).toHaveURL(/#\/focus\/statistics\/steeldes$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('link', { name: 'Close statistics' }).click();
  await button(page, 'Beam design problem set').click();
  await expect(page.getByRole('dialog', { name: 'Beam design problem set' })).toBeVisible();
});

test('a missed day is said on the row, at the project and in the calendar', async ({ page }) => {
  // The sample is saved on the 11th, then read again on the 14th.
  await open(page);
  await page.clock.setFixedTime(sample(14));
  await page.reload();
  await expect(row(page, 'Beam design problem set')).toContainText('was due yesterday');
  await expect(row(page, 'Send the sample quotation')).toContainText('was due Thursday');
  await expect(page.getByText('2 overdue')).toBeVisible();
  await checkScreen(page);
  await tab(page, 'Calendar').click();
  await page.locator('[data-day="2026-03-12"]').click();
  await expect(row(page, 'Send the sample quotation', 'On this day')).toContainText('Deadline, overdue');
  // A past day of the week opens the calendar on it.
  await tab(page, 'Today').click();
  await page.getByRole('list', { name: 'This week' }).getByRole('button', { name: /^Thursday 12/ }).click();
  await expect(page).toHaveURL(/#\/focus\/calendar$/);
  await expect(page.locator('[data-day="2026-03-12"]')).toHaveAttribute('aria-pressed', 'true');
});

test('the next deadline brings up the notes that name it, and only those', async ({ page }) => {
  await open(page);
  const notes = page.getByRole('region', { name: 'From your notes' });
  await expect(notes.getByRole('link')).toHaveCount(1);
  await expect(notes).toContainText('#kawing');
  await button(page, 'Finish Send the sample quotation').click();
  await expect(notes).toContainText('STEELDES');
  await expect(notes).not.toContainText('#kawing');
  await notes.getByRole('link').click();
  await expect(heading(page, 'Notes')).toBeVisible();
});

test('projects open into their tasks, hold the Astral pointers and take a new task from a sheet', async ({ page }) => {
  await open(page);
  await page.getByRole('link', { name: 'See all projects' }).click();
  await expect(page).toHaveURL(/#\/focus\/projects$/);
  for (const name of ['STEELDES', 'CELE MSTE', 'CELE HGE', 'CELE PSAD']) await expect(row(page, name, 'Academic projects')).toBeVisible();
  await expect(page.getByText('Astral Bridge')).toBeVisible();
  const trigger = page.getByRole('region', { name: 'Academic', exact: true }).getByRole('button', { name: 'New task', exact: true });
  await trigger.press('Enter');
  const form = page.getByRole('dialog', { name: 'New academic task' });
  await page.keyboard.press('Escape');
  await expect(form).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await form.getByRole('button', { name: 'Add task' }).click();
  await expect(form.getByRole('alert').filter({ hasText: 'Name the task.' })).toBeVisible();
  await form.getByLabel('Project').selectOption('cele-hge');
  await form.getByLabel('Task', { exact: true }).fill('Seepage problem set');
  await form.getByRole('button', { name: 'Add task' }).click();
  await expect(form).toBeHidden();

  await button(page, 'CELE HGE').click();
  await expect(button(page, 'Finish Seepage problem set')).toBeVisible();
  await checkScreen(page);
  await page.getByRole('link', { name: 'All projects' }).click();
  await expect(page).toHaveURL(/#\/focus\/projects$/);
});

test('the calendar tab shows a month and what is on the chosen day', async ({ page }) => {
  await open(page);
  await tab(page, 'Today').press('ArrowRight');
  await expect(page).toHaveURL(/#\/focus\/projects$/);
  await tab(page, 'Projects').press('ArrowRight');
  await expect(page).toHaveURL(/#\/focus\/calendar$/);
  await expect(tab(page, 'Calendar')).toBeFocused();
  await expect(page.getByRole('heading', { name: 'March 2026' })).toBeVisible();
  await expect(page.locator('.focus-day')).toHaveCount(31);
  await expect(page.locator('[data-day="2026-03-11"]')).toHaveAttribute('aria-current', 'date');

  // Tomorrow holds the deadlines due in one day, and the planned Thursday sessions.
  await page.locator('[data-day="2026-03-12"]').click();
  await expect(page.locator('[data-day="2026-03-12"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Send the sample quotation')).toBeVisible();
  await button(page, 'Go to Tempo run').click();
  await expect(page).toHaveURL(/#\/body$/);
  await page.goBack();
  // Only today's session that is not logged yet opens its logger.
  await page.locator('[data-day="2026-03-11"]').click();
  await button(page, 'Go to Upper B').click();
  await expect(page).toHaveURL(/#\/body\/train\/upper-b$/);
  await page.goBack();
  await page.getByRole('button', { name: /^Go to Legs felt heavy/ }).click();
  await expect(page).toHaveURL(/#\/notes\/note-1$/);
  await page.goBack();
  await checkScreen(page);

  await button(page, 'Next month').click();
  await expect(page.getByRole('heading', { name: 'April 2026' })).toBeVisible();
  await button(page, 'Today').click();
  await expect(page.getByRole('heading', { name: 'March 2026' })).toBeVisible();
});

test('statistics count all projects or one, over a period, a week and a year', async ({ page }) => {
  await open(page);
  await button(page, 'Finish Send the sample quotation').click();
  await page.getByRole('link', { name: 'Statistics', exact: true }).click();
  await expect(heading(page, 'Focus Statistics')).toBeVisible();
  const numbers = page.getByRole('list', { name: 'In numbers' }).filter({ visible: true });
  // The quotation today and the receipts two days ago; the receipts had no due date.
  await expect(numbers.getByRole('listitem').first()).toContainText('2 tasks');
  await expect(numbers).toContainText('100%');
  await expect(numbers).toContainText('0 tasks');
  const grid = page.getByRole('table', { name: 'Finished by day' }).filter({ visible: true });
  await expect(grid.getByRole('row', { name: /Kawing/ })).toContainText('1 finished');
  await expect(page.getByRole('list', { name: 'Tasks finished each month of 2026' })).toContainText('March: 2');
  await checkScreen(page);

  await page.getByLabel(/^Projects/).selectOption('steeldes');
  await expect(page).toHaveURL(/#\/focus\/statistics\/steeldes$/);
  await expect(numbers.getByRole('listitem').first()).toContainText('0 tasks');
  await expect(grid.getByRole('rowheader')).toHaveText(['STEELDES']);
  await page.getByLabel('Period').selectOption('');
  await page.getByRole('button', { name: 'Earlier month' }).click();
  await expect(page.getByRole('heading', { name: 'February 2026' })).toBeVisible();
  await page.getByRole('link', { name: 'Close statistics' }).click();
  await expect(page).toHaveURL(/#\/focus$/);
});

for (const theme of ['dark', 'light'] as const) {
  test(`every Focus screen fits and passes WCAG 2.2 AA (${theme})`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
    await open(page, '/#/?core');
    await page.getByRole('dialog').getByText('System', { exact: true }).click();
    for (const screen of ['', '/projects', '/calendar', '/statistics']) {
      await page.goto(`/#/focus${screen}`);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(page.getByRole('link', { name: screen === '/statistics' ? 'Close statistics' : 'Statistics', exact: true })).toBeVisible();
      await checkScreen(page);
      await page.screenshot({ path: `test-results/screens/${info.project.name}-${theme}-focus${screen.replace('/', '-')}.png`, fullPage: true });
    }
  });
}

test('every Focus screen fits the narrowest phones with 44 px targets', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page);
  for (const screen of ['', '/projects', '/calendar', '/statistics']) {
    await page.goto(`/#/focus${screen}`);
    await expect(page.locator('main h1')).toBeVisible();
    await checkNoOverflow(page);
    await checkTapTargets(page);
  }
});

test('a project lists every finished task, the newest few first', async ({ page }) => {
  await open(page, '/#/focus/projects/steeldes');
  const rows = page.getByRole('list', { name: 'Parked and finished' }).getByRole('listitem');
  for (const n of [1, 2, 3, 4, 5]) {
    await page.getByRole('button', { name: 'New task', exact: true }).last().click();
    const sheet = page.getByRole('dialog', { name: /New/ });
    await sheet.getByLabel('Task', { exact: true }).fill(`Made up chore ${n}`);
    await sheet.getByRole('button', { name: /^Add/ }).click();
    await button(page, `Finish Made up chore ${n}`).click();
  }
  await expect(rows).toHaveCount(3);
  await page.getByRole('button', { name: 'Show more' }).click();
  await expect(rows).toHaveCount(5);
});
