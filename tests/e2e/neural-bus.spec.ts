// The path across regions: one workout logged in Body reaches Rhythm, the Body heatmap and Mind.
import type { Page } from '@playwright/test';
import { expect, openApp, test } from './support';

/** The Mind count under its icon on the launcher. */
async function mindNodes(page: Page) {
  await page.goto('/#/');
  return Number(await page.locator('.app-icon[data-area="mind"] .app-line').innerText().then((line) => parseInt(line, 10)));
}

/** The classes of the heatmap's swatches and the set counts beside them, muscle by muscle. */
async function heatmap(page: Page) {
  await page.goto('/#/body/3d');
  const rows = page.getByRole('listitem').filter({ has: page.locator('.body-swatch'), hasText: /sets?$/ });
  await expect(rows).toHaveCount(11);
  return rows.evaluateAll((items) => items.map((li) => `${li.querySelector('.body-swatch')!.className} ${/([\d.]+) sets?$/.exec((li as HTMLElement).innerText.trim())?.[1]}`));
}

test('logging a workout ticks Train, changes the heatmap and adds a Mind node', async ({ page }) => {
  // A Monday, so this week's heatmap starts empty.
  await page.clock.setFixedTime(new Date(2026, 2, 9, 12));
  await openApp(page);
  const train = page.getByRole('button', { name: 'Train', exact: true });
  const nodes = await mindNodes(page);
  await page.goto('/#/rhythm');
  await expect(train).toHaveAccessibleDescription(/Not done/);
  const before = await heatmap(page);

  await page.goto('/#/body/train/upper-a');
  // Every set, one tick each, then the finish screen.
  const ticks = page.getByRole('button', { name: /, set \d+ done$/ });
  await expect(ticks.first()).toBeVisible();
  for (const tick of await ticks.all()) await tick.click();
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Upper A saved.' })).toBeVisible();

  await page.goto('/#/rhythm');
  await expect(train).toHaveAccessibleDescription(/Done,/);
  const after = await heatmap(page);
  expect(after).not.toEqual(before);
  expect(after.map((row) => row.split(' ')[1])).not.toEqual(before.map((row) => row.split(' ')[1]));
  expect(await mindNodes(page)).toBe(nodes + 1);
});
