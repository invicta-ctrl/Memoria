import type { Page } from '@playwright/test';
import { checkAccessibility, checkFigures, checkNoOverflow, checkTapTargets, expect, heading, openApp, readSaved, test } from './support';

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

/** One saved workout in Train's list. */
const workoutRow = (page: Page, name: string) => page.getByRole('region', { name: 'Workouts' }).getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) });

test('four tabs that have links, and Train holds the workouts and the rest of the week', async ({ page }) => {
  await openApp(page, '/#/body');
  await expect(heading(page, 'Body')).toBeVisible();
  await expect(tab(page, 'Today')).toHaveAttribute('aria-selected', 'true');
  await tab(page, 'Train').click();
  await expect(page).toHaveURL(/#\/body\/train$/);
  for (const name of ['Upper A', 'Upper B', 'Upper C', 'Lower A', 'Lower B']) await expect(workoutRow(page, name).getByRole('link', { name: `Start ${name}` })).toBeVisible();
  await expect(workoutRow(page, 'Upper B')).toContainText(/About \d+ min · 4 exercises · Wed/);
  const also = page.getByRole('region', { name: 'Also every week' });
  for (const name of ['Easy run', 'Tempo run', 'Interval run', 'Long run']) await expect(also.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  await expect(also.getByRole('link', { name: /BJJ/ })).toHaveCount(3);
  await expect(also.getByRole('link', { name: /Upper|Lower/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'New workout' })).toBeVisible();
  await checkAll(page);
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

test('nothing is changed for the person, and nothing waits for an answer', async ({ page }) => {
  await wednesday(page);
  await openApp(page, '/#/body');
  await expect(page.getByRole('link', { name: 'Start Upper B' })).toBeVisible();
  for (const name of ['Changed for you', 'Waiting for your tap', 'Recovery', 'How do you want to pick this up?']) await expect(page.getByRole('heading', { name })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /What I’ve learned/ })).toHaveCount(0);
  // Its old address is Today.
  await page.goto('/#/body/learned');
  await expect(tab(page, 'Today')).toHaveAttribute('aria-selected', 'true');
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
  await expect(total(page)).toContainText('1 exercise · 3 sets');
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
  await expect(page.getByRole('button', { name: /^Yoke walk/ })).toContainText('2 × 40 s · rest 2:00');

  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page).toHaveURL(/#\/body\/train$/);
  await expect(page.getByRole('status').filter({ hasText: 'Carry day saved.' })).toBeAttached();
  await expect(workoutRow(page, 'Carry day')).toContainText(/About \d+ min · 2 exercises · Tue, Sat/);

  await workoutRow(page, 'Carry day').getByRole('link', { name: 'Edit Carry day' }).click();
  await expect(heading(page, 'Edit workout')).toBeVisible();
  await expect(page.getByText('Not saved yet.')).toHaveCount(0);
  await field(page, 'Workout name').fill('Carry night');
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(workoutRow(page, 'Carry night')).toContainText('Tue, Sat');

  await workoutRow(page, 'Carry night').getByRole('link', { name: 'Edit Carry night' }).click();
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
  await expect(field(page, 'Sled push set 1 reps')).toHaveValue('10');
  await expect(field(page, 'Sled push set 2 load in kg')).toHaveValue('42.5');
  await expect(field(page, 'Sled push set 3 reps')).toHaveCount(0);
  await expect(field(page, 'Wall sit set 3 seconds')).toHaveValue('30');
  await page.getByRole('button', { name: 'Sled push set 1 done' }).click();
  await expect(page.getByRole('timer', { name: 'Rest left' })).toHaveText(/^1:(15|14)$/);
  await expect(page.getByRole('radiogroup', { name: 'Rest length' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Wall sit set 1 done' }).click();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByText('Anytime saved with 2 sets.')).toBeVisible();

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
  await checkFigures(page, 1);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForLoadState('networkidle');
  expect(asked).toEqual([]);
  await shape3d(page);
  expect(asked.some((url) => url.endsWith('.glb'))).toBe(true);
});

test('the week is lit on the still figure, from either side and in the theme on screen', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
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
    for (const [path, name] of [['/#/body', 'today'], ['/#/body/train', 'train'], ['/#/body/workout/new', 'new-workout'], ['/#/body/workout/workout-upper-a', 'builder'], ['/#/body/train/upper-a', 'logger'], ['/#/body/fuel', 'fuel'], ['/#/body/3d', '3d']] as const) {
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
