import { expect, heading, openApp, test } from './support';

test('#/focus/new opens the add form on its first field and closes back to Focus', async ({ page }) => {
  await openApp(page, '/#/focus/new');
  const sheet = page.getByRole('dialog', { name: 'New task' });
  await expect(sheet.getByLabel('Project')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/#\/focus$/);
  await expect(page.locator('#main')).toBeFocused();

  // With Focus already open, saving closes it too.
  await page.evaluate(() => { location.hash = '#/focus/new'; });
  await expect(sheet.getByLabel('Project')).toBeFocused();
  await sheet.getByLabel('Task', { exact: true }).fill('Seepage problem set');
  await sheet.getByRole('button', { name: 'Add task' }).click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/#\/focus$/);
});

test('#/focus/new adds a Kawing task, and refuses a fifth in the usual words', async ({ page }) => {
  await openApp(page, '/#/focus/new');
  const sheet = page.getByRole('dialog', { name: 'New task' });
  const add = async (title: string) => {
    await sheet.getByLabel('Project').selectOption('kawing');
    await sheet.getByLabel('Task', { exact: true }).fill(title);
    await sheet.getByRole('button', { name: 'Add task' }).click();
  };
  const active = page.getByRole('meter', { name: 'Active tasks' });
  await add('Call the sample supplier');
  await expect(sheet).toBeHidden();
  await expect(active).toHaveAttribute('aria-valuenow', '4');

  await page.evaluate(() => { location.hash = '#/focus/new'; });
  await add('A fifth thing');
  await expect(sheet.getByRole('alert').filter({ hasText: 'already has 4 active tasks' })).toBeVisible();
  await expect(sheet.getByLabel('Task', { exact: true })).toHaveValue('A fifth thing');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(active).toHaveAttribute('aria-valuenow', '4');
});

test('#/focus/task/<id> opens that task, and an unknown id just shows Focus', async ({ page }) => {
  await openApp(page, '/#/focus/task/task-kawing-1');
  const sheet = page.getByRole('dialog', { name: 'Send the sample quotation' });
  await expect(sheet).toBeFocused();
  // Its form, from the pencil, saves back to the sheet, and closing that goes back to Focus.
  await sheet.getByRole('button', { name: 'Edit task' }).click();
  const form = page.getByRole('dialog', { name: 'Edit task' });
  await expect(form.getByLabel('Task', { exact: true })).toHaveValue('Send the sample quotation');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/#\/focus$/);

  // Back closes it.
  await page.evaluate(() => { location.hash = '#/focus/task/task-kawing-1'; });
  await expect(sheet).toBeVisible();
  await page.goBack();
  await expect(sheet).toBeHidden();

  await page.evaluate(() => { location.hash = '#/focus/task/gone'; });
  await expect(page).toHaveURL(/#\/focus$/);
  await expect(heading(page, 'Focus')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
