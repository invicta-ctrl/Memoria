import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, heading, openApp, test } from './support';

test('search finds a note from any screen, shows the line and goes to it', async ({ page }) => {
  await openApp(page, '/#/body');
  const button = page.getByRole('button', { name: 'Search', exact: true });
  const sheet = page.getByRole('dialog', { name: 'Search' });
  await button.click();
  const box = sheet.getByRole('searchbox', { name: 'Search everything' });
  await expect(box).toBeFocused();
  await expect(sheet.getByRole('heading', { name: 'Recent' })).toBeVisible();
  await page.waitForTimeout(500);
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);

  // Words in another order, one of them misspelled.
  await box.fill('diagram colunm');
  const first = sheet.getByRole('listitem').first();
  await expect(first).toContainText('column interaction diagram');
  await expect(first.locator('mark').first()).toBeVisible();
  await checkNoOverflow(page);
  await checkAccessibility(page);
  await first.getByRole('link').click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/#\/notes\/note-2$/);
  await expect(heading(page, 'Notes')).toBeVisible();
});

test('search browses by time and says when there is nothing', async ({ page }) => {
  await openApp(page);
  await page.keyboard.press('Control+k');
  const sheet = page.getByRole('dialog', { name: 'Search' });
  const box = sheet.getByRole('searchbox');
  await expect(box).toBeFocused();
  await sheet.getByRole('button', { name: 'Yesterday' }).click();
  await expect(box).toHaveValue('Yesterday');
  await expect(sheet.getByRole('link', { name: /Kawing quotation/ })).toBeVisible();
  await box.fill('zzzzzz');
  await expect(sheet.getByText('Nothing found. Try fewer words.')).toBeVisible();
  await box.fill('surveying mock');
  await sheet.getByRole('link', { name: /Surveying mock exam/ }).click();
  await expect(page.getByRole('dialog', { name: 'Surveying mock exam' })).toBeVisible();
});
