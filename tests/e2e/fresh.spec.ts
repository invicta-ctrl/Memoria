// A new app: every screen is good while empty, and its one button starts it. Pictures go to test-results/fresh/.
import type { Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, openApp, test } from './support';

test.use({ sample: false });

/** Address, the line that says what will be here, and the button that starts it. */
const SCREENS: [name: string, path: string, line: string, button: string][] = [
  ['home', '/', 'Your workouts show here.', 'New workout'],
  ['pulse', '/#/pulse', 'Your sleep, your one thing and what is due show here.', 'Log sleep'],
  ['mind', '/#/mind', 'Your notes, workouts and finished tasks become a map here.', 'Write a note'],
  ['mind-brain', '/#/mind/brain', 'Your notes, workouts and finished tasks become a map here.', 'Write a note'],
  ['mind-loops', '/#/mind/loops', 'Your notes, workouts and finished tasks become a map here.', 'Write a note'],
  ['mind-treemap', '/#/mind/treemap', 'Your notes, workouts and finished tasks become a map here.', 'Write a note'],
  ['mind-days', '/#/mind/days', 'Your notes, workouts and finished tasks become a map here.', 'Write a note'],
  ['notes', '/#/notes', 'The thoughts you write or say show here.', 'New note'],
  ['notes-topics', '/#/notes/topics', 'The thoughts you write or say show here.', 'New note'],
  ['notes-people', '/#/notes/people', 'The thoughts you write or say show here.', 'New note'],
  ['notes-dates', '/#/notes/dates', 'The thoughts you write or say show here.', 'New note'],
  ['body-today', '/#/body', 'Write your first workout and it shows here.', 'New workout'],
  ['body-train', '/#/body/train', 'The workouts you write and the runs you log show here.', 'New workout'],
  ['body-eat', '/#/body/fuel', 'Say what you have', 'Set food targets'],
  ['body-progress', '/#/body/3d', 'Your muscles light up here as you log workouts.', 'New workout'],
  ['rhythm', '/#/rhythm', 'The habits you keep show here.', 'New habit'],
  ['rhythm-statistics', '/#/rhythm/statistics', 'Your streaks and months show here once you keep a habit.', 'Start a habit'],
  ['focus', '/#/focus', 'Your projects and their next steps show here.', 'New project'],
  ['focus-projects', '/#/focus/projects', 'Your projects and their next steps show here.', 'New project'],
  ['focus-calendar', '/#/focus/calendar', 'Your projects and their next steps show here.', 'New project'],
  ['focus-statistics', '/#/focus/statistics', 'Your projects and their next steps show here.', 'Back to Focus'],
  ['network', '/#/network', 'The people in your life show here.', 'Add person'],
  ['profile', '/#/me', 'Your training lights up here', 'New workout'],
  ['core', '/#/?core', 'Devices and storage show here once a server is connected.', 'Save a copy'],
];

/** A count of nothing, a share of nothing or a made-up device: what an empty screen must not say. */
const ZEROS = /(^|[^\d.,])0 (notes?|nodes|links|habits?|tasks?|people|person|kcal|g protein|days?|sessions?)\b|\b0(\.0)?%|Primus|Omnitrix|Sample/;

async function look(page: Page, name: string, project: string) {
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
    await checkNoOverflow(page);
    await checkTapTargets(page);
    await checkAccessibility(page);
    await page.screenshot({ path: `test-results/fresh/${project}-${scheme}-${name}.png`, fullPage: !name.startsWith('core') });
  }
}

for (const [name, path, line, button] of SCREENS) {
  test(`empty ${name}: one line, one button, no zeros`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await openApp(page, path);
    const where = name === 'core' ? page.getByRole('dialog', { name: 'Core' }) : page.locator('main');
    await expect(where.getByText(line, { exact: true })).toBeVisible();
    await expect(where.getByRole(/Back|Write|Start/.test(button) ? 'link' : 'button', { name: button }).or(where.getByRole('link', { name: button })).first()).toBeVisible();
    await expect(where).not.toHaveText(ZEROS);
    // No count beside an area with nothing in it, and no chart or map of nothing.
    await expect(page.locator('.nav-badge')).toHaveCount(0);
    await expect(page.locator('main canvas, main .day-strip, main .ui-year, main table')).toHaveCount(0);
    await look(page, name, info.project.name);
  });
}

test('empty search and More say what they are for', async ({ page }, info) => {
  await openApp(page);
  await page.keyboard.press('Control+k');
  const search = page.getByRole('dialog', { name: 'Search' });
  await expect(search.getByText('Your notes, tasks, people and workouts are found here.')).toBeVisible();
  await expect(search.getByRole('group', { name: 'Browse' })).toHaveCount(0);
  await look(page, 'search', info.project.name);
  await search.getByRole('link', { name: 'Write a note' }).click();
  await expect(page.getByRole('dialog', { name: 'New note' })).toBeVisible();
  await page.keyboard.press('Escape');

  const more = page.locator('.dock').getByRole('button', { name: 'More' });
  if (!(await more.isVisible())) return;
  await openApp(page);
  await more.click();
  const sheet = page.getByRole('dialog', { name: 'More' });
  await expect(sheet.getByRole('link', { name: /Notes/ })).toBeVisible();
  await expect(sheet).not.toHaveText(ZEROS);
  await look(page, 'more', info.project.name);
});

test('each empty screen’s button starts it', async ({ page }, info) => {
  await openApp(page, '/#/mind');
  await page.getByRole('link', { name: 'Write a note' }).click();
  const write = page.getByRole('dialog', { name: 'New note' });
  await write.getByRole('textbox').fill('A first thought #start');
  await write.getByRole('button', { name: /^Save/ }).click();
  await expect(page.getByRole('link', { name: /A first thought/ })).toBeVisible();

  await page.goto('/#/focus');
  await page.getByRole('button', { name: 'New project' }).click();
  const project = page.getByRole('dialog', { name: 'New project' });
  await project.getByLabel('Project').fill('Garden');
  await project.getByLabel('Next step').fill('Buy seeds');
  await project.getByRole('button', { name: 'Add project' }).click();
  await expect(page.getByText('Buy seeds').first()).toBeVisible();
  await expect(page.getByText(/Kawing/)).toHaveCount(0);
  await look(page, 'focus-after-first-project', info.project.name);
  await page.goto('/#/focus/projects');
  await expect(page.getByRole('heading', { name: 'Projects', level: 2 })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Academic|Astral/ })).toHaveCount(0);

  await page.goto('/#/rhythm');
  await page.getByRole('button', { name: 'New habit' }).click();
  const habit = page.getByRole('dialog', { name: 'New habit' });
  await habit.getByLabel('Name').fill('Stretch');
  await habit.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('list', { name: 'Habits' }).getByText('Stretch').first()).toBeVisible();

  await page.goto('/#/network');
  await page.getByRole('button', { name: 'Add person' }).click();
  const person = page.getByRole('dialog', { name: 'Add a person' });
  await person.getByLabel('Name').fill('Robin Example');
  await person.getByRole('button', { name: 'Add person' }).click();
  await expect(page.getByRole('button', { name: /Robin Example/ })).toBeVisible();

  await page.goto('/#/body/fuel');
  await page.getByRole('link', { name: /^Log (breakfast|lunch|dinner|food)$/ }).click();
  const log = page.getByRole('dialog', { name: 'Log food' });
  await log.getByLabel('What did you eat?').fill('2 eggs');
  await log.getByRole('button', { name: /^Boiled egg/ }).click();
  await log.getByRole('button', { name: 'Log it' }).click();
  await expect(page.getByRole('region', { name: 'Fuel today' }).locator('.hero-number')).toContainText(/1[45]\d/);
  await page.getByRole('button', { name: 'Set food targets' }).click();
  const targets = page.getByRole('form', { name: 'Food targets' });
  await look(page, 'body-eat-targets', info.project.name);
  await targets.getByLabel('Rest day (kcal)').fill('2000');
  await targets.getByLabel('Moderate day (kcal)').fill('2200');
  await targets.getByLabel('Heavy day (kcal)').fill('2400');
  await targets.getByLabel('Protein (g a day)').fill('110');
  await targets.getByRole('button', { name: 'Save targets' }).click();
  await expect(page.getByRole('region', { name: 'Fuel left today' }).locator('.hero-number')).toContainText(/1,8\d\d/);

  await page.goto('/#/pulse');
  await page.getByRole('button', { name: 'Log sleep' }).first().click();
  await page.getByLabel('Hours slept last night').fill('7');
  await page.getByRole('button', { name: 'Log sleep', exact: true }).last().click();
  await expect(page.getByRole('region', { name: 'Sleep' })).toContainText('Last night');

  // A task, in the project made above.
  await page.goto('/#/focus');
  await page.getByRole('button', { name: 'New task', exact: true }).first().click();
  const task = page.getByRole('dialog', { name: 'New task' });
  await task.getByLabel('Task', { exact: true }).fill('Water the beds');
  await task.getByRole('button', { name: /^Add/ }).click();
  await expect(page.getByText('Water the beds').first()).toBeVisible();

  await page.goto('/#/');
  await page.getByRole('link', { name: 'New workout' }).click();
  await page.getByRole('textbox', { name: 'Workout name' }).fill('First lift');
  await page.getByRole('button', { name: 'Add exercise' }).click();
  await page.getByRole('dialog', { name: 'Add exercise' }).getByRole('button', { name: 'Back squat' }).click();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await page.goto('/#/body/train');
  await expect(page.getByText('First lift').first()).toBeVisible();

  // What was made stays.
  await page.reload();
  await page.goto('/#/focus');
  await expect(page.getByText('Buy seeds').first()).toBeVisible();
});
