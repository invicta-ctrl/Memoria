import type { Page } from '@playwright/test';
import { SCHEMA_VERSION } from '../../src/core/data-adapter';
import { createSeed } from '../fixtures/sample';
import { checkAccessibility, checkFigures, checkNoOverflow, checkTapTargets, expect, heading, openApp, readSaved, test, writeSaved } from './support';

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

/** Takes whole lists out of the saved data. Reload to see it. */
const deleteSaved = (page: Page, lists: string[]) => page.evaluate((gone) => new Promise<void>((resolve, reject) => {
  const open = indexedDB.open('memoria', 1);
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const t = open.result.transaction(['rows', 'meta'], 'readwrite');
    t.objectStore('rows').openCursor().onsuccess = (event) => {
      const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
      if (!cursor) return;
      if (gone.includes((cursor.value as { c: string }).c)) cursor.delete();
      cursor.continue();
    };
    t.oncomplete = () => { open.result.close(); resolve(); };
    t.onabort = () => reject(t.error);
  };
}), lists);

/** The 3D figure is only drawn once its place has come on screen. */
const shape3d = async (page: Page) => {
  await page.locator('.body-canvas').scrollIntoViewIfNeeded();
  // Software drawing can take a while.
  await expect(page.locator('.body-canvas canvas')).toHaveCount(1, { timeout: 20_000 });
  await expect(page.getByText('Loading the 3D view.')).toHaveCount(0, { timeout: 20_000 });
};

/** One card on Train: a saved workout or a weekly run. */
const workoutRow = (page: Page, name: string) => page.getByRole('region', { name: 'Workouts' }).getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) });

test('four tabs that have links, and Train holds the workouts and the rest of the week', async ({ page }) => {
  // A Monday noon: a day's own workout says "today" in place of its weekday, and the two named below are still ahead.
  await page.clock.setFixedTime(new Date(2026, 2, 9, 12));
  await openApp(page, '/#/body');
  await expect(heading(page, 'Body')).toBeVisible();
  await expect(tab(page, 'Today')).toHaveAttribute('aria-selected', 'true');
  await tab(page, 'Train').click();
  await expect(page).toHaveURL(/#\/body\/train$/);
  await expect(page.getByText('5 workouts', { exact: true })).toBeVisible();
  for (const name of ['Upper A', 'Upper B', 'Upper C', 'Lower A', 'Lower B', 'Easy run', 'Tempo run', 'Interval run', 'Long run']) await expect(workoutRow(page, name).getByRole('link', { name: `Start ${name}` })).toBeVisible();
  await expect(workoutRow(page, 'Upper B')).toContainText(/\d+ min\s*Wed/);
  await expect(workoutRow(page, 'Easy run')).toContainText('5 km, Tue 06:00');
  await expect(workoutRow(page, 'Easy run').getByRole('link', { name: 'Easy run', exact: true })).toHaveAttribute('href', '#/body/train/run-easy');
  const also = page.getByRole('region', { name: 'Also every week' });
  await expect(also.getByRole('link', { name: /BJJ/ })).toHaveCount(3);
  await expect(also.getByRole('link', { name: /Upper|Lower/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'New workout' })).toBeVisible();
  await checkAll(page);
  await tab(page, 'Eat').click();
  await expect(page).toHaveURL(/#\/body\/fuel$/);
  await page.reload();
  await expect(tab(page, 'Eat')).toHaveAttribute('aria-selected', 'true');
});

test('the filters show only the groups that are there, and a card opens its workout', async ({ page }) => {
  await wednesday(page);
  await openApp(page, '/#/body/train');
  const filters = page.getByRole('group', { name: 'Show' });
  await expect(filters.getByRole('radio')).toHaveCount(4);
  await filters.getByRole('radio', { name: 'Lower body' }).check();
  await expect(page.getByRole('region', { name: 'Workouts' }).getByRole('heading', { level: 3 })).toHaveText(['Lower A', 'Lower B']);
  await filters.getByRole('radio', { name: 'Runs' }).check();
  await expect(page.getByRole('region', { name: 'Workouts' }).getByRole('heading', { level: 3 })).toHaveText(['Easy run', 'Tempo run', 'Interval run', 'Long run']);
  await filters.getByRole('radio', { name: 'All workouts' }).check();

  // Anywhere on the card opens the workout; Start stands beside that link.
  await workoutRow(page, 'Upper A').locator('article').click({ position: { x: 40, y: 60 } });
  await expect(page).toHaveURL(/#\/body\/workout\/workout-upper-a\/details$/);
  await expect(heading(page, 'Upper A')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(0);
  const about = page.getByRole('region', { name: 'Upper A' });
  await expect(about.locator('dl > div')).toHaveText([/Sets17/, /Minutes\d+/, /Exercises5/]);
  await expect(about.getByRole('list', { name: 'Muscles' }).getByRole('listitem')).toHaveText(['Chest', 'Triceps', 'Biceps', 'Back']);
  await expect(about.getByRole('list', { name: 'Exercises' }).getByRole('listitem').first()).toContainText('4 × 6, 60 kg, rest 1:30');
  // Start is on screen before anything is scrolled.
  await expect(page.getByRole('link', { name: 'Start Upper A' })).toBeInViewport({ ratio: 1 });
  const figure = page.getByRole('img', { name: /^Front view\. Works chest/ });
  await expect(figure).toBeVisible();
  await expect.poll(() => figure.locator('img').evaluateAll((images) => images.map((img) => (img as HTMLElement).dataset.part).filter((part) => part !== 'figure').sort())).toEqual(['back', 'biceps', 'chest', 'forearms', 'shoulders', 'triceps']);
  await page.getByRole('radio', { name: 'Back', exact: true }).click();
  await expect(page.getByRole('img', { name: /^Back view\./ })).toBeVisible();
  await checkAll(page);

  await about.getByRole('link', { name: 'Edit', exact: true }).click();
  await expect(heading(page, 'Edit workout')).toBeVisible();
  await page.goto('/#/body/workout/workout-gone/details');
  await expect(page.getByText('That workout is no longer here.')).toBeVisible();
  await page.getByRole('link', { name: 'Back to Train' }).click();
  await expect(page).toHaveURL(/#\/body\/train$/);
});

test('on a phone, Start and Done stand clear of the tab bar without scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const clear = async (name: string | RegExp, role: 'link' | 'button') => {
    const [control, bar] = [await page.getByRole(role, { name }).boundingBox(), await page.locator('.dock').boundingBox()];
    expect(control!.y + control!.height).toBeLessThanOrEqual(bar!.y);
  };
  await openApp(page, '/#/body/workout/workout-upper-a/details');
  await clear('Start Upper A', 'link');
  await openApp(page, '/#/body/train/upper-a');
  await expect(page.getByRole('link', { name: 'Back to Train' })).toBeVisible();
  await clear(/^Done/, 'button');
});

const todays = (page: Page) => page.getByRole('region', { name: 'Today' });
const yourDay = (page: Page) => page.getByRole('region', { name: 'Your day' }).getByRole('listitem');
const strip = (page: Page) => page.getByRole('list', { name: 'This week' }).getByRole('listitem');
/** What a screen reader hears for one day of the strip, Monday being 0. */
const spoken = (page: Page, day: number) => strip(page).nth(day).locator('.visually-hidden');

test('Today starts the next session, then opens what was done', async ({ page }) => {
  await wednesday(page);
  await openApp(page, '/#/body');
  await expect(strip(page)).toHaveCount(7);
  await expect(spoken(page, 2)).toHaveText('Wednesday 11, today, Upper B, to do, BJJ, 6 to 8 PM, to do');
  await expect(strip(page).nth(2)).toHaveAttribute('aria-current', 'date');
  await expect(todays(page)).toContainText('0 of 2 done');
  await expect(page.getByText('2 sessions today', { exact: true })).toBeVisible();
  await expect(todays(page)).toContainText(/\d+ min\s*4 exercises/);
  await expect(todays(page).getByRole('link', { name: 'Upper B', exact: true })).toHaveAttribute('href', '#/body/workout/workout-upper-b/details');
  await expect(todays(page).getByRole('link', { name: /BJJ/ })).toHaveAttribute('href', '#/body/train/bjj-wed');
  // Food stays, below the workouts, and opens Eat.
  const food = page.getByRole('link', { name: /kcal left.*\d+ g protein left/ });
  await expect(food).toHaveAttribute('href', '#/body/fuel');
  expect((await food.boundingBox())!.y).toBeGreaterThan((await todays(page).boundingBox())!.y);
  const times = await yourDay(page).locator('time').allInnerTexts();
  expect(times.length).toBeGreaterThan(1);
  expect([...times].sort()).toEqual(times);
  await checkAll(page);

  await page.getByRole('link', { name: 'Start Upper B' }).click();
  await expect(page).toHaveURL(/#\/body\/train\/upper-b$/);
  await done(page).click();
  await page.goto('/#/body');
  // While it is open, Continue is the one main action.
  await expect(page.getByRole('link', { name: 'Continue Upper B' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Start Upper B' })).toHaveClass(/btn-secondary/);
  await checkAll(page);
  await page.getByRole('link', { name: 'Continue Upper B' }).click();
  await endAndFinish(page, 'Upper B');
  await page.getByRole('radio', { name: 'Hard', exact: true }).check();
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Upper B saved.' })).toBeVisible();

  await tab(page, 'Today').click();
  await expect(todays(page)).toContainText('1 of 2 done');
  await expect(spoken(page, 2)).toHaveText('Wednesday 11, today, Upper B, done, BJJ, 6 to 8 PM, to do');
  await expect(page.getByRole('link', { name: 'Start Upper B' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Start BJJ, 6 to 8 PM' })).toHaveClass(/btn-primary/);
  await expect(yourDay(page).filter({ hasText: 'Upper B' })).toContainText('Done');
  await checkAll(page);
  await todays(page).getByRole('link', { name: /Upper B.*Done, 1 lift/ }).click();
  await expect(page.getByRole('dialog', { name: 'Upper B' })).toBeVisible();
});

test('a moved session shows on its new day, and a day with everything let go is a rest day', async ({ page }) => {
  await wednesday(page);
  await openApp(page, '/#/body');
  await page.getByRole('button', { name: 'Change Upper B' }).click();
  await page.getByRole('dialog', { name: 'Upper B' }).getByRole('button', { name: /^Saturday/ }).click();
  await expect(spoken(page, 2)).toHaveText('Wednesday 11, today, BJJ, 6 to 8 PM, to do');
  await expect(spoken(page, 5)).toHaveText('Saturday 14, Interval run, to do, Upper B, to do');

  await page.getByRole('button', { name: 'Change BJJ, 6 to 8 PM' }).click();
  await page.getByRole('dialog', { name: 'BJJ, 6 to 8 PM' }).getByRole('button', { name: 'Let it go' }).click();
  await expect(spoken(page, 2)).toHaveText('Wednesday 11, today, rest');
  await expect(strip(page).nth(2)).toContainText('rest');
  await expect(todays(page)).toContainText('A rest day.');
  await expect(todays(page)).not.toContainText('done');
  await checkAll(page);
  await todays(page).getByRole('link', { name: 'Start a workout' }).click();
  await expect(workoutRow(page, 'Upper A').getByRole('link', { name: 'Start Upper A' })).toBeVisible();
});

test('Today fits and can be pressed at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await wednesday(page);
  await openApp(page, '/#/body');
  await checkAll(page);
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
  const row = workoutRow(page, 'Upper B');
  await expect(row).toContainText('Saturday');
  const inPlan = row.getByRole('button', { name: 'Change Upper B' });
  await inPlan.click();
  await sheet.getByRole('button', { name: 'Back to Wednesday' }).click();
  await expect(sheet).toBeHidden();
  await expect(row).not.toContainText('Saturday');
  await inPlan.click();
  await sheet.getByRole('button', { name: 'Let it go' }).click();
  await expect(sheet).toBeHidden();
  await expect(row).toContainText('Let go');
  await tab(page, 'Today').click();
  await expect(page.getByRole('link', { name: 'Start Upper B' })).toHaveCount(0);
  await expect(todays(page)).not.toContainText('Upper B');
  await expect(spoken(page, 2)).not.toContainText('Upper B');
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
  const row = page.getByRole('link', { name: /Run, 5 km.*06:40/ });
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
  await page.getByRole('link', { name: /Run, 6 km/ }).click();
  await sheet.getByRole('button', { name: 'Delete this workout' }).click();
  await sheet.getByRole('button', { name: 'Delete for good' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('link', { name: /Run, 6 km/ })).toHaveCount(0);
});

test('nothing is changed for the person, and nothing waits for an answer', async ({ page }) => {
  await wednesday(page);
  await openApp(page, '/#/body');
  await expect(page.getByRole('link', { name: 'Start Upper B' })).toBeVisible();
  for (const name of ['Changed for you', 'Waiting for your tap', 'Recovery', 'How do you want to pick this up?']) await expect(page.getByRole('heading', { name })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /What I’ve learned/ })).toHaveCount(0);
  // What was noticed has its own page under Eat, and it says that nothing is changed by it.
  await page.goto('/#/body/learned');
  await expect(heading(page, 'What I’ve learned')).toBeVisible();
  await expect(page.getByText('Your workouts and targets stay as you set them.')).toBeVisible();
});

test('with no workout and no plan, Today is one line and New workout', async ({ page }) => {
  await wednesday(page);
  await openApp(page, '/#/body');
  // The sample without its plan, its workouts and today's meals.
  await deleteSaved(page, ['body.split', 'body.workouts', 'body.meals']);
  await page.reload();
  await expect(page.getByText('Write your first workout and it shows here.')).toBeVisible();
  await checkAll(page);
  await page.getByRole('link', { name: 'New workout' }).click();
  await expect(heading(page, 'New workout')).toBeVisible();
});

const total = (page: Page) => page.getByRole('status').filter({ hasText: 'exercise' });
const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const names = (page: Page) => page.locator('.body-item h3 b').allInnerTexts();

/** The main button of a session. */
const done = (page: Page) => page.getByRole('button', { name: /^Done/ });
const sets = (page: Page) => page.getByRole('list', { name: 'Sets' }).getByRole('button');
const restLeft = (page: Page) => page.getByRole('timer', { name: 'Rest left' });

async function endAndFinish(page: Page, name: string) {
  await page.getByRole('button', { name: 'End', exact: true }).click();
  await page.getByRole('dialog', { name: `End ${name}?` }).getByRole('button', { name: 'Finish' }).click();
  await expect(heading(page, `${name} is done`)).toBeVisible();
}

/** Adds an exercise that is not on the list yet, so no earlier sets change its numbers. */
async function addNew(page: Page, name: string) {
  await page.getByRole('button', { name: 'Add exercise' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add exercise' });
  await sheet.getByLabel('Search or new name').fill(name);
  await sheet.getByRole('button', { name: `Add ${name}`, exact: true }).click();
  await sheet.getByRole('checkbox', { name: 'Core' }).check();
  await sheet.getByRole('button', { name: `Add ${name}`, exact: true }).click();
  await expect(sheet).toBeHidden();
}

test('a workout is built from nothing, keeps its draft, and is saved, changed, copied and deleted', async ({ page }) => {
  await wednesday(page);
  await openApp(page, '/#/body/train');
  await page.getByRole('link', { name: 'New workout' }).click();
  await expect(heading(page, 'New workout')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(0);
  await expect(total(page)).toContainText('No time yet');

  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Name the workout.' })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Add at least one exercise.' })).toBeVisible();
  await expect(field(page, 'Workout name')).toBeFocused();
  await field(page, 'Workout name').fill('Carry day');

  await addNew(page, 'Sled push');
  // Focus goes to the new one, which is open.
  await expect(page.getByRole('button', { name: /^Sled push/ })).toBeFocused();
  // 3 x 10 x 4 s of work and 2 x 1:30 of rest.
  await expect(total(page)).toContainText('About 5 min');
  await expect(total(page)).toContainText('1 exercise, 3 sets');
  await addNew(page, 'Yoke walk');
  await expect(total(page)).toContainText('About 12 min');
  await page.getByRole('button', { name: 'More, Yoke walk sets' }).click();
  await expect(total(page)).toContainText('About 14 min');
  await field(page, 'Yoke walk sets').fill('25');
  await expect(page.getByRole('alert').filter({ hasText: 'from 1 to 20' })).toBeVisible();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(field(page, 'Yoke walk sets')).toBeVisible();
  await field(page, 'Yoke walk sets').fill('2');
  // 300 s, 90 s to change over, then 2 x 40 s and 90 s of rest: 560 s.
  await expect(total(page)).toContainText('About 9 min');

  // The rest for all moves every exercise that has none of its own.
  await field(page, 'Yoke walk rest').fill('2:00');
  await field(page, 'Yoke walk rest').blur();
  await page.getByRole('button', { name: 'More, Rest between sets' }).click();
  await expect(field(page, 'Rest between sets')).toHaveValue('1:45');
  await expect(field(page, 'Yoke walk rest')).toHaveValue('2:00');
  await expect(page.getByRole('button', { name: /^Sled push/ })).toContainText('rest 1:45');

  await page.getByRole('button', { name: 'Move or remove Yoke walk' }).click();
  await page.getByRole('button', { name: 'Move up' }).click();
  expect(await names(page)).toEqual(['Yoke walk', 'Sled push']);
  await expect(page.getByRole('button', { name: 'Move up' })).toBeFocused();
  await page.getByRole('button', { name: 'Move down' }).click();
  expect(await names(page)).toEqual(['Sled push', 'Yoke walk']);
  await expect(page.getByRole('button', { name: 'Move down' })).toBeFocused();
  await page.getByRole('button', { name: 'Time it' }).click();
  await field(page, 'Yoke walk seconds').fill('40');

  await page.getByRole('button', { name: 'Tue', exact: true }).click();
  await page.getByRole('button', { name: 'Sat', exact: true }).click();

  await page.reload();
  await expect(page.getByText('Not saved yet.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Discard', exact: true })).toBeVisible();
  await expect(field(page, 'Workout name')).toHaveValue('Carry day');
  await expect(page.getByRole('button', { name: 'Sat', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /^Yoke walk/ })).toContainText('2 × 40 s, rest 2:00');

  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page).toHaveURL(/#\/body\/train$/);
  await expect(page.getByRole('status').filter({ hasText: 'Carry day saved.' })).toBeAttached();
  await expect(workoutRow(page, 'Carry day')).toContainText(/\d+ min\s*Tue, Sat/);

  const editFromTrain = async (name: string) => {
    await workoutRow(page, name).getByRole('link', { name, exact: true }).click();
    await page.getByRole('link', { name: `Edit ${name}` }).click();
  };
  await editFromTrain('Carry day');
  await expect(heading(page, 'Edit workout')).toBeVisible();
  await expect(page.getByText('Not saved yet.')).toHaveCount(0);
  await field(page, 'Workout name').fill('Carry night');
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(workoutRow(page, 'Carry night')).toContainText('Tue, Sat');

  await editFromTrain('Carry night');
  await page.getByRole('button', { name: 'Copy or delete' }).click();
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(field(page, 'Workout name')).toHaveValue('Carry night copy');
  await expect(page.getByRole('button', { name: 'Tue', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Copy or delete' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Delete for good' }).click();
  await expect(page).toHaveURL(/#\/body\/train$/);
  await expect(workoutRow(page, 'Carry night copy')).toHaveCount(0);
  await expect(workoutRow(page, 'Carry night')).toBeVisible();
});

test('a workout with no day starts with what was written, and is logged', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 2, 11, 12) });
  await openApp(page, '/#/body/workout/new');
  await field(page, 'Workout name').fill('Anytime');
  await addNew(page, 'Sled push');
  await field(page, 'Sled push weight in kg').fill('42.5');
  await field(page, 'Sled push sets').fill('2');
  await page.getByRole('button', { name: 'Less, Sled push rest' }).click();
  await addNew(page, 'Wall sit');
  await page.getByRole('button', { name: 'Move or remove Wall sit' }).click();
  await page.getByRole('button', { name: 'Time it' }).click();
  await page.getByRole('button', { name: 'Save workout' }).click();

  await workoutRow(page, 'Anytime').getByRole('link', { name: 'Start Anytime' }).click();
  await expect(page).toHaveURL(/#\/body\/train\/workout-/);
  await expect(field(page, 'Reps')).toHaveValue('10');
  await expect(field(page, 'Weight in kg')).toHaveValue('42.5');
  await expect(sets(page)).toHaveText(['Set 1', 'Set 2']);
  await expect(done(page)).toHaveText('Done, rest 1:15');
  await done(page).click();
  await expect(restLeft(page)).toHaveText(/^1:(15|14)$/);
  await page.getByRole('button', { name: /^2, Wall sit/ }).click();
  await expect(field(page, 'Seconds')).toHaveValue('30');
  await expect(sets(page)).toHaveCount(3);
  await done(page).click();
  await endAndFinish(page, 'Anytime');
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Anytime saved.' })).toBeVisible();

  const saved = (await readSaved(page, 'body.sessions')).map((r) => r.v as { title: string; workoutId?: string; splitId?: string; sets: object[] }).find((s) => s.title === 'Anytime')!;
  expect(saved.workoutId).toMatch(/^workout-/);
  expect(saved.splitId).toBeUndefined();
  expect(saved.sets).toMatchObject([{ reps: 10, loadKg: 42.5 }, { reps: 1, loadKg: 0, seconds: 30 }]);
});

for (const width of [320, 390]) {
  test(`the builder and its sheet fit and can be pressed at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openApp(page, '/#/body/workout/workout-upper-a');
    await expect(field(page, 'Bench press sets')).toBeVisible();
    await field(page, 'Bench press weight in kg').fill('102.5');
    await page.getByRole('button', { name: 'Move or remove Bench press' }).click();
    await checkAll(page);
    // Two steppers share a row, also on the smallest phone.
    const [sets, reps] = [await field(page, 'Bench press sets').boundingBox(), await field(page, 'Bench press reps').boundingBox()];
    expect(sets!.y).toBe(reps!.y);
    await page.getByRole('button', { name: 'Add exercise' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add exercise' });
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(500);
    await checkAll(page);
    await sheet.getByLabel('Search or new name').fill('Sled push');
    await sheet.getByRole('button', { name: 'Add Sled push' }).click();
    await checkAll(page);
  });
}

test('Eat shows the calories left', async ({ page }) => {
  await wednesday(page);
  await page.goto('/#/body/fuel');
  const fuel = page.getByRole('region', { name: 'Fuel left today' }).locator('.hero-number');
  const before = await fuel.innerText();
  await page.goto('/#/body/fuel/log').then(() => page.getByRole('button', { name: /^Three boiled eggs/ }).filter({ hasText: '230 kcal' }).click());
  await expect(fuel).not.toHaveText(before);
});

test('logs a lift with a rest timer and reaches Rhythm', async ({ page }) => {
  await page.clock.install();
  await openApp(page, '/#/body/train/upper-a');
  // Nothing done, so there is nothing to finish or save.
  await page.getByRole('button', { name: 'End', exact: true }).click();
  const end = page.getByRole('dialog', { name: 'End Upper A?' });
  await expect(end.getByRole('button', { name: 'Discard' })).toBeVisible();
  await expect(end.getByRole('button', { name: 'Finish' })).toHaveCount(0);
  await end.getByRole('button', { name: 'Keep going' }).click();
  await expect(end).toBeHidden();

  await done(page).click();
  await expect(restLeft(page)).toHaveText(/^1:(30|29)$/);
  await checkAll(page);
  await page.clock.fastForward(91_000);
  await expect(page.getByText('Rest over. Next set.')).toBeVisible();

  await endAndFinish(page, 'Upper A');
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Upper A saved.' })).toBeVisible();
  await page.goto('/#/rhythm');
  await expect(page.getByRole('button', { name: 'Train', exact: true })).toHaveAccessibleDescription(/Done,/);
});

test('a whole session, set by set, to Finish', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 2, 11, 12) });
  await openApp(page, '/#/body/train/upper-b');
  await expect(heading(page, 'Upper B')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(0);
  await expect(page.getByText(/Exercise 1 of 4/)).toBeVisible();
  await expect(page.getByText(/^Last time/)).toBeVisible();
  await expect(field(page, 'Weight in kg')).toHaveValue('40');
  await expect(field(page, 'Reps')).toHaveValue('6');
  await expect(done(page)).toHaveText('Done, rest 1:30');
  await done(page).click();
  await expect(restLeft(page)).toHaveText(/^1:(30|29)$/);
  await page.getByRole('button', { name: '+15 s' }).click();
  await expect(restLeft(page)).toHaveText(/^1:4[45]$/);
  await page.getByRole('button', { name: '−15 s' }).click();
  await expect(restLeft(page)).toHaveText(/^1:(30|29|28)$/);
  await page.clock.fastForward(91_000);
  await expect(page.getByRole('status').filter({ hasText: 'Rest over. Next set.' })).toBeVisible();
  await expect(restLeft(page)).toHaveCount(0);
  // It waits for the person.
  await expect(sets(page).nth(1)).toHaveAttribute('aria-current', 'step');
  await expect(sets(page).nth(1)).toHaveText('Set 2');

  for (let set = 2; set < 14; set += 1) await done(page).click();
  await page.getByRole('button', { name: 'Skip rest' }).click();
  await expect(restLeft(page)).toHaveCount(0);
  // Nothing rests after the last set of all.
  await expect(done(page)).toHaveText('Done');
  await done(page).click();
  await expect(heading(page, 'Upper B is done')).toBeFocused();
  await expect(page.getByText('2 min, 14 sets, 4 exercises')).toBeVisible();
  await expect(page.getByRole('meter', { name: 'This week' })).toHaveAttribute('aria-valuetext', /^[1-9]\d* of [1-9]\d*$/);
  expect((await readSaved(page, 'body.sessions')).filter((r) => (r.v as { date: string }).date === '2026-03-11')).toEqual([]);

  await page.getByRole('radio', { name: 'Good', exact: true }).check();
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(page).toHaveURL(/#\/body\/train$/);
  await expect(page.getByRole('status').filter({ hasText: 'Upper B saved.' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Continue/ })).toHaveCount(0);
  const today = (await readSaved(page, 'body.sessions')).map((r) => r.v as { date: string; sets: object[] }).filter((v) => v.date === '2026-03-11');
  expect(today).toHaveLength(1);
  expect(today[0]).toMatchObject({ splitId: 'upper-b', workoutId: expect.any(String), title: 'Upper B', durationMin: 2, effort: 5 });
  expect(today[0]!.sets).toHaveLength(14);
});

test('the session and its running rest come back after a reload, and from Train and Today', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 2, 11, 12) });
  await openApp(page, '/#/body/train/upper-b');
  await field(page, 'Weight in kg').fill('42.5');
  await done(page).click();
  await page.clock.fastForward(20_000);
  await page.reload();
  await expect(restLeft(page)).toHaveText(/^1:(10|09|08|07)$/);
  await expect(page.getByText(/^Time 0:2\d$/)).toBeVisible();
  await expect(page.getByText('Exercise 1 of 4')).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Sets done' })).toHaveAttribute('aria-valuetext', '1 of 14 sets');
  await expect(sets(page).first()).toHaveAccessibleName('Set 1, 6 reps, done');
  await expect(page.getByText('The workout changed. Done sets are kept.')).toHaveCount(0);
  // What was typed for one set carries to the next.
  await expect(field(page, 'Weight in kg')).toHaveValue('42.5');

  await page.goto('/#/body/train');
  await expect(page.getByRole('link', { name: 'Continue Upper B' })).toBeVisible();
  await checkAll(page);
  await page.goto('/#/body');
  await page.getByRole('link', { name: 'Continue Upper B' }).click();
  await expect(sets(page).nth(1)).toHaveAttribute('aria-current', 'step');
});

test('sets are skipped, corrected, undone and done in another order', async ({ page }) => {
  await openApp(page, '/#/body/train/upper-a');
  await page.getByRole('button', { name: 'Skip this set' }).click();
  await expect(sets(page).first()).toHaveText('Skipped');
  await expect(restLeft(page)).toHaveCount(0);
  await done(page).click();

  await sets(page).nth(1).click();
  await field(page, 'Reps').fill('5');
  await expect(sets(page).nth(1)).toHaveText('5 reps');
  await page.getByRole('button', { name: 'Next set' }).click();
  await expect(field(page, 'Reps')).toHaveValue('5');

  // An exercise further down first, from the list of what is next.
  await page.getByRole('region', { name: 'Next' }).getByRole('button').nth(2).click();
  await expect(page.getByText(/Exercise 4 of 5/)).toBeVisible();
  await done(page).click();
  await page.getByRole('navigation', { name: 'Exercises' }).getByRole('button').first().click();
  await sets(page).nth(1).click();
  await page.getByRole('button', { name: 'Undo this set' }).click();
  await expect(sets(page).nth(1)).toHaveText('Set 2');

  await endAndFinish(page, 'Upper A');
  await expect(page.getByText('1 set, 1 exercise')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(heading(page, 'Upper A')).toBeFocused();
  await endAndFinish(page, 'Upper A');
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Upper A saved.' })).toBeVisible();
  const last = (await readSaved(page, 'body.sessions')).map((r) => r.v as { title: string; completedAt: string; sets: { exerciseId: string }[] }).sort((a, b) => b.completedAt.localeCompare(a.completedAt))[0]!;
  expect(last.sets.map((set) => set.exerciseId)).toEqual(['curl']);
});

test('a set by time counts down, or is just marked done', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 2, 11, 12) });
  await openApp(page, '/#/body/workout/new');
  await field(page, 'Workout name').fill('Holds');
  await addNew(page, 'Wall sit');
  await page.getByRole('button', { name: 'Move or remove Wall sit' }).click();
  await page.getByRole('button', { name: 'Time it' }).click();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await workoutRow(page, 'Holds').getByRole('link', { name: 'Start Holds' }).click();

  const left = page.getByRole('timer', { name: 'Set time left' });
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(left).toHaveText(/^0:(30|29)$/);
  await checkAll(page);
  await page.reload();
  await expect(left).toBeVisible();
  await page.clock.fastForward(31_000);
  await expect(page.getByRole('status').filter({ hasText: 'Time is up.' })).toBeVisible();
  await expect(sets(page).first()).toHaveText('Set 1');
  await done(page).click();
  await expect(sets(page).first()).toHaveText('30 s');
  await done(page).click();
  await expect(sets(page).nth(1)).toHaveText('30 s');
});

test('End can discard, and only one session is open at a time', async ({ page }) => {
  await openApp(page, '/#/body/train/upper-a');
  await done(page).click();
  const count = (await readSaved(page, 'body.sessions')).length;

  await page.goto('/#/body/train/upper-b');
  await expect(heading(page, 'Upper A is still open')).toBeVisible();
  await expect(done(page)).toHaveCount(0);
  await checkAll(page);
  await page.getByRole('link', { name: 'Continue Upper A' }).click();
  await expect(sets(page).first()).toHaveAccessibleName(/done$/);

  await page.goto('/#/body/train/upper-b');
  await page.getByRole('button', { name: 'Discard it and start Upper B' }).click();
  await expect(heading(page, 'Upper B')).toBeVisible();
  await expect(sets(page).first()).toHaveText('Set 1');

  await done(page).click();
  await page.getByRole('button', { name: 'End', exact: true }).click();
  const end = page.getByRole('dialog', { name: 'End Upper B?' });
  await page.waitForTimeout(500);
  await checkAll(page);
  await end.getByRole('button', { name: 'Discard' }).click();
  await expect(page).toHaveURL(/#\/body\/train$/);
  await expect(page.getByRole('link', { name: /^Continue/ })).toHaveCount(0);
  expect((await readSaved(page, 'body.sessions')).length).toBe(count);
});

test('a workout edited meanwhile keeps the sets already done', async ({ page }) => {
  await openApp(page, '/#/body/train/upper-a');
  await done(page).click();
  await page.goto('/#/body/workout/workout-upper-a');
  await field(page, 'Workout name').fill('Upper A2');
  await field(page, 'Bench press weight in kg').fill('65');
  await page.getByRole('button', { name: 'Save workout' }).click();
  await page.getByRole('link', { name: 'Continue Upper A', exact: true }).click();
  await expect(heading(page, 'Upper A2')).toBeVisible();
  await expect(page.getByText('The workout changed. Done sets are kept.')).toBeVisible();
  await expect(sets(page).first()).toHaveAccessibleName('Set 1, 6 reps, done');
  await expect(field(page, 'Weight in kg')).toHaveValue('65');
});

test('two tabs show one session, and neither writes over the other', async ({ page, context }) => {
  await openApp(page, '/#/body/train/upper-a');
  const other = await context.newPage();
  await openApp(other, '/#/body/train/upper-a');
  await done(page).click();
  await expect(sets(other).first()).toHaveAccessibleName(/done$/);
  await done(other).click();
  await expect(sets(page).nth(1)).toHaveAccessibleName(/done$/);
  await expect(sets(page).first()).toHaveAccessibleName(/done$/);
  await endAndFinish(other, 'Upper A');
  await other.getByRole('button', { name: 'Finish', exact: true }).click();
  // Saved in one, so the other has nothing left to save.
  await expect(page).toHaveURL(/#\/body\/train$/);
});

test('a session that cannot be saved is kept', async ({ page }) => {
  await openApp(page, '/#/body/train/upper-b');
  await done(page).click();
  await endAndFinish(page, 'Upper B');
  // An exercise that is not on the list is refused on saving.
  await page.evaluate(() => {
    const drafts = JSON.parse(localStorage.getItem('memoria:drafts')!) as Record<string, string>;
    const session = JSON.parse(drafts['body:session']!) as { items: { exerciseId: string }[] };
    session.items[0]!.exerciseId = 'gone';
    localStorage.setItem('memoria:drafts', JSON.stringify({ ...drafts, 'body:session': JSON.stringify(session) }));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'not on the list' })).toBeVisible();
  await page.reload();
  await expect(heading(page, 'Upper B is done')).toBeVisible();
  await expect(page.getByText('1 set, 1 exercise')).toBeVisible();
});

for (const refused of [false, true]) {
  test(`the screen is kept awake during a session${refused ? ', and a refusal is silent' : ''}`, async ({ page }) => {
    await page.addInitScript((no) => {
      const held = { locks: 0, asked: 0 };
      Object.assign(window, { held });
      Object.defineProperty(navigator, 'wakeLock', {
        value: {
          request: async () => {
            held.asked += 1;
            if (no) throw new DOMException('no', 'NotAllowedError');
            held.locks += 1;
            return { release: async () => { held.locks -= 1; } };
          },
        },
      });
    }, refused);
    const held = () => page.evaluate(() => (window as unknown as { held: { locks: number; asked: number } }).held);
    await openApp(page, '/#/body/train/upper-a');
    await expect.poll(async () => (await held()).asked).toBeGreaterThan(0);
    await expect.poll(async () => (await held()).locks).toBe(refused ? 0 : 1);
    await page.getByRole('button', { name: 'End', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Discard' }).click();
    await expect(page).toHaveURL(/#\/body\/train$/);
    await expect.poll(async () => (await held()).locks).toBe(0);
  });
}

test('a workout put on a day that has passed is not already open', async ({ page }) => {
  await wednesday(page);
  await openApp(page, '/#/body/workout/new');
  await field(page, 'Workout name').fill('Late');
  await addNew(page, 'Sled push');
  await page.getByRole('button', { name: 'Mon', exact: true }).click();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(workoutRow(page, 'Late')).toContainText('Mon');
  await expect(page.getByRole('button', { name: 'Let go: Late' })).toHaveCount(0);
});

for (const width of [320, 390]) {
  test(`the session, its rest and the finish screen fit and can be pressed at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openApp(page, '/#/body/train/upper-a');
    await field(page, 'Weight in kg').fill('102.5');
    await done(page).click();
    await expect(restLeft(page)).toBeVisible();
    await checkAll(page);
    await endAndFinish(page, 'Upper A');
    await page.getByRole('radio', { name: 'Too much' }).check();
    await checkAll(page);
  });
}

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
  await page.goto('/#/body/fuel/log').then(() => page.getByRole('button', { name: /^Three boiled eggs/ }).filter({ hasText: '230 kcal' }).click());
  await expect(page.getByText('Three boiled eggs logged.')).toBeVisible();
  await expect(meter(page, 'Calories')).toHaveAttribute('aria-valuenow', String(before + 230));
  await checkAll(page);
  await page.getByRole('link', { name: /Three boiled eggs/ }).click();
  await page.getByRole('dialog', { name: 'Change meal' }).getByRole('button', { name: 'Remove this meal' }).click();
  await expect(meter(page, 'Calories')).toHaveAttribute('aria-valuenow', String(before));
});

test('the 3D tab scrubs weeks and saves this month', async ({ page }) => {
  await openApp(page, '/#/body/3d');
  await expect(page.getByRole('img', { name: /3D body\./ })).toBeVisible();
  await shape3d(page);
  await expect(page.getByText(/\bXP\b|placeholder/)).toHaveCount(0);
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

test('every body on the cards of Train is drawn at one size, on one floor line, in the theme on screen', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await openApp(page, '/#/body/train');
  for (const [card, name] of [['Upper A', 'Figure pressing a bar from a flat bench. Works chest.'], ['Lower A', 'Figure at the bottom of a squat. Works quads and glutes.'], ['Easy run', 'Figure mid-stride in a run.']] as const) {
    await expect(workoutRow(page, card).getByRole('img', { name })).toHaveCount(1);
  }
  const images = page.locator('.wcard .posed img');
  await expect(images.first()).toBeAttached();
  const drawn = () => images.evaluateAll((all) => all.map((img) => {
    const posed = img.closest<HTMLElement>('.posed')!;
    const width = Number(img.getAttribute('width'));
    // CSS pixels for each metre, and where the floor is above the bottom of the card's picture, in metres.
    const p = img.getBoundingClientRect().width / (width / 600);
    const floor = posed.parentElement!.getBoundingClientRect().bottom - posed.getBoundingClientRect().bottom + Number(posed.style.getPropertyValue('--under')) * p;
    return { p, floor: floor / p, src: img.getAttribute('src')! };
  }));
  const all = await drawn();
  expect(all.length).toBeGreaterThanOrEqual(9);
  for (const one of all) {
    expect(Math.abs(one.p / all[0]!.p - 1)).toBeLessThan(0.005);
    expect(one.floor).toBeCloseTo(0.26, 1);
    expect(one.src).toContain('/assets/light-');
  }
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(async () => (await drawn()).every((one) => one.src.includes('/assets/dark-'))).toBe(true);
});

test('the set screen shows the whole pose of the exercise on screen, inside its stage', async ({ page }) => {
  await openApp(page, '/#/body/train/upper-a');
  const picture = page.locator('.body-stage img[data-pose="bench"]');
  await expect(picture).toBeAttached();
  await expect.poll(async () => {
    const [img, stage] = [(await picture.boundingBox())!, (await page.locator('.body-stage').boundingBox())!];
    // The canvas is 1200 x 1080 (2 m wide) and keeps that shape. Its scale fits the stage both ways: 2 m across, 2.46 m up.
    const p = img.width / 2;
    return Math.abs(img.width / img.height - 1200 / 1080) < 0.01 && p <= stage.width / 2 + 0.5 && p <= stage.height / 2.46 + 0.5;
  }).toBe(true);
});

test('shows still pictures without WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === 'webgl2' ? null : (original as (...args: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof original;
  });
  await openApp(page, '/#/body/3d');
  await expect(page.getByRole('img', { name: /^Front view\./ })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Still figure.' })).toBeVisible();
  await checkFigures(page, 2);
  await expect(page.locator('canvas')).toHaveCount(0);
  await checkAll(page);
});

test('asks for three and the model only when the monthly shape comes on screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const asked: string[] = [];
  page.on('request', (request) => { if (/\/assets\/(rig-[^/]*\.js|[^/]*\.glb)$/.test(request.url())) asked.push(request.url()); });
  await openApp(page, '/#/body');
  await page.waitForLoadState('networkidle');
  expect(asked).toEqual([]);
  await tab(page, 'Progress').click();
  // Today can show one figure too, so the new tab has to be there first.
  await expect(page.getByRole('region', { name: 'Muscles this week' })).toBeVisible();
  await checkFigures(page, 1);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForLoadState('networkidle');
  expect(asked).toEqual([]);
  await shape3d(page);
  expect(asked.some((url) => url.endsWith('.glb'))).toBe(true);
});

test('the week is lit on the still figure, from either side and in the theme on screen', async ({ page }) => {
  // On a Monday morning the sample week has no workout yet, and nothing is lit.
  await wednesday(page);
  await page.emulateMedia({ colorScheme: 'light' });
  // On a Monday the week has nothing in it yet.
  await wednesday(page);
  await openApp(page, '/#/body/3d');
  const week = page.getByRole('region', { name: 'Muscles this week' });
  const worked = await page.getByRole('listitem').filter({ has: page.locator('.body-swatch'), hasText: /sets?$/ }).evaluateAll((rows) =>
    rows.filter((row) => !/\D0 sets$/.test(row.textContent!)).map((row) => row.querySelector('.row-title')!.textContent!.toLowerCase()));
  expect(worked.length).toBeGreaterThan(0);
  const drawn = () => week.locator('img').evaluateAll((images) => images.map((img) => (img as HTMLElement).dataset.part!).filter((part) => part !== 'figure').sort());
  const not = { Front: ['glutes', 'hamstrings'], Back: ['biceps', 'chest'] };
  for (const side of ['Front', 'Back'] as const) {
    await week.getByRole('radio', { name: side }).click();
    await expect(week.getByRole('img', { name: new RegExp(`^${side} view\\. Week of .*: \\d+ of 11 muscles`) })).toBeVisible();
    await expect.poll(drawn).toEqual(worked.filter((m) => !not[side].includes(m)).sort());
  }
  await checkFigures(page, 1);
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await expect.poll(() => week.locator('img').evaluateAll((images) => [...new Set(images.map((img) => /\/assets\/(light|dark)-/.exec(img.getAttribute('src')!)?.[1]))])).toEqual([theme]);
  }
});

test('with nothing saved, height and weight start empty and saving asks for them', async ({ page }) => {
  await openApp(page, '/#/body/3d');
  await deleteSaved(page, ['body.monthly']);
  await page.reload();
  const [height, weight] = [page.getByLabel('Height (cm)'), page.getByLabel('Weight (kg)')];
  await expect(height).toHaveValue('');
  await expect(weight).toHaveValue('');
  await page.getByRole('button', { name: /^Save / }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Enter a height in cm and a weight in kg.' })).toBeVisible();
  expect(await readSaved(page, 'body.monthly')).toEqual([]);
  await height.fill('165');
  await weight.fill('60');
  await page.getByRole('button', { name: /^Save / }).click();
  await expect(page.getByRole('status').filter({ hasText: 'saved.' })).toBeVisible();
  await checkAll(page);
});

for (const scheme of ['dark', 'light'] as const) {
  test(`every tab fits and passes WCAG 2.2 AA (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
    await openApp(page, '/#/?core');
    await page.getByRole('dialog').getByText('System', { exact: true }).click();
    for (const [path, name] of [['/#/body', 'today'], ['/#/body/train', 'train'], ['/#/body/workout/new', 'new-workout'], ['/#/body/workout/workout-upper-a', 'builder'], ['/#/body/workout/workout-upper-a/details', 'detail'], ['/#/body/workout/workout-lower-a/details', 'detail-legs'], ['/#/body/train/upper-a', 'session'], ['/#/body/fuel', 'fuel'], ['/#/body/3d', '3d']] as const) {
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      if (name === '3d') {
        await shape3d(page);
        await checkFigures(page, 1);
      }
      await checkAll(page);
      await page.screenshot({ path: `test-results/screens/${test.info().project.name}-${scheme}-body-${name}.png`, fullPage: true });
    }
  });
}

test('the monthly shape follows the saved data after a restore', async ({ page }) => {
  await openApp(page, '/#/body/3d');
  const height = page.getByLabel('Height (cm)');
  const sample = await height.inputValue();
  await height.fill('199');
  await page.getByRole('button', { name: /^Save / }).click();
  await expect(page.getByRole('status').filter({ hasText: 'saved.' })).toBeVisible();

  // The Core sheet opens over the screen, which stays mounted.
  await page.goto('/#/body/3d?core');
  const sheet = page.getByRole('dialog', { name: 'Core' });
  const chooser = page.waitForEvent('filechooser');
  await sheet.getByRole('button', { name: 'Restore a copy' }).click();
  await (await chooser).setFiles({ name: 'copy.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: SCHEMA_VERSION, data: createSeed(new Date()) })) });
  await sheet.getByRole('button', { name: 'Restore this copy' }).click();
  await expect(sheet.getByText('Copy restored.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(height).toHaveValue(sample);
});

test('every run can be reached when runs are all there is', async ({ page }) => {
  await wednesday(page);
  await openApp(page, '/#/body/train');
  await deleteSaved(page, ['body.sessions']);
  await writeSaved(page, [1, 2, 3, 4, 5].map((n) => ({ c: 'body.sessions', p: n, v: { id: `session-${n}`, date: `2026-03-0${n}`, completedAt: `2026-03-0${n}T06:00:00.000Z`, type: 'run', title: 'Run', sets: [], run: { distanceKm: n, durationSec: 1800, heatAdjusted: false }, durationMin: 30, muscles: {}, intensity: 'moderate' } })));
  await page.reload();
  const runs = page.getByRole('link', { name: /^Run, \d km/ });
  await expect(runs).toHaveCount(3);
  await page.getByRole('button', { name: 'Show all 5 workouts' }).click();
  await expect(runs).toHaveCount(5);
});

/** The saved sessions of one title. */
const logged = async (page: Page, title: string) => (await readSaved(page, 'body.sessions')).map((r) => r.v as { title: string; date: string; durationMin: number }).filter((s) => s.title === title);

test('Finish pressed in two tabs saves the workout once', async ({ page, context }) => {
  await openApp(page, '/#/body/train/upper-a');
  await done(page).click();
  await endAndFinish(page, 'Upper A');
  const before = (await logged(page, 'Upper A')).length;
  const other = await context.newPage();
  // This tab has not heard yet that the other one finished, so its Finish is still there to press.
  await other.addInitScript(() => window.addEventListener('storage', (event) => event.stopImmediatePropagation(), true));
  await openApp(other, '/#/body/train/upper-a');
  await expect(heading(other, 'Upper A is done')).toBeVisible();
  for (const tabbed of [page, other]) {
    await tabbed.getByRole('button', { name: 'Finish', exact: true }).click();
    await expect(tabbed.getByRole('status').filter({ hasText: 'Upper A saved.' })).toBeVisible();
  }
  expect(await logged(page, 'Upper A')).toHaveLength(before + 1);
});

test('a session over midnight belongs to the day of its first set', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 2, 11, 23, 50) });
  await openApp(page, '/#/body/train/upper-b');
  await done(page).click();
  await page.clock.fastForward('30:00');
  await done(page).click();
  await endAndFinish(page, 'Upper B');
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Upper B saved.' })).toBeVisible();
  const last = (await logged(page, 'Upper B')).at(-1)!;
  expect(last).toMatchObject({ date: '2026-03-11', durationMin: 30 });
});

test('a double press on Copy makes one copy', async ({ page }) => {
  await openApp(page, '/#/body/workout/workout-upper-a');
  await page.getByRole('button', { name: 'Copy or delete' }).click();
  await page.getByRole('button', { name: 'Copy', exact: true }).dblclick();
  await expect(field(page, 'Workout name')).toHaveValue('Upper A copy');
  // A second copy would be saved just after the first.
  await page.waitForTimeout(500);
  expect((await readSaved(page, 'body.workouts')).filter((r) => (r.v as { name: string }).name === 'Upper A copy')).toHaveLength(1);
});

test('Skip rest hands the keyboard to Done, and a rest that ends by itself takes nothing', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 2, 11, 12) });
  await openApp(page, '/#/body/train/upper-a');
  await done(page).click();
  await page.getByRole('button', { name: 'Skip rest' }).press('Enter');
  await expect(restLeft(page)).toHaveCount(0);
  await expect(done(page)).toBeFocused();

  // Taking the last of the rest away does the same.
  await done(page).click();
  const less = page.getByRole('button', { name: '−15 s' });
  for (let press = 0; press < 6; press += 1) await less.press('Enter');
  await expect(restLeft(page)).toHaveCount(0);
  await expect(done(page)).toBeFocused();

  await done(page).click();
  const end = page.getByRole('button', { name: 'End', exact: true });
  await end.focus();
  await page.clock.fastForward(91_000);
  await expect(page.getByText('Rest over. Next set.')).toBeVisible();
  await expect(end).toBeFocused();
});

test('Start and Stop of a timed set hand the keyboard to each other', async ({ page }) => {
  await openApp(page, '/#/body/workout/new');
  await field(page, 'Workout name').fill('Holds');
  await addNew(page, 'Wall sit');
  await page.getByRole('button', { name: 'Move or remove Wall sit' }).click();
  await page.getByRole('button', { name: 'Time it' }).click();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await workoutRow(page, 'Holds').getByRole('link', { name: 'Start Holds' }).click();

  const [start, stop] = ['Start', 'Stop'].map((name) => page.getByRole('button', { name, exact: true }));
  await start!.press('Enter');
  await expect(stop!).toBeFocused();
  await stop!.press('Enter');
  await expect(start!).toBeFocused();
});

test('the 3D body takes the place of the pictures, and the running one can be held still', async ({ page }) => {
  // The test browser has no graphics chip, where the pictures stay; this one lets the 3D in.
  await page.addInitScript(() => {
    const ask = WebGL2RenderingContext.prototype.getParameter as (this: WebGL2RenderingContext, name: number) => unknown;
    const UNMASKED_RENDERER = 0x9246;
    WebGL2RenderingContext.prototype.getParameter = function (this: WebGL2RenderingContext, name: number) { return name === UNMASKED_RENDERER ? 'A graphics chip' : ask.call(this, name); };
  });
  await openApp(page, '/#/body/train');
  await expect(page.locator('.bodies[data-motion="pair"][data-live] canvas')).toHaveCount(1, { timeout: 15_000 });
  await page.locator('.body-filters label').filter({ hasText: 'Runs' }).click();
  await expect(page.locator('.bodies[data-motion="run"][data-live] canvas')).toHaveCount(1, { timeout: 15_000 });
  const hold = page.getByRole('button', { name: 'Hold still' });
  await hold.click();
  await expect(hold).toHaveAttribute('aria-pressed', 'true');
});

test('without a graphics chip the pictures of the body stay, and nothing offers to stop them', async ({ page }) => {
  await openApp(page, '/#/body/train');
  await page.locator('.body-filters label').filter({ hasText: 'Runs' }).click();
  await expect(page.getByRole('img', { name: 'Running figure.' })).toBeVisible();
  await expect(page.locator('.bodies canvas')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Hold still' })).toBeHidden();
});
