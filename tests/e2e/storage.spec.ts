import { createSeed } from '../fixtures/sample';
import { expect, openApp, readSaved, test, writeSaved } from './support';

const openAdd = async (page: import('@playwright/test').Page, text: string) => {
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Add' });
  await sheet.getByLabel('Note').fill(text);
  await sheet.getByRole('button', { name: 'Save note' }).click();
  await expect(sheet).toBeHidden();
};

test.describe('an old save', () => {
  // This test puts its own there.
  test.use({ sample: false });

  test('what was saved before the database moves in, and the old copy stays', async ({ page }) => {
    const data = createSeed(new Date());
    data.notes[0]!.blocks[0]!.text = 'Written before the move';
    // Without what only the sample had, so that nothing is taken out on the way; sample-leaves.test.ts has that.
    data.core = { ...data.core, devices: [], vault: [], telemetry: [] };
    const old = JSON.stringify({ version: 3, data });
    await page.addInitScript((raw) => { if (!localStorage.getItem('memoria:data')) localStorage.setItem('memoria:data', raw); }, old);
    await openApp(page, '/#/notes/all');
    await expect(page.getByRole('link', { name: /Written before the move/ })).toBeVisible();
    await openAdd(page, 'Written after the move');
    await page.reload();
    await expect(page.getByRole('link', { name: /Written after the move/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /Written before the move/ })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('memoria:data'))).toBe(old);
  });
});

test('ten thousand notes and a thousand long conversations stay quick and survive a reload', async ({ page }) => {
  test.slow();
  await openApp(page);
  const at = '2026-01-02T03:04:05.000Z';
  const note = (n: number, by: 'me' | 'ai', text: string) => ({ c: 'notes', p: 1000 + n, v: { id: `many-${n}`, createdAt: at, date: '2026-01-02', source: 'text', blocks: [{ id: `many-${n}-1`, kind: 'original', by, text, at }], tags: [], links: [], handles: [] } });
  const words = 'steel beam curing slab notes about the pour and what to check next time '.repeat(5);
  const long = 'a long answer from an assistant that goes on for a while '.repeat(350);
  for (let start = 0; start < 11_000; start += 1000) await writeSaved(page, Array.from({ length: 1000 }, (_, i) => note(start + i, start < 10_000 ? 'me' : 'ai', start < 10_000 ? `Entry ${start + i} ${words}` : long)));
  await page.reload();
  await page.goto('/#/notes/all');
  await expect(page.getByRole('heading', { name: /^11,0\d\d notes$/ })).toBeVisible({ timeout: 30_000 });

  await openAdd(page, 'One more on top');
  const [first] = await readSaved(page, 'notes');
  expect(JSON.stringify(first)).toContain('One more on top');
  await page.reload();
  await expect(page.getByRole('link', { name: /One more on top/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.banner-warning')).toHaveCount(0);
});

test('two open tabs show the same notes', async ({ page, context }) => {
  await openApp(page, '/#/notes/all');
  const other = await context.newPage();
  await openApp(other, '/#/notes/all');
  await openAdd(other, 'From the other tab');
  await expect(page.getByRole('link', { name: /From the other tab/ })).toBeVisible();
  await page.bringToFront();
  await openAdd(page, 'From this tab');
  await expect(other.getByRole('link', { name: /From this tab/ })).toBeVisible();
  await expect(other.getByRole('link', { name: /From the other tab/ })).toBeVisible();
});
