// Temporary: pictures for the design review.
import { expect, openApp, test } from './support';
const SCREENS = ['#/', '#/me', '#/pulse', '#/mind', '#/mind/map', '#/notes', '#/notes/topics', '#/rhythm', '#/focus', '#/focus/projects', '#/network', '#/body'];
for (const theme of ['dark', 'light'] as const) test(`pictures ${theme}`, async ({ page }, info) => {
  test.setTimeout(150_000);
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
  const shot = (name: string, fullPage = true) => page.screenshot({ path: `test-results/screens/full-${info.project.name}-${theme}-${name}.png`, fullPage });
  for (const text of ['Moist curing raises concrete strength in the beam', 'Beam strength after curing the concrete seven days', 'Concrete curing notes, beam cracked at low strength']) {
    await openApp(page, '/#/notes');
    await page.getByRole('button', { name: 'New note' }).click();
    const dialog = page.getByRole('dialog', { name: 'New note' });
    await dialog.getByRole('textbox', { name: 'Note' }).fill(text);
    await dialog.getByRole('button', { name: 'Save note' }).click();
    await expect(dialog).toBeHidden();
  }
  for (const path of SCREENS) {
    await page.goto(`/${path}`);
    await expect(page.locator('h1').first()).toBeVisible();
    await page.waitForTimeout(700);
    await shot(path.replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '') || 'home');
  }
  await page.goto('/#/notes');
  await page.getByRole('link', { name: /Beam strength after/ }).first().click();
  await expect(page.locator('.notes-words')).toBeVisible();
  await page.waitForTimeout(400);
  await shot('note');
  await page.goto('/#/');
  await page.getByRole('button', { name: 'Core' }).click();
  await page.waitForTimeout(500);
  await shot('core', false);
  const sheet = page.getByRole('dialog', { name: 'Core' });
  for (const step of [1, 2, 3]) {
    await sheet.evaluate((el, n) => { const s = [el, ...el.querySelectorAll('*')].find((e) => e.scrollHeight > e.clientHeight + 40 && getComputedStyle(e).overflowY !== 'visible'); s?.scrollTo(0, n * s.clientHeight * 0.85); }, step);
    await page.waitForTimeout(150);
    await shot(`core-${step}`, false);
  }
});
