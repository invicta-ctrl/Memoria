import type { Locator, Page } from '@playwright/test';
import { SCHEMA_VERSION } from '../../src/core/data-adapter';
import { createSeed } from '../fixtures/sample';
import { checkAccessibility, checkFigures, checkNoOverflow, checkTapTargets, expect, heading, openApp, readSaved, test, writeSaved, screenLink } from './support';

const tab = (page: Page, name: string) => screenLink(page, 'Body', name);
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

/** One saved workout on Train. */
const workoutRow = (page: Page, name: string) => page.getByRole('region', { name: 'My workouts' }).getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) });
/** What the week's plan still holds, on Train. */
const leftThisWeek = (page: Page) => page.getByRole('region', { name: 'Left this week' });

test('four tabs that have links, and Train starts a lift or a run, and holds the workouts and the rest of the week', async ({ page }) => {
  // A Monday noon: the two named below are still ahead.
  await page.clock.setFixedTime(new Date(2026, 2, 9, 12));
  await openApp(page, '/#/body');
  await expect(heading(page, 'Body')).toBeAttached();
  await expect(page.getByText('Good afternoon,')).toBeVisible();
  await expect(tab(page, 'Today')).toHaveAttribute('aria-current', 'page');
  await tab(page, 'Train').click();
  await expect(page).toHaveURL(/#\/body\/train$/);
  await expect(page.getByText('5 workouts', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Start a lift' })).toHaveAttribute('href', '#/body/train/free');
  await expect(page.getByRole('link', { name: 'Start a run' })).toHaveAttribute('href', '#/body/go');
  for (const name of ['Upper A', 'Upper B', 'Upper C', 'Lower A', 'Lower B']) await expect(workoutRow(page, name).getByRole('link', { name: `Start ${name}` })).toBeVisible();
  await expect(workoutRow(page, 'Upper B')).toContainText(/Wed, \d+ min/);
  await expect(leftThisWeek(page).getByRole('link', { name: 'Easy run Tue 06:00' })).toHaveAttribute('href', '#/body/train/run-easy');
  await expect(leftThisWeek(page).getByRole('link', { name: /BJJ/ })).toHaveCount(3);
  await expect(page.getByRole('link', { name: 'New workout' })).toBeVisible();
  await checkAll(page);
  await tab(page, 'Eat').click();
  await expect(page).toHaveURL(/#\/body\/fuel$/);
  await page.reload();
  await expect(tab(page, 'Eat')).toHaveAttribute('aria-current', 'page');
});

test('a workout opens with its picture, its exercises and one Start', async ({ page }) => {
  await wednesday(page);
  await openApp(page, '/#/body/train');
  await workoutRow(page, 'Upper A').getByRole('link', { name: /^Upper A/ }).click();
  await expect(page).toHaveURL(/#\/body\/workout\/workout-upper-a\/details$/);
  await expect(heading(page, 'Upper A')).toBeVisible();
  await expect(page.getByText(/^\d+ min, 5 exercises, 17 sets$/)).toBeVisible();
  const lines = page.getByRole('list', { name: 'Exercises' }).getByRole('listitem');
  await expect(lines.first()).toContainText('Bench press4 × 6, 60 kg, rest 1:30');
  // Start is on screen before anything is scrolled.
  await expect(page.getByRole('link', { name: 'Start workout Upper A' })).toBeInViewport({ ratio: 1 });
  const figure = page.getByRole('img', { name: /^Front view\. Works chest/ });
  await expect(figure).toBeVisible();
  await expect.poll(() => figure.locator('img').evaluateAll((images) => images.map((img) => (img as HTMLElement).dataset.part).filter((part) => part !== 'figure').sort())).toEqual(['back', 'biceps', 'chest', 'forearms', 'shoulders', 'triceps']);
  await page.getByRole('radio', { name: 'Back', exact: true }).click();
  await expect(page.getByRole('img', { name: /^Back view\./ })).toBeVisible();
  await checkAll(page);

  // An exercise says how it is done, and leads back here.
  await lines.first().getByRole('link').click();
  await expect(heading(page, 'Bench press')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Bench press, drawn at the start and at the end.' })).toBeVisible();
  await expect(page.getByText('Heaviest set')).toBeVisible();
  await checkAll(page);
  await page.getByRole('link', { name: 'Back to the workout' }).click();

  await page.getByRole('link', { name: 'Edit Upper A' }).click();
  await expect(heading(page, 'Edit workout')).toBeVisible();
  await page.goto('/#/body/workout/workout-gone/details');
  await expect(page.getByText('That workout is no longer here.')).toBeVisible();
  await page.getByRole('link', { name: 'Back to Train' }).click();
  await expect(page).toHaveURL(/#\/body\/train$/);
});

test('on a phone, Start, the first tick and the rest stand clear of the tab bar without scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const clear = async (control: Locator) => {
    // Once the cards have arrived.
    await expect.poll(async () => {
      const [box, bar] = [await control.boundingBox(), await page.locator('.dock').boundingBox()];
      return bar!.y - box!.y - box!.height;
    }).toBeGreaterThanOrEqual(0);
  };
  await openApp(page, '/#/body/workout/workout-upper-a/details');
  await clear(page.getByRole('link', { name: 'Start workout Upper A' }));
  await openApp(page, '/#/body/train/upper-a');
  await expect(page.getByRole('link', { name: 'Back to Train' })).toBeVisible();
  await clear(tickOf(page, 'Bench press', 4));
  await tickOf(page, 'Bench press', 1).click();
  await clear(page.getByRole('button', { name: 'Skip rest' }));
});

const todays = (page: Page) => page.getByRole('region', { name: 'Today' });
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
  await expect(todays(page)).toContainText(/Upper B.*\d+ min/);
  await expect(todays(page).getByRole('link', { name: 'Upper B', exact: true })).toHaveAttribute('href', '#/body/workout/workout-upper-b/details');
  await expect(todays(page).getByRole('link', { name: /BJJ/ })).toHaveAttribute('href', '#/body/train/bjj-wed');
  // Food stays, below the workouts, and opens Eat.
  const food = page.getByRole('link', { name: /kcal left.*\d+ g protein left/ });
  await expect(food).toHaveAttribute('href', '#/body/fuel');
  expect((await food.boundingBox())!.y).toBeGreaterThan((await todays(page).boundingBox())!.y);
  // The goal is the week's own plan.
  await expect(page.getByRole('region', { name: 'Your progress' })).toContainText(/This week\d+ \/ 12 workouts\d+%/);
  await checkAll(page);

  await page.getByRole('link', { name: 'Start Upper B' }).click();
  await expect(page).toHaveURL(/#\/body\/train\/upper-b$/);
  await tickOf(page, 'Overhead press', 1).click();
  await page.goto('/#/body');
  // While it is open, Continue is the one main action.
  await expect(page.getByRole('link', { name: 'Continue Upper B' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Start Upper B' })).toHaveAttribute('data-quiet', 'true');
  await checkAll(page);
  await page.getByRole('link', { name: 'Continue Upper B' }).click();
  await toFinish(page, 'Upper B');
  await page.getByRole('radio', { name: 'Hard', exact: true }).check();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Upper B saved.' })).toBeVisible();

  await tab(page, 'Today').click();
  await expect(todays(page)).toContainText('1 of 2 done');
  await expect(spoken(page, 2)).toHaveText('Wednesday 11, today, Upper B, done, BJJ, 6 to 8 PM, to do');
  await expect(page.getByRole('link', { name: 'Start Upper B' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Start BJJ, 6 to 8 PM' })).not.toHaveAttribute('data-quiet');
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
  await expect(page.getByRole('link', { name: 'Start a lift' })).toBeVisible();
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
  const row = leftThisWeek(page).getByRole('listitem').filter({ hasText: 'Upper B' });
  await expect(row).toContainText('Sat 07:00, moved');
  const inPlan = row.getByRole('button', { name: 'Change Upper B' });
  await inPlan.click();
  await sheet.getByRole('button', { name: 'Back to Wednesday' }).click();
  await expect(sheet).toBeHidden();
  await expect(row).toContainText('Today 07:00');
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
  const row = page.getByRole('link', { name: /^Run .*06:40, 5 km/ });
  await expect(row).toHaveCount(1);

  await page.getByRole('link', { name: 'Type in a run' }).click();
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
  await page.getByRole('link', { name: /^Run .*06:40, 6 km/ }).click();
  await sheet.getByRole('button', { name: 'Delete this workout' }).click();
  await sheet.getByRole('button', { name: 'Delete for good' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('link', { name: /^Run .*06:40, 6 km/ })).toHaveCount(0);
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

test('with nothing planned, written or done, Today is one line and the ways to begin', async ({ page }) => {
  await wednesday(page);
  await openApp(page, '/#/body');
  await deleteSaved(page, ['body.split', 'body.workouts', 'body.meals', 'body.sessions']);
  await page.reload();
  await expect(page.getByText('Your lifts and runs show here.')).toBeVisible();
  await checkAll(page);
  await page.getByRole('link', { name: 'Ready-made workouts' }).click();
  await expect(heading(page, 'Ready-made workouts')).toBeVisible();
});

const total = (page: Page) => page.getByRole('status').filter({ hasText: 'exercise' });
const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const names = (page: Page) => page.locator('.body-item h3 b').allInnerTexts();

/** The tick of one set of a session. */
const tickOf = (page: Page, exercise: string, set: number) => page.getByRole('button', { name: `${exercise}, set ${set} done`, exact: true });
const ticks = (page: Page) => page.getByRole('button', { name: /, set \d+ done$/ });
const setField = (page: Page, exercise: string, set: number, what: 'weight in kg' | 'reps' | 'seconds') => field(page, `${exercise}, set ${set}, ${what}`);
const restLeft = (page: Page) => page.getByRole('timer', { name: 'Rest left' });
const finishButton = (page: Page) => page.getByRole('button', { name: 'Finish', exact: true });
const saveWorkout = (page: Page) => page.getByRole('button', { name: 'Save workout' });

async function toFinish(page: Page, name: string) {
  await finishButton(page).click();
  await expect(heading(page, `${name} is done`)).toBeVisible();
}

/** Adds an exercise that is not on the list yet, so no earlier sets change its numbers. */
async function addNew(page: Page, name: string) {
  await page.getByRole('button', { name: 'Add exercise' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add exercise' });
  await sheet.getByLabel('Search or new name').fill(name);
  await sheet.getByRole('button', { name: `Add ${name} As one of your own` }).click();
  await sheet.getByRole('checkbox', { name: 'Core' }).check();
  await sheet.getByRole('button', { name: `Add ${name}`, exact: true }).click();
  await expect(sheet).toBeHidden();
}

test('a workout is built from nothing, keeps its draft, and is saved, changed, copied and deleted', async ({ page }) => {
  // Many steps, and the time is per test.
  test.slow();
  await wednesday(page);
  await openApp(page, '/#/body/train');
  await page.getByRole('link', { name: 'New workout' }).click();
  await expect(heading(page, 'New workout')).toBeVisible();
  await expect(total(page)).toContainText('No time yet');

  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Name the workout.' })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Add at least one exercise.' })).toBeVisible();
  await expect(field(page, 'Workout name')).toBeFocused();
  await field(page, 'Workout name').fill('Carry day');

  await addNew(page, 'Tire drag');
  // Focus goes to the new one, which is open.
  await expect(page.getByRole('button', { name: /^Tire drag/ })).toBeFocused();
  // 3 x 10 x 4 s of work and 2 x 1:30 of rest.
  await expect(total(page)).toContainText('About 5 min');
  await expect(total(page)).toContainText('1 exercise, 3 sets');
  await addNew(page, 'Log carry');
  await expect(total(page)).toContainText('About 12 min');
  await page.getByRole('button', { name: 'More, Log carry sets' }).click();
  await expect(total(page)).toContainText('About 14 min');
  await field(page, 'Log carry sets').fill('25');
  await expect(page.getByRole('alert').filter({ hasText: 'from 1 to 20' })).toBeVisible();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(field(page, 'Log carry sets')).toBeVisible();
  await field(page, 'Log carry sets').fill('2');
  // 300 s, 90 s to change over, then 2 x 40 s and 90 s of rest: 560 s.
  await expect(total(page)).toContainText('About 9 min');

  // The rest for all moves every exercise that has none of its own.
  await field(page, 'Log carry rest').fill('2:00');
  await field(page, 'Log carry rest').blur();
  await page.getByRole('button', { name: 'More, Rest between sets' }).click();
  await expect(field(page, 'Rest between sets')).toHaveValue('1:45');
  await expect(field(page, 'Log carry rest')).toHaveValue('2:00');
  await expect(page.getByRole('button', { name: /^Tire drag/ })).toContainText('rest 1:45');

  await page.getByRole('button', { name: 'Move or remove Log carry' }).click();
  await page.getByRole('button', { name: 'Move up' }).click();
  expect(await names(page)).toEqual(['Log carry', 'Tire drag']);
  await expect(page.getByRole('button', { name: 'Move up' })).toBeFocused();
  await page.getByRole('button', { name: 'Move down' }).click();
  expect(await names(page)).toEqual(['Tire drag', 'Log carry']);
  await expect(page.getByRole('button', { name: 'Move down' })).toBeFocused();
  await page.getByRole('button', { name: 'Time it' }).click();
  await field(page, 'Log carry seconds').fill('40');

  await page.getByRole('button', { name: 'Tue', exact: true }).click();
  await page.getByRole('button', { name: 'Sat', exact: true }).click();

  await page.reload();
  await expect(page.getByText('Not saved yet.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Discard', exact: true })).toBeVisible();
  await expect(field(page, 'Workout name')).toHaveValue('Carry day');
  await expect(page.getByRole('button', { name: 'Sat', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /^Log carry/ })).toContainText('2 × 40 s, rest 2:00');

  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page).toHaveURL(/#\/body\/train$/);
  await expect(page.getByRole('status').filter({ hasText: 'Carry day saved.' })).toBeAttached();
  await expect(workoutRow(page, 'Carry day')).toContainText(/Tue, Sat, \d+ min/);

  const editFromTrain = async (name: string) => {
    await workoutRow(page, name).getByRole('link', { name: new RegExp(`^${name}`) }).click();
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
  await addNew(page, 'Tire drag');
  await field(page, 'Tire drag weight in kg').fill('42.5');
  await field(page, 'Tire drag sets').fill('2');
  await page.getByRole('button', { name: 'Less, Tire drag rest' }).click();
  await addNew(page, 'Plank hold');
  await page.getByRole('button', { name: 'Move or remove Plank hold' }).click();
  await page.getByRole('button', { name: 'Time it' }).click();
  await page.getByRole('button', { name: 'Save workout' }).click();

  await workoutRow(page, 'Anytime').getByRole('link', { name: 'Start Anytime' }).click();
  await expect(page).toHaveURL(/#\/body\/train\/workout-/);
  await expect(setField(page, 'Tire drag', 1, 'reps')).toHaveValue('10');
  await expect(setField(page, 'Tire drag', 1, 'weight in kg')).toHaveValue('42.5');
  await expect(ticks(page)).toHaveCount(5);
  await tickOf(page, 'Tire drag', 1).click();
  await expect(restLeft(page)).toHaveText(/^1:(15|14)$/);
  await expect(setField(page, 'Plank hold', 1, 'seconds')).toHaveValue('30');
  await tickOf(page, 'Plank hold', 1).click();
  await toFinish(page, 'Anytime');
  await saveWorkout(page).click();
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
    await sheet.getByLabel('Search or new name').fill('Tire drag');
    await sheet.getByRole('button', { name: 'Add Tire drag' }).click();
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
  // Nothing ticked, so there is nothing to finish.
  await expect(finishButton(page)).toBeDisabled();
  await tickOf(page, 'Bench press', 1).click();
  await expect(restLeft(page)).toHaveText(/^1:(30|29)$/);
  await checkAll(page);
  await page.clock.fastForward(91_000);
  await expect(page.getByText('Rest over. Next set.')).toBeVisible();

  await toFinish(page, 'Upper A');
  await saveWorkout(page).click();
  await expect(page.getByRole('status').filter({ hasText: 'Upper A saved.' })).toBeVisible();
  await page.goto('/#/rhythm');
  await expect(page.getByRole('button', { name: 'Train', exact: true })).toHaveAccessibleDescription(/Done,/);
});

test('a whole session, set by set, to Save', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 2, 11, 12) });
  await openApp(page, '/#/body/train/upper-b');
  await expect(heading(page, 'Upper B')).toBeVisible();
  await expect(ticks(page)).toHaveCount(14);
  // Last time's numbers stand beside each set.
  await expect(page.getByRole('button', { name: /^Overhead press, set 1, use last time’s/ })).toBeVisible();
  await expect(setField(page, 'Overhead press', 1, 'weight in kg')).toHaveValue('40');
  await expect(setField(page, 'Overhead press', 1, 'reps')).toHaveValue('6');
  await tickOf(page, 'Overhead press', 1).click();
  await expect(restLeft(page)).toHaveText(/^1:(30|29)$/);
  await page.getByRole('button', { name: '+15 s' }).click();
  await expect(restLeft(page)).toHaveText(/^1:4[45]$/);
  await page.getByRole('button', { name: '−15 s' }).click();
  await expect(restLeft(page)).toHaveText(/^1:(30|29|28)$/);
  await page.clock.fastForward(91_000);
  await expect(page.getByRole('status').filter({ hasText: 'Rest over. Next set.' })).toBeVisible();
  await expect(restLeft(page)).toHaveCount(0);
  // It waits for the person.
  await expect(page.locator('.lift-sets [aria-current="step"]')).toHaveText(/^2/);

  for (const tick of (await ticks(page).all()).slice(1)) await tick.click();
  // Nothing rests after the last set of all.
  await expect(restLeft(page)).toHaveCount(0);
  await finishButton(page).click();
  await expect(heading(page, 'Upper B is done')).toBeFocused();
  await expect(page.getByRole('region', { name: 'What you did' })).toContainText(/Time2min.*Sets14Exercises4/);
  await expect(page.getByRole('meter', { name: 'This week' })).toHaveAttribute('aria-valuetext', /^[1-9]\d* of [1-9]\d*$/);
  expect((await readSaved(page, 'body.sessions')).filter((r) => (r.v as { date: string }).date === '2026-03-11')).toEqual([]);

  await page.getByRole('radio', { name: 'Good', exact: true }).check();
  await field(page, 'Note').fill('Felt strong');
  await saveWorkout(page).click();
  await expect(page).toHaveURL(/#\/body\/train$/);
  await expect(page.getByRole('status').filter({ hasText: 'Upper B saved.' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Continue/ })).toHaveCount(0);
  const today = (await readSaved(page, 'body.sessions')).map((r) => r.v as { date: string; sets: object[] }).filter((v) => v.date === '2026-03-11');
  expect(today).toHaveLength(1);
  expect(today[0]).toMatchObject({ splitId: 'upper-b', workoutId: expect.any(String), title: 'Upper B', durationMin: 2, effort: 5, note: 'Felt strong' });
  expect(today[0]!.sets).toHaveLength(14);
});

test('the session and its running rest come back after a reload, and from Train and Today', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 2, 11, 12) });
  await openApp(page, '/#/body/train/upper-b');
  await setField(page, 'Overhead press', 1, 'weight in kg').fill('42.5');
  await tickOf(page, 'Overhead press', 1).click();
  await page.clock.fastForward(20_000);
  await page.reload();
  await expect(restLeft(page)).toHaveText(/^1:(10|09|08|07)$/);
  await expect(page.locator('.lift-sum')).toContainText(/Time0:2\d.*Sets1of 14/);
  await expect(tickOf(page, 'Overhead press', 1)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('The workout changed. Done sets are kept.')).toHaveCount(0);
  // What was typed for one set carries to the next.
  await expect(setField(page, 'Overhead press', 2, 'weight in kg')).toHaveValue('42.5');

  await page.goto('/#/body/train');
  await expect(page.getByRole('link', { name: 'Continue Upper B' })).toBeVisible();
  await checkAll(page);
  await page.goto('/#/body');
  await page.getByRole('link', { name: 'Continue Upper B' }).click();
  await expect(tickOf(page, 'Overhead press', 1)).toHaveAttribute('aria-pressed', 'true');
});

test('sets are corrected, unticked, added, removed and done in another order', async ({ page }) => {
  await openApp(page, '/#/body/train/upper-a');
  await tickOf(page, 'Bench press', 2).click();
  await setField(page, 'Bench press', 2, 'reps').fill('5');
  await expect(setField(page, 'Bench press', 3, 'reps')).toHaveValue('5');
  await expect(setField(page, 'Bench press', 1, 'reps')).toHaveValue('6');
  // A number that cannot be saved is said at its exercise.
  await setField(page, 'Bench press', 2, 'reps').fill('');
  await expect(page.getByRole('alert').filter({ hasText: 'Check the numbers' })).toBeVisible();
  await setField(page, 'Bench press', 2, 'reps').fill('5');

  await tickOf(page, 'Dumbbell curl', 1).click();
  await tickOf(page, 'Bench press', 2).click();
  await expect(tickOf(page, 'Bench press', 2)).toHaveAttribute('aria-pressed', 'false');
  await expect(restLeft(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'Add set of Bench press' }).click();
  await expect(tickOf(page, 'Bench press', 5)).toBeVisible();
  await page.getByRole('button', { name: 'Change Bench press' }).click();
  await page.getByRole('button', { name: 'Remove Bench press, set 5' }).click();
  await expect(tickOf(page, 'Bench press', 5)).toHaveCount(0);
  await checkAll(page);
  await page.getByRole('button', { name: 'Remove Bench press', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Bench press' })).toHaveCount(0);

  await toFinish(page, 'Upper A');
  await expect(page.getByRole('region', { name: 'What you did' })).toContainText('Sets1Exercises1');
  await page.getByRole('button', { name: 'Back to the sets' }).click();
  await expect(heading(page, 'Upper A')).toBeFocused();
  await toFinish(page, 'Upper A');
  await saveWorkout(page).click();
  await expect(page.getByRole('status').filter({ hasText: 'Upper A saved.' })).toBeVisible();
  const last = (await readSaved(page, 'body.sessions')).map((r) => r.v as { title: string; completedAt: string; sets: { exerciseId: string }[] }).sort((a, b) => b.completedAt.localeCompare(a.completedAt))[0]!;
  expect(last.sets.map((set) => set.exerciseId)).toEqual(['curl']);
  // The saved workout keeps its bench press.
  expect((await readSaved(page, 'body.workouts')).map((r) => r.v as { id: string; items: { exerciseId: string }[] }).find((w) => w.id === 'workout-upper-a')!.items[0]!.exerciseId).toBe('bench');
});

test('a set by time counts down, or is just marked done', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 2, 11, 12) });
  await openApp(page, '/#/body/workout/new');
  await field(page, 'Workout name').fill('Holds');
  await addNew(page, 'Plank hold');
  await page.getByRole('button', { name: 'Move or remove Plank hold' }).click();
  await page.getByRole('button', { name: 'Time it' }).click();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await workoutRow(page, 'Holds').getByRole('link', { name: 'Start Holds' }).click();

  const left = page.getByRole('timer', { name: 'Set time left' });
  await page.getByRole('button', { name: 'Time set 1' }).click();
  await expect(left).toHaveText(/^0:(30|29)$/);
  await checkAll(page);
  await page.reload();
  await expect(left).toBeVisible();
  await page.clock.fastForward(31_000);
  await expect(page.getByRole('status').filter({ hasText: 'Time is up.' })).toBeVisible();
  await expect(tickOf(page, 'Plank hold', 1)).toHaveAttribute('aria-pressed', 'false');
  await tickOf(page, 'Plank hold', 1).click();
  // Not every hold is timed here.
  await tickOf(page, 'Plank hold', 2).click();
  await expect(page.getByRole('button', { name: 'Time set 3' })).toBeVisible();
});

test('a session can be discarded, and only one is open at a time', async ({ page }) => {
  await openApp(page, '/#/body/train/upper-a');
  await tickOf(page, 'Bench press', 1).click();
  const count = (await readSaved(page, 'body.sessions')).length;

  await page.goto('/#/body/train/upper-b');
  await expect(heading(page, 'Upper A is still open')).toBeVisible();
  await expect(ticks(page)).toHaveCount(0);
  await checkAll(page);
  await page.getByRole('link', { name: 'Continue Upper A' }).click();
  await expect(tickOf(page, 'Bench press', 1)).toHaveAttribute('aria-pressed', 'true');

  await page.goto('/#/body/train/upper-b');
  await page.getByRole('button', { name: 'Discard it and start Upper B' }).click();
  await expect(heading(page, 'Upper B')).toBeVisible();
  await tickOf(page, 'Overhead press', 1).click();
  await page.getByRole('button', { name: 'Discard this workout' }).click();
  const sure = page.getByRole('dialog', { name: 'Discard Upper B?' });
  await page.waitForTimeout(500);
  await checkAll(page);
  await sure.getByRole('button', { name: 'Keep going' }).click();
  await expect(sure).toBeHidden();
  await page.getByRole('button', { name: 'Discard this workout' }).click();
  await sure.getByRole('button', { name: 'Discard' }).click();
  await expect(page).toHaveURL(/#\/body\/train$/);
  await expect(page.getByRole('link', { name: /^Continue/ })).toHaveCount(0);
  expect((await readSaved(page, 'body.sessions')).length).toBe(count);
});

test('a workout edited meanwhile keeps the sets already done', async ({ page }) => {
  await openApp(page, '/#/body/train/upper-a');
  await tickOf(page, 'Bench press', 1).click();
  await page.goto('/#/body/workout/workout-upper-a');
  await field(page, 'Workout name').fill('Upper A2');
  await field(page, 'Bench press weight in kg').fill('65');
  await page.getByRole('button', { name: 'Save workout' }).click();
  await page.getByRole('link', { name: 'Continue Upper A', exact: true }).click();
  await expect(heading(page, 'Upper A2')).toBeVisible();
  await expect(page.getByText('The workout changed. Done sets are kept.')).toBeVisible();
  await expect(tickOf(page, 'Bench press', 1)).toHaveAttribute('aria-pressed', 'true');
  await expect(setField(page, 'Bench press', 1, 'weight in kg')).toHaveValue('60');
  await expect(setField(page, 'Bench press', 2, 'weight in kg')).toHaveValue('65');
});

test('two tabs show one session, and neither writes over the other', async ({ page, context }) => {
  await openApp(page, '/#/body/train/upper-a');
  const other = await context.newPage();
  await openApp(other, '/#/body/train/upper-a');
  await tickOf(page, 'Bench press', 1).click();
  await expect(tickOf(other, 'Bench press', 1)).toHaveAttribute('aria-pressed', 'true');
  await tickOf(other, 'Bench press', 2).click();
  await expect(tickOf(page, 'Bench press', 2)).toHaveAttribute('aria-pressed', 'true');
  await expect(tickOf(page, 'Bench press', 1)).toHaveAttribute('aria-pressed', 'true');
  await toFinish(other, 'Upper A');
  await saveWorkout(other).click();
  // Saved in one, so the other has nothing left to save.
  await expect(page).toHaveURL(/#\/body\/train$/);
});

test('a session that cannot be saved is kept', async ({ page }) => {
  await openApp(page, '/#/body/train/upper-b');
  await tickOf(page, 'Overhead press', 1).click();
  await toFinish(page, 'Upper B');
  // An exercise that is not on the list is refused on saving.
  await page.evaluate(() => {
    const drafts = JSON.parse(localStorage.getItem('memoria:drafts')!) as Record<string, string>;
    const session = JSON.parse(drafts['body:session']!) as { items: { exerciseId: string }[] };
    session.items[0]!.exerciseId = 'gone';
    localStorage.setItem('memoria:drafts', JSON.stringify({ ...drafts, 'body:session': JSON.stringify(session) }));
  });
  await page.reload();
  await saveWorkout(page).click();
  await expect(page.getByRole('alert').filter({ hasText: 'not on the list' })).toBeVisible();
  await page.reload();
  await expect(heading(page, 'Upper B is done')).toBeVisible();
  await expect(page.getByRole('region', { name: 'What you did' })).toContainText('Sets1Exercises1');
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
    await page.getByRole('button', { name: 'Discard this workout' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Discard' }).click();
    await expect(page).toHaveURL(/#\/body\/train$/);
    await expect.poll(async () => (await held()).locks).toBe(0);
  });
}

test('a workout put on a day that has passed is not already open', async ({ page }) => {
  await wednesday(page);
  await openApp(page, '/#/body/workout/new');
  await field(page, 'Workout name').fill('Late');
  await addNew(page, 'Tire drag');
  await page.getByRole('button', { name: 'Mon', exact: true }).click();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(workoutRow(page, 'Late')).toContainText('Mon');
  await expect(leftThisWeek(page)).not.toContainText('Late');
});

for (const width of [320, 390]) {
  test(`the session, its rest and the finish screen fit and can be pressed at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openApp(page, '/#/body/train/upper-a');
    await setField(page, 'Bench press', 1, 'weight in kg').fill('102.5');
    await tickOf(page, 'Bench press', 1).click();
    await expect(restLeft(page)).toBeVisible();
    await checkAll(page);
    await toFinish(page, 'Upper A');
    await expect(page.getByText('102.5 kg, your heaviest yet')).toBeVisible();
    await page.getByRole('radio', { name: 'Too much' }).check();
    await checkAll(page);
  });
}

test('a BJJ class raises the current week on the body', async ({ page }) => {
  const back = () => page.getByRole('listitem').filter({ has: page.locator('.body-swatch'), hasText: /^Back/ });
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
  await checkFigures(page, 4);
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
  await checkFigures(page, 3);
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
  await checkFigures(page, 3);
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
        await checkFigures(page, 3);
      }
      await checkAll(page);
      await page.screenshot({ path: `test-results/screens/${test.info().project.name}-${scheme}-body-${name}.png`, fullPage: true });
    }
  });
}

for (const scheme of ['dark', 'light'] as const) {
  test(`the exercises, the ready-made workouts and a run fit and pass WCAG 2.2 AA (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
    await openApp(page, '/#/?core');
    await page.getByRole('dialog').getByText('System', { exact: true }).click();
    for (const [path, name] of [['/#/body/exercises', 'exercises'], ['/#/body/exercise/bench', 'exercise'], ['/#/body/plans', 'plans'], ['/#/body/plans/runs', 'plans-runs'], ['/#/body/go', 'go']] as const) {
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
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
  await writeSaved(page, [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ c: 'body.sessions', p: n, v: { id: `session-${n}`, date: `2026-03-0${n}`, completedAt: `2026-03-0${n}T06:00:00.000Z`, type: 'run', title: 'Run', sets: [], run: { distanceKm: n, durationSec: 1800, heatAdjusted: false }, durationMin: 30, muscles: {}, intensity: 'moderate' } })));
  await page.reload();
  const runs = page.getByRole('link', { name: /^Run .*\d km/ });
  await expect(runs).toHaveCount(6);
  await page.getByRole('button', { name: 'Show all 8' }).click();
  await expect(runs).toHaveCount(8);
});

/** The saved sessions of one title. */
const logged = async (page: Page, title: string) => (await readSaved(page, 'body.sessions')).map((r) => r.v as { title: string; date: string; durationMin: number }).filter((s) => s.title === title);

test('Save pressed in two tabs saves the workout once', async ({ page, context }) => {
  await openApp(page, '/#/body/train/upper-a');
  await tickOf(page, 'Bench press', 1).click();
  await toFinish(page, 'Upper A');
  const before = (await logged(page, 'Upper A')).length;
  const other = await context.newPage();
  // This tab has not heard yet that the other one finished, so its Save is still there to press.
  await other.addInitScript(() => window.addEventListener('storage', (event) => event.stopImmediatePropagation(), true));
  await openApp(other, '/#/body/train/upper-a');
  await expect(heading(other, 'Upper A is done')).toBeVisible();
  for (const tabbed of [page, other]) {
    await tabbed.getByRole('button', { name: 'Save workout' }).click();
    await expect(tabbed.getByRole('status').filter({ hasText: 'Upper A saved.' })).toBeVisible();
  }
  expect(await logged(page, 'Upper A')).toHaveLength(before + 1);
});

test('a session over midnight belongs to the day of its first set', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 2, 11, 23, 50) });
  await openApp(page, '/#/body/train/upper-b');
  await tickOf(page, 'Overhead press', 1).click();
  await page.clock.fastForward('30:00');
  await tickOf(page, 'Overhead press', 2).click();
  await toFinish(page, 'Upper B');
  await saveWorkout(page).click();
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

test('Skip rest hands the keyboard to the next tick, and a rest that ends by itself takes nothing', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 2, 11, 12) });
  await openApp(page, '/#/body/train/upper-a');
  await tickOf(page, 'Bench press', 1).click();
  await page.getByRole('button', { name: 'Skip rest' }).press('Enter');
  await expect(restLeft(page)).toHaveCount(0);
  await expect(tickOf(page, 'Bench press', 2)).toBeFocused();

  // Taking the last of the rest away does the same.
  await tickOf(page, 'Bench press', 2).click();
  const less = page.getByRole('button', { name: '−15 s' });
  for (let press = 0; press < 6; press += 1) await less.press('Enter');
  await expect(restLeft(page)).toHaveCount(0);
  await expect(tickOf(page, 'Bench press', 3)).toBeFocused();

  await tickOf(page, 'Bench press', 3).click();
  await finishButton(page).focus();
  await page.clock.fastForward(91_000);
  await expect(page.getByText('Rest over. Next set.')).toBeVisible();
  await expect(finishButton(page)).toBeFocused();
});

test('Start and Stop of a timed set hand the keyboard to each other', async ({ page }) => {
  await openApp(page, '/#/body/workout/new');
  await field(page, 'Workout name').fill('Holds');
  await addNew(page, 'Plank hold');
  await page.getByRole('button', { name: 'Move or remove Plank hold' }).click();
  await page.getByRole('button', { name: 'Time it' }).click();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await workoutRow(page, 'Holds').getByRole('link', { name: 'Start Holds' }).click();

  const [start, stop] = ['Time set 1', 'Stop'].map((name) => page.getByRole('button', { name, exact: true }));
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
  await openApp(page, '/#/body/3d');
  await page.locator('.bodies').scrollIntoViewIfNeeded();
  await expect(page.locator('.bodies[data-motion="pair"][data-live] canvas')).toHaveCount(1, { timeout: 15_000 });
  await page.getByRole('radio', { name: 'Running' }).click();
  await expect(page.locator('.bodies[data-motion="run"][data-live] canvas')).toHaveCount(1, { timeout: 15_000 });
  const hold = page.getByRole('button', { name: 'Hold still' });
  await hold.click();
  await expect(hold).toHaveAttribute('aria-pressed', 'true');
});

test('without a graphics chip the pictures of the body stay, and nothing offers to stop them', async ({ page }) => {
  await openApp(page, '/#/body/3d');
  await page.getByRole('radio', { name: 'Running' }).click();
  await expect(page.getByRole('img', { name: 'Running figure.' })).toBeVisible();
  await expect(page.locator('.bodies canvas')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Hold still' })).toBeHidden();
});

test('any exercise can be found and logged from nothing, a library one under its own name, and kept as a workout', async ({ page }) => {
  // Many steps, and the time is per test.
  test.slow();
  await openApp(page, '/#/body/train');
  await page.getByRole('link', { name: 'Start a lift' }).click();
  await expect(heading(page, 'Lift')).toBeVisible();
  await expect(finishButton(page)).toBeDisabled();
  const sheet = page.getByRole('dialog', { name: 'Add exercise' });
  const add = async (typed: string, name: string) => {
    await page.getByRole('button', { name: 'Add exercise' }).click();
    await sheet.getByLabel('Search or new name').fill(typed);
    await sheet.getByRole('button', { name: new RegExp(`^${name}`) }).first().click();
    await expect(sheet).toBeHidden();
  };
  // Slips and short names find it too.
  await add('hamer curl', 'Hammer curl');
  await expect(page.getByRole('heading', { name: 'Hammer curl' })).toBeFocused();
  await add('rdl', 'Romanian deadlift');
  await setField(page, 'Hammer curl', 1, 'weight in kg').fill('12,5');
  await setField(page, 'Hammer curl', 1, 'reps').fill('11');
  await tickOf(page, 'Hammer curl', 1).click();
  await page.getByRole('button', { name: 'How to do Hammer curl' }).click();
  await expect(page.getByRole('dialog', { name: 'Hammer curl' }).getByRole('img', { name: /drawn at the start/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await checkAll(page);

  await finishButton(page).click();
  await field(page, 'Name').fill('Arms at the gym');
  await page.getByRole('checkbox', { name: 'Keep it in my workouts' }).check();
  await checkAll(page);
  await saveWorkout(page).click();
  await expect(page.getByRole('status').filter({ hasText: 'Arms at the gym saved.' })).toBeVisible();
  await expect(workoutRow(page, 'Arms at the gym')).toBeVisible();
  const own = (await readSaved(page, 'body.exercises')).map((r) => r.v as { id: string; name: string }).filter((e) => e.name === 'Hammer curl');
  expect(own).toEqual([{ id: 'lib-hammer-curls', name: 'Hammer curl', primary: expect.any(Array), secondary: expect.any(Array) }]);
  const [last] = await logged(page, 'Arms at the gym') as unknown as { sets: object[] }[];
  expect(last!.sets).toEqual([{ exerciseId: 'lib-hammer-curls', reps: 11, loadKg: 12.5 }]);

  // Chosen again, it is the same one, with last time's numbers.
  await page.getByRole('link', { name: 'Start a lift' }).click();
  await add('hammer curl', 'Hammer curl');
  await expect(page.getByRole('button', { name: 'Hammer curl, set 1, use last time’s 12.5 × 11' })).toBeVisible();
  expect((await readSaved(page, 'body.exercises')).filter((r) => (r.v as { name: string }).name === 'Hammer curl')).toHaveLength(1);
});

test('the exercises can be searched and filtered, and a ready-made routine becomes workouts once', async ({ page }) => {
  await openApp(page, '/#/body/exercises');
  await expect(page.getByRole('heading', { name: /^All 7\d\d exercises$/ })).toBeVisible();
  await page.getByLabel('Muscle').selectOption('calves');
  await page.getByLabel('Equipment').selectOption('barbell');
  const found = page.getByRole('region', { name: /^\d+ found$/ }).getByRole('link');
  for (const row of await found.all()) await expect(row).toContainText('Calves, barbell');
  await page.goto('/#/body/plans');
  const five = page.getByRole('region', { name: 'StrongLifts 5×5' });
  await five.getByRole('button', { name: 'Add to my workouts' }).click();
  await expect(five.getByRole('button', { name: 'In your workouts' })).toBeDisabled();
  await page.getByRole('link', { name: 'Back to Train' }).click();
  await expect(workoutRow(page, '5×5 A')).toHaveCount(1);
  await expect(workoutRow(page, '5×5 B')).toHaveCount(1);
});

test('a run is timed, measured, kept over a reload, and saved without a single place', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  const at = (metres: number) => context.setGeolocation({ latitude: 10 + metres / 111_195, longitude: 120, accuracy: 5 });
  await at(0);
  await openApp(page, '/#/body/train');
  await page.getByRole('link', { name: 'Start a run' }).click();
  await checkAll(page);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  const km = page.locator('.run-big dd').first();
  for (let i = 1; i <= 4; i += 1) {
    await page.waitForTimeout(1200);
    await at(i * 12);
  }
  await expect(km).toHaveText('0.05');
  await checkAll(page);
  await page.getByRole('button', { name: 'Pause' }).click();
  const clock = page.getByRole('timer', { name: 'Time' });
  const stopped = await clock.innerText();
  await page.reload();
  await expect(clock).toHaveText(stopped);
  await expect(km).toHaveText('0.05');
  await page.goto('/#/body');
  await page.getByRole('link', { name: 'Back to your run' }).click();
  await page.getByRole('button', { name: 'Finish' }).click();

  const sheet = page.getByRole('dialog', { name: 'Save your run' });
  await expect(sheet.getByLabel('Distance (km)')).toHaveValue('0.05');
  await expect(sheet.getByLabel('Time (min:sec)')).toHaveValue(stopped);
  await sheet.getByRole('radio', { name: 'Easy run' }).check();
  await sheet.getByLabel('Distance (km)').fill('5.2');
  await sheet.getByLabel('Time (min:sec)').fill('31:12');
  // Closed by mistake, it is still there to save.
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await page.getByRole('link', { name: 'Save your run' }).click();
  await sheet.getByLabel('Distance (km)').fill('5.2');
  await sheet.getByLabel('Time (min:sec)').fill('31:12');
  await sheet.getByRole('button', { name: 'Save run' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('link', { name: 'Save your run' })).toHaveCount(0);
  const all = JSON.stringify(await readSaved(page, 'body.sessions')) + await page.evaluate(() => localStorage.getItem('memoria:drafts'));
  expect(all).toContain('"distanceKm":5.2');
  expect(all).not.toMatch(/latitude|longitude|"lat"|"lon"/);
});

test('a run works without a place, and a plan says each step', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 2, 11, 12) });
  await openApp(page, '/#/body/plans/runs');
  await page.getByRole('link', { name: /^Week 1/ }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  const now = page.getByRole('region', { name: 'Now' });
  await expect(now.getByRole('status')).toHaveText('Walk');
  await expect(page.getByText(/Location is off for Memoria|No place found yet/)).toBeVisible();
  await page.clock.fastForward('05:01');
  await expect(now.getByRole('status')).toHaveText('Run');
  await expect(now.getByRole('timer')).toHaveText(/^0:5\d$/);
  await checkAll(page);
  await page.getByRole('button', { name: 'Discard this run' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Discard' }).click();
  await expect(page).toHaveURL(/#\/body\/train$/);
  await expect(page.getByRole('link', { name: /your run$/ })).toHaveCount(0);
});

test('the exercises, their drawings and a whole lift work with no connection', async ({ page, context }) => {
  await openApp(page, '/#/body/exercise/bench');
  await expect(page.getByRole('img', { name: /drawn at the start/ })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.goto('/#/body/exercises');
  await page.reload();
  await expect(page.getByRole('heading', { name: /^All 7\d\d exercises$/ })).toBeVisible();
  await page.goto('/#/body/train/upper-a');
  await tickOf(page, 'Bench press', 1).click();
  await toFinish(page, 'Upper A');
  await saveWorkout(page).click();
  await expect(page.getByRole('status').filter({ hasText: 'Upper A saved.' })).toBeVisible();
  await context.setOffline(false);
});
