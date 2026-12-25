// The path across regions: one workout logged in Body reaches Rhythm, the Body heatmap and Mind.
import type { Page } from '@playwright/test';
import { expect, openApp, test } from './support';

/** The Mind count as the navigation shows it: the home tile, and the sidebar on wide screens. */
async function mindNodes(page: Page) {
  await page.goto('/#/');
  const link = page.getByRole('link', { name: /Mind.*\d+ nodes/ }).first();
  return Number(/(\d+) nodes/.exec(await link.innerText())?.[1]);
}

/** The Mind count as the Mind screen itself shows it. */
async function mindScreenNodes(page: Page) {
  await page.goto('/#/mind');
  return Number(/^(\d+) nodes/.exec(await page.locator('.mind-total').innerText())?.[1]);
}

/** The classes of the heatmap's swatches and the set counts beside them, muscle by muscle. */
async function heatmap(page: Page) {
  await page.goto('/#/body/3d');
  const rows = page.getByRole('listitem').filter({ hasText: /XP/ });
  await expect(rows).toHaveCount(11);
  return rows.evaluateAll((items) => items.map((li) => `${li.querySelector('.body-swatch')!.className} ${/([\d.]+) sets?$/.exec((li as HTMLElement).innerText.trim())?.[1]}`));
}

test('logging a workout ticks Train, changes the heatmap and adds a Mind node', async ({ page }) => {
  // A Monday, so this week's heatmap starts empty.
  await page.clock.setFixedTime(new Date(2026, 2, 9, 12));
  await openApp(page);
  const train = page.getByRole('button', { name: 'Train', exact: true });
  const nodes = await mindNodes(page);
  expect(await mindScreenNodes(page)).toBe(nodes);
  await page.goto('/#/rhythm');
  await expect(train).toHaveAttribute('aria-pressed', 'false');
  const before = await heatmap(page);

  await page.goto('/#/body/train/upper-a');
  for (const done of await page.getByRole('button', { name: / set \d+ done$/ }).all()) await done.click();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByText(/^Upper A saved with \d+ sets\.$/)).toBeVisible();

  await page.goto('/#/rhythm');
  await expect(train).toHaveAttribute('aria-pressed', 'true');
  const after = await heatmap(page);
  expect(after).not.toEqual(before);
  expect(after.map((row) => row.split(' ')[1])).not.toEqual(before.map((row) => row.split(' ')[1]));
  expect(await mindNodes(page)).toBe(nodes + 1);
  expect(await mindScreenNodes(page)).toBe(nodes + 1);
});
