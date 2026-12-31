// The locked copy on the screen: saving one, opening it again, what each thing wrong with a file says, and that the
// passphrase goes nowhere. All of it is made up.
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { isLocked, openCopy } from '../../src/core/lock';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, openApp, readSaved, test } from './support';

const PASSPHRASE = 'made up orchard lamp 42';
const WRONG = 'some other made up words';
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Core' });

async function openCore(page: Page) {
  await openApp(page, '/#/?core');
  await expect(dialog(page)).toBeVisible();
  return dialog(page);
}

type Sheet = ReturnType<typeof dialog>;
const field = (sheet: Sheet) => sheet.getByRole('textbox', { name: 'Passphrase' }).or(sheet.getByLabel('Passphrase', { exact: true }));

async function choose(page: Page, sheet: Sheet, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  const chooser = page.waitForEvent('filechooser');
  await sheet.getByRole('button', { name: 'Restore a copy' }).click();
  await (await chooser).setFiles(file);
}

async function download(page: Page, click: () => Promise<void>) {
  const saving = page.waitForEvent('download');
  await click();
  const saved = await saving;
  return { name: saved.suggestedFilename(), path: await saved.path(), bytes: new Uint8Array(await readFile(await saved.path())) };
}

async function savePlain(page: Page, sheet: Sheet) {
  await sheet.getByRole('button', { name: 'Save a copy', exact: true }).click();
  return download(page, () => sheet.getByRole('button', { name: 'Save without a lock' }).click());
}

async function saveLocked(page: Page, sheet: Sheet) {
  await sheet.getByRole('button', { name: 'Save a copy', exact: true }).click();
  await sheet.getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE);
  await sheet.getByLabel('Type it again').fill(PASSPHRASE);
  return download(page, () => page.keyboard.press('Enter'));
}

/** What a saved copy holds, without the two things that saving a copy itself changes. */
const content = (text: string) => {
  const copy = JSON.parse(text) as { version: number; data: { settings: Record<string, unknown> } };
  delete copy.data.settings.copiedAt;
  return { version: copy.version, data: copy.data };
};

/** Everything this page has put anywhere it keeps things. */
const kept = (page: Page) =>
  page.evaluate(async () => {
    const out = [document.cookie, JSON.stringify(localStorage), JSON.stringify(sessionStorage)];
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((resolve, reject) => { const open = indexedDB.open(name!); open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error); });
      for (const store of db.objectStoreNames) {
        const all = await new Promise<unknown[]>((resolve, reject) => { const get = db.transaction(store).objectStore(store).getAll(); get.onsuccess = () => resolve(get.result); get.onerror = () => reject(get.error); });
        out.push(JSON.stringify(all));
      }
      db.close();
    }
    return out.join('\n');
  });

test('a locked copy opens again to the same content, and the passphrase goes nowhere', async ({ page }) => {
  const sent: string[] = [];
  const logged: string[] = [];
  page.on('request', (request) => sent.push(`${request.url()} ${request.postData() ?? ''} ${JSON.stringify(request.headers())}`));
  page.on('console', (message) => logged.push(message.text()));
  let sheet = await openCore(page);
  const plain = await savePlain(page, sheet);
  expect(plain.name).toMatch(/^memoria-copy-\d{4}-\d{2}-\d{2}\.json$/);
  await expect(sheet.getByText('Copy saved.')).toBeVisible();

  await sheet.getByRole('button', { name: 'Save a copy', exact: true }).click();
  const first = sheet.getByLabel('Passphrase', { exact: true });
  const again = sheet.getByLabel('Type it again');
  await expect(first).toBeFocused();
  await first.fill('elevenchars');
  await again.fill('elevenchars');
  await again.press('Enter');
  await expect(sheet.getByText('Use at least 12 characters.', { exact: true })).toBeVisible();
  await expect(first).toHaveAttribute('aria-invalid', 'true');
  await expect(again).not.toHaveAttribute('aria-invalid', 'true');
  await first.fill(PASSPHRASE);
  await again.press('Enter');
  await expect(sheet.getByText('The two are not the same.')).toBeVisible();
  await expect(again).toHaveAttribute('aria-invalid', 'true');
  await expect(first).not.toHaveAttribute('aria-invalid', 'true');
  await again.fill(PASSPHRASE);
  const locked = await download(page, () => again.press('Enter'));
  expect(locked.name).toMatch(/^memoria-copy-\d{4}-\d{2}-\d{2}\.memoria-locked$/);
  await expect(sheet.getByText('Copy saved.')).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Save a copy', exact: true })).toBeFocused();
  expect(isLocked(locked.bytes)).toBe(true);
  const opened = await openCopy(locked.bytes, PASSPHRASE);
  expect(opened.ok && content(opened.text)).toEqual(content(new TextDecoder().decode(plain.bytes)));

  const system = sheet.getByRole('radio', { name: 'System' });
  await sheet.getByText('Dark', { exact: true }).click();
  await expect(system).not.toBeChecked();

  await choose(page, sheet, locked.path);
  const passphrase = field(sheet);
  await expect(passphrase).toBeFocused();
  await expect(sheet.getByText(/^This copy has/)).toHaveCount(0);
  await passphrase.fill(PASSPHRASE);
  await passphrase.press('Enter');
  await expect(sheet.getByText(/^This copy has \d+ notes/)).toBeVisible();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet.getByRole('button', { name: 'Restore a copy' })).toBeFocused();
  await expect(system).not.toBeChecked();

  // Cancel on the passphrase itself gives the focus back too.
  await choose(page, sheet, locked.path);
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet.getByRole('button', { name: 'Restore a copy' })).toBeFocused();
  await sheet.getByRole('button', { name: 'Save a copy', exact: true }).click();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet.getByRole('button', { name: 'Save a copy', exact: true })).toBeFocused();

  await choose(page, sheet, locked.path);
  await passphrase.fill(PASSPHRASE);
  await passphrase.press('Enter');
  await sheet.getByRole('button', { name: 'Restore this copy' }).click();
  await expect(sheet.getByText('Copy restored.')).toBeVisible();
  await expect(system).toBeChecked();

  expect(await kept(page)).not.toContain(PASSPHRASE);
  await page.reload();
  sheet = dialog(page);
  await expect(sheet.getByRole('radio', { name: 'System' })).toBeChecked();
  expect(await kept(page)).not.toContain(PASSPHRASE);
  expect(sent.filter((line) => line.includes(PASSPHRASE) || line.includes(encodeURIComponent(PASSPHRASE)))).toEqual([]);
  expect(logged.filter((line) => line.includes(PASSPHRASE))).toEqual([]);
});

test('each thing wrong with a locked file says what it is, and changes nothing', async ({ page }) => {
  const sheet = await openCore(page);
  const good = await saveLocked(page, sheet);
  await expect(sheet.getByText('Copy saved.')).toBeVisible();
  const before = JSON.stringify(await readSaved(page));

  const lines = Buffer.from(good.bytes);
  const second = lines.indexOf(10, lines.indexOf(10) + 1);
  const flip = (at: number) => { const copy = Buffer.from(lines); copy[at]! ^= 1; return copy; };
  // A file of a later version, with the digest a writer of it would give it.
  const head = Buffer.from(lines.subarray(0, second + 1).toString().replace('"v":1,', '"v":2,'));
  const sum = Buffer.from(`${Buffer.from(await crypto.subtle.digest('SHA-256', head)).toString('base64')}\n`);
  const later = Buffer.concat([head, sum, lines.subarray(lines.indexOf(10, second + 1) + 1)]);
  // Another base64 character in the salt, so that it is the digest and not the decoding that catches it.
  const salted = Buffer.from(lines);
  const inSalt = lines.indexOf('"salt":"') + 9;
  salted[inSalt] = salted[inSalt] === 0x41 ? 0x42 : 0x41;
  const damaged = 'This file is damaged and cannot be opened. Nothing here was changed.';
  const cases: [string, Buffer, string, string][] = [
    ['wrong passphrase', lines, WRONG, 'That passphrase does not open this copy.'],
    ['damaged body', flip(lines.length - 20), PASSPHRASE, damaged],
    ['damaged header', salted, PASSPHRASE, damaged],
    ['newer format', later, PASSPHRASE, 'That backup is from a newer version of Memoria. Update the app first.'],
  ];
  const passphrase = field(sheet);
  for (const [what, buffer, typed, says] of cases) {
    await choose(page, sheet, { name: `${what}.memoria-locked`, mimeType: 'application/octet-stream', buffer });
    await passphrase.fill(typed);
    await passphrase.press('Enter');
    await expect(sheet.getByText(says, { exact: true }), what).toBeVisible();
    // Only a wrong passphrase is the field's fault.
    if (what === 'wrong passphrase') await expect(passphrase, what).toHaveAttribute('aria-invalid', 'true');
    else await expect(passphrase, what).not.toHaveAttribute('aria-invalid', 'true');
    await expect(passphrase, what).toBeFocused();
    await expect(sheet.getByRole('button', { name: 'Restore this copy' }), what).toHaveCount(0);
    await sheet.getByRole('button', { name: 'Cancel' }).click();
  }
  expect(JSON.stringify(await readSaved(page))).toBe(before);
});

for (const theme of ['dark', 'light'] as const) {
  test(`every state of the locked copy fits, is reachable by touch and passes WCAG 2.2 AA (${theme})`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
    const sheet = await openCore(page);
    if (theme === 'light') await sheet.getByText('Light', { exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const check = async (state: string) => {
      await page.waitForTimeout(300);
      await checkNoOverflow(page);
      await checkTapTargets(page);
      await checkAccessibility(page);
      await sheet.locator('.core-hub-copies').screenshot({ path: `test-results/screens/${info.project.name}-${theme}-locked-${state}.png` });
    };
    const good = await saveLocked(page, sheet);
    await expect(sheet.getByText('Copy saved.')).toBeVisible();

    await sheet.getByRole('button', { name: 'Save a copy', exact: true }).click();
    await sheet.getByLabel('Passphrase', { exact: true }).fill('short');
    await sheet.getByRole('button', { name: 'Save locked copy' }).click();
    await expect(sheet.getByText('Use at least 12 characters.', { exact: true })).toBeVisible();
    await check('choice');
    await sheet.getByRole('button', { name: 'Cancel' }).click();

    await choose(page, sheet, good.path);
    await field(sheet).fill(WRONG);
    await field(sheet).press('Enter');
    await expect(sheet.getByText('That passphrase does not open this copy.')).toBeVisible();
    await check('wrong');
    await field(sheet).fill(PASSPHRASE);
    await field(sheet).press('Enter');
    await expect(sheet.getByText(/^This copy has/)).toBeVisible();
    await check('confirm');
  });
}

/** The longest stretch the page's main thread was busy since the last call, in milliseconds (0 when under 50). */
const longest = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { busy: number[]; watching: PerformanceObserver };
    // Entries the observer has not been handed yet are taken too.
    const most = Math.max(0, ...w.busy, ...w.watching.takeRecords().map((entry) => entry.duration));
    w.busy = [];
    return Math.round(most);
  });

test('a locked copy of over 20 MB round-trips, and the longest busy stretch is reported', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'measured once');
  test.slow();
  let sheet = await openCore(page);
  const small = await savePlain(page, sheet);
  await expect(sheet.getByText('Copy saved.')).toBeVisible();
  const copy = JSON.parse(new TextDecoder().decode(small.bytes)) as { data: { notes: { id: string; body: string }[] } };
  const words = 'made up words about an orchard that is not there. '.repeat(1000);
  const one = copy.data.notes[0]!;
  copy.data.notes.push(...Array.from({ length: 440 }, (_, i) => ({ ...one, id: `made-up-large-${i}`, body: `${i} ${words}` })));
  await choose(page, sheet, { name: 'large.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(copy)) });
  await sheet.getByRole('button', { name: 'Restore this copy' }).click();
  await expect(sheet.getByText('Copy restored.')).toBeVisible({ timeout: 60_000 });
  await page.reload();
  sheet = dialog(page);
  await expect(sheet.getByRole('button', { name: 'Save a copy', exact: true })).toBeEnabled({ timeout: 60_000 });
  await page.evaluate(() => {
    const w = window as unknown as { busy: number[]; watching: PerformanceObserver };
    w.busy = [];
    w.watching = new PerformanceObserver((list) => w.busy.push(...list.getEntries().map((entry) => entry.duration)));
    w.watching.observe({ type: 'longtask' });
  });
  await page.waitForTimeout(2000);
  await longest(page);

  const locked = await saveLocked(page, sheet);
  await expect(sheet.getByText('Copy saved.')).toBeVisible({ timeout: 60_000 });
  const saving = await longest(page);
  expect(locked.bytes.length).toBeGreaterThan(20 * 1024 * 1024);

  await choose(page, sheet, locked.path);
  await field(sheet).fill(PASSPHRASE);
  await field(sheet).press('Enter');
  await expect(sheet.getByText(/^This copy has \d+ notes/)).toBeVisible({ timeout: 60_000 });
  const opening = await longest(page);
  const opened = await openCopy(locked.bytes, PASSPHRASE);
  expect(opened.ok && content(opened.text).data).toBeTruthy();
  // Far above what is measured, so that only a page that really froze fails.
  expect(saving).toBeLessThan(1000);
  expect(opening).toBeLessThan(1000);
  console.log(`locked copy of ${(locked.bytes.length / 1048576).toFixed(1)} MB: longest main-thread task ${saving} ms saving, ${opening} ms choosing and opening`);
});
