import type { Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, heading, openApp, test } from './support';

const checkAll = async (page: Page) => {
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
};
const meter = (page: Page, name: string) => page.getByRole('meter', { name });
const now = async (page: Page, name: string) => Number(await meter(page, name).getAttribute('aria-valuenow'));
const sheet = (page: Page, name: string) => page.getByRole('dialog', { name });
/** Ticks what is at home. A tick shows once it is saved. */
async function have(page: Page, names: string[]) {
  for (const name of names) {
    const box = page.getByRole('checkbox', { name, exact: true });
    await box.click();
    await expect(box).toBeChecked();
  }
}
/** A Wednesday, late in the afternoon, so that dinner is next. */
const evening = (page: Page) => page.clock.setFixedTime(new Date(2026, 2, 11, 18));

test('food is logged from the list, several at once, and by its numbers, and a meal can be changed and removed', async ({ page }) => {
  await evening(page);
  await openApp(page, '/#/body/fuel');
  const before = await now(page, 'Calories');
  await page.getByRole('link', { name: 'Log dinner' }).click();
  const log = sheet(page, 'Log food');
  await expect(log.getByRole('radio', { name: 'Dinner' })).toBeChecked();
  const what = log.getByLabel('What did you eat?');

  // One food with an amount: 150 g of roasted chicken breast.
  await what.fill('150 g chicken');
  await log.getByRole('button', { name: /Chicken breast, roasted.*150 g, 248 kcal/ }).click();
  await expect(log.getByLabel('Grams')).toHaveValue('150');
  await log.getByRole('button', { name: 'Log it' }).click();
  await expect(page.getByText('Chicken breast, roasted logged.')).toBeVisible();
  await expect(meter(page, 'Calories')).toHaveAttribute('aria-valuenow', String(before + 248));
  await expect(page).toHaveURL(/#\/body\/fuel$/);

  // Several at once, as said into the keyboard's microphone.
  await page.goto('/#/body/fuel/log/dinner');
  await sheet(page, 'Log food').getByLabel('What did you eat?').fill('2 eggs and 1 cup rice');
  await sheet(page, 'Log food').getByRole('button', { name: 'Log all 2' }).click();
  await expect(page.getByText('2 foods logged.')).toBeVisible();
  await expect(meter(page, 'Calories')).toHaveAttribute('aria-valuenow', String(before + 248 + 155 + 205));

  // A food that is not on the list, kept for next time.
  await page.goto('/#/body/fuel/log/dinner');
  await sheet(page, 'Log food').getByLabel('What did you eat?').fill('Sample halo-halo');
  await sheet(page, 'Log food').getByText('Not on the list. Add it with its numbers.').waitFor();
  await sheet(page, 'Log food').getByRole('button', { name: 'Add my own food' }).click();
  await sheet(page, 'Log food').getByLabel('Calories').fill('300');
  await sheet(page, 'Log food').getByText('Keep in my foods').click();
  await sheet(page, 'Log food').getByRole('button', { name: 'Log it' }).click();
  await expect(page.getByText('Sample halo-halo logged.')).toBeVisible();
  await page.goto('/#/body/fuel/log/snack');
  await expect(sheet(page, 'Log food').getByRole('button', { name: /Sample halo-halo/ })).toBeVisible();
  await page.keyboard.press('Escape');

  // Changed, then taken away.
  await page.getByRole('link', { name: /Sample halo-halo/ }).click();
  const change = sheet(page, 'Change meal');
  await change.getByLabel('Calories').fill('350');
  await change.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('link', { name: /Sample halo-halo.*350 kcal/ })).toBeVisible();
  await page.getByRole('link', { name: /Sample halo-halo/ }).click();
  await sheet(page, 'Change meal').getByRole('button', { name: 'Remove this meal' }).click();
  await expect(page.getByRole('link', { name: /Sample halo-halo/ })).toHaveCount(0);
});

test('Cook follows what is at home, what it cost and what to avoid, and a dish is logged when it is eaten', async ({ page }) => {
  await evening(page);
  await openApp(page, '/#/body/kitchen');
  await expect(heading(page, 'Kitchen')).toBeVisible();
  await have(page, ['Eggplant', 'Egg', 'Onion', 'Cooking oil', 'Rice']);
  await page.getByRole('button', { name: /^Egg\s*No price yet/ }).click();
  const price = sheet(page, 'Egg');
  await price.getByLabel('You paid (₱)').fill('90');
  await price.getByLabel('For').fill('10');
  await price.getByRole('button', { name: 'Save price' }).click();
  // Ten eggs of 50 g for 90 pesos.
  await expect(page.getByRole('button', { name: /^Egg\s*₱180 a kg, Mar 11/ })).toBeVisible();

  await page.goto('/#/body/cook');
  const best = page.getByRole('region', { name: 'Tortang talong with rice' });
  await expect(best).toContainText('You have everything.');
  await expect(best).toContainText('₱18 so far, 1 of 5 priced');
  await best.getByRole('link', { name: 'Cook this' }).click();
  await expect(page.getByRole('heading', { name: 'Steps' })).toBeVisible();
  await page.getByRole('button', { name: 'More servings' }).click();
  await expect(page.getByText('2 servings')).toBeVisible();
  await expect(page.getByText('4 eggs')).toBeVisible();
  await page.getByRole('button', { name: 'I ate this' }).click();
  await expect(page.getByRole('link', { name: /Tortang talong with rice.*Dinner/ })).toBeVisible();

  // What is avoided is never shown, on any list.
  await page.goto('/#/body/cook');
  await page.getByRole('button', { name: /Budget and foods to avoid/ }).click();
  await page.getByRole('checkbox', { name: 'Eggs' }).check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('No eggs')).toBeVisible();
  await expect(page.getByText('Tortang talong with rice')).toHaveCount(0);

  // Turned down, a dish is gone for the day.
  const name = await page.locator('#body-idea').innerText();
  await page.getByRole('button', { name: 'Not today' }).click();
  await expect(page.getByText(`${name} is off for today.`)).toBeVisible();
  await expect(page.locator('#body-idea')).not.toHaveText(name);
});

test('what is missing goes on the shopping list and comes home', async ({ page }) => {
  await openApp(page, '/#/body/cook/monggo');
  await page.getByRole('button', { name: 'Add what’s missing to the list' }).click();
  await expect(page.getByText('Added to your shopping list.')).toBeVisible();
  await page.goto('/#/body/kitchen');
  const buy = page.getByRole('region', { name: 'To buy' });
  await expect(buy.getByRole('listitem')).toHaveCount(7);
  await buy.getByRole('button', { name: 'Got Monggo' }).click();
  await expect(buy.getByRole('listitem')).toHaveCount(6);
  await expect(page.getByRole('checkbox', { name: 'Monggo' })).toBeChecked();
});

test('a meal logged three times is offered, and can be said to be wrong', async ({ page }) => {
  await evening(page);
  await openApp(page, '/#/body/fuel');
  for (let i = 0; i < 3; i += 1) {
    await page.goto('/#/body/fuel/log/dinner');
    await sheet(page, 'Log food').getByRole('button', { name: /Chicken adobo and rice/ }).click();
    await expect(page).toHaveURL(/#\/body\/fuel$/);
  }
  await page.getByRole('link', { name: /What I’ve learned/ }).click();
  await expect(page.getByText('Dinner is often Chicken adobo and rice')).toBeVisible();
  await checkAll(page);
  await page.getByRole('button', { name: /That’s wrong: Dinner/ }).click();
  await expect(page.getByText('Dinner is often Chicken adobo and rice')).toHaveCount(0);
});

for (const scheme of ['dark', 'light'] as const) {
  test(`the food screens fit and pass WCAG 2.2 AA (${scheme})`, async ({ page }) => {
    await evening(page);
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
    await openApp(page, '/#/?core');
    await page.getByRole('dialog').getByText('System', { exact: true }).click();
    await page.goto('/#/body/kitchen');
    await have(page, ['Chicken thigh', 'Sayote', 'Rice', 'Onion', 'Garlic', 'Ginger', 'Cooking oil']);
    for (const [path, name] of [['/#/body/fuel', 'eat'], ['/#/body/cook', 'cook'], ['/#/body/cook/tinola', 'dish'], ['/#/body/kitchen', 'kitchen'], ['/#/body/learned', 'learned'], ['/#/body/fuel/log/dinner', 'log']] as const) {
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      if (name === 'log') {
        await sheet(page, 'Log food').getByLabel('What did you eat?').fill('sinigang');
        await page.waitForTimeout(500);
      }
      await checkAll(page);
      await page.screenshot({ path: `test-results/screens/${test.info().project.name}-${scheme}-food-${name}.png`, fullPage: name !== 'log' });
    }
  });
}
