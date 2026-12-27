import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { passagesOf, textKey } from '../../src/living/sources';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, openApp, readSaved, test } from './support';

// Every name and line here is made up.

/**
 * Stands in for the browser's folder picker with a real folder handle in the page's own private storage, so the real
 * reading, keeping and looking again all run. The test writes the files; the app only reads them.
 */
const fakePicker = (page: Page, name = 'Harbor notes') =>
  page.addInitScript((folder) => {
    (window as { showDirectoryPicker?: unknown }).showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(folder, { create: true });
  }, name);

const writeFiles = (page: Page, files: Record<string, string>, folder = 'Harbor notes') =>
  page.evaluate(async ([name, entries]) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle(name as string, { create: true });
    for (const [path, text] of Object.entries(entries as Record<string, string>)) {
      const parts = path.split('/');
      let at = root;
      for (const part of parts.slice(0, -1)) at = await at.getDirectoryHandle(part, { create: true });
      const out = await (await at.getFileHandle(parts.at(-1)!, { create: true })).createWritable();
      await out.write(text);
      await out.close();
    }
  }, [folder, files] as const);

const removeEntry = (page: Page, ...path: string[]) =>
  page.evaluate(async (parts) => {
    let at = await navigator.storage.getDirectory();
    for (const part of parts.slice(0, -1)) at = await at.getDirectoryHandle(part);
    await at.removeEntry(parts.at(-1)!, { recursive: true });
  }, path);

/** What the app's files database holds. */
const kept = (page: Page) =>
  page.evaluate(() => new Promise<{ sources: { id: string; name: string; removed?: boolean }[]; files: { source: string; path: string; text: string | null }[] }>((resolve, reject) => {
    const open = indexedDB.open('memoria-files');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const t = open.result.transaction(['sources', 'files']);
      const sources = t.objectStore('sources').getAll();
      const files = t.objectStore('files').getAll();
      t.oncomplete = () => {
        open.result.close();
        resolve({ sources: sources.result, files: files.result });
      };
    };
  }));

const lookAgain = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('focus')));
const card = (page: Page, name: string) => page.locator('.sources-card').filter({ has: page.getByRole('heading', { name, exact: true }) });
const addSheet = (page: Page) => page.getByRole('dialog', { name: /^Add / });
const pick = async (page: Page, files: Record<string, string>) =>
  page.getByTestId('import').setInputFiles(Object.entries(files).map(([name, text]) => ({ name, mimeType: 'text/markdown', buffer: Buffer.from(text) })));

async function sayWhose(page: Page, whose = 'Mine', readable = false) {
  const sheet = addSheet(page);
  await sheet.getByRole('radio', { name: whose }).click();
  if (readable) await sheet.getByRole('switch', { name: 'May be read by AI' }).click();
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet).toBeHidden();
}

async function check(page: Page) {
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
}

test('Core leads to Sources, and a folder is connected, looked at again and removed', async ({ page }) => {
  await fakePicker(page);
  await openApp(page, '/#/?core');
  await page.getByRole('dialog', { name: 'Core' }).getByRole('link', { name: /Folders and files/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sources' })).toBeVisible();
  await expect(page.locator('#main')).toBeFocused();
  await expect(page.getByText('No sources yet')).toBeVisible();
  await check(page);

  await writeFiles(page, { 'a.md': 'Harbor fee is 40.', 'Mga Tala/b.md': 'Bukas pa ang tindahan.', '.env': 'NEVER=1', 'token.txt': 'never', 'node_modules/c.md': 'never', 'picture.png': 'never' });
  const connect = page.getByRole('button', { name: 'Connect a folder' });
  await connect.click();
  const sheet = addSheet(page);
  // Nothing is chosen for him, and reading is off.
  await expect(sheet.getByRole('switch', { name: 'May be read by AI' })).not.toBeChecked();
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(sheet.getByRole('alert')).toHaveText('Choose whose words these are.');
  await check(page);
  await sayWhose(page);
  await expect(connect).toBeFocused();

  const folder = card(page, 'Harbor notes');
  await expect(folder.getByText(/^Folder · 2 files · looked /)).toBeVisible();
  await expect(folder.getByText('Your words')).toBeVisible();
  await expect(folder.getByRole('switch', { name: 'May be read by AI' })).not.toBeChecked();
  expect((await kept(page)).files.map((f) => f.path).sort()).toEqual(['Mga Tala/b.md', 'a.md']);
  await check(page);

  await folder.getByRole('switch', { name: 'May be read by AI' }).click();
  // Shown as on only once it is saved.
  await expect(folder.getByRole('switch', { name: 'May be read by AI' })).toBeChecked();
  await page.reload();
  await expect(folder.getByRole('switch', { name: 'May be read by AI' })).toBeChecked();

  await writeFiles(page, { 'new.md': 'One more.' });
  await lookAgain(page);
  await expect(folder.getByText(/· 3 files ·/)).toBeVisible();
  await removeEntry(page, 'Harbor notes', 'new.md');
  await lookAgain(page);
  await expect(folder.getByText(/· 2 files ·/)).toBeVisible();

  // The folder is gone from its place: not connected, and nothing is counted as removed.
  await removeEntry(page, 'Harbor notes');
  await lookAgain(page);
  await expect(folder.getByText('Folder not connected')).toBeVisible();
  await expect(folder.getByText(/· 2 files ·/)).toBeVisible();
  await folder.getByRole('button', { name: /^Connect again/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'still cannot be read' })).toBeVisible();
  await check(page);
  await writeFiles(page, { 'a.md': 'Harbor fee is 40.' });
  await folder.getByRole('button', { name: /^Connect again/ }).click();
  await expect(folder.getByText('Folder not connected')).toBeHidden();
  await expect(folder.getByText(/· 1 file ·/)).toBeVisible();

  await folder.getByRole('button', { name: /^Remove/ }).focus();
  await page.keyboard.press('Enter');
  const confirm = page.getByRole('dialog', { name: 'Remove this source?' });
  await expect(confirm).toBeVisible();
  await check(page);
  await page.keyboard.press('Escape');
  await expect(folder.getByRole('button', { name: /^Remove/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await confirm.getByRole('button', { name: 'Remove it' }).click();
  await expect(page.getByText('No sources yet')).toBeVisible();
  await expect(page.locator('#main')).toBeFocused();
  expect((await kept(page)).files).toEqual([]);
});

test('files are imported by picking and by dropping, with the unreadable ones named', async ({ page }) => {
  await openApp(page, '/#/notes/sources');
  await pick(page, { 'plan.md': 'The plan.', 'passwords.txt': 'never' });
  await sayWhose(page, 'An AI’s', true);
  await expect(page.getByRole('status').filter({ hasText: 'Files added.' })).toHaveText('Files added. Not read: passwords.txt.');
  await expect(card(page, 'plan.md').getByText(/^Imported · 1 file · added /)).toBeVisible();
  await expect(card(page, 'plan.md').getByText('An AI’s words')).toBeVisible();
  await expect(card(page, 'plan.md').getByRole('switch')).toBeChecked();

  const data = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    for (const [name, text] of [['one.txt', 'First.'], ['two.markdown', 'Second.']] as const) transfer.items.add(new File([text], name));
    return transfer;
  });
  await page.locator('.sources').dispatchEvent('drop', { dataTransfer: data });
  await sayWhose(page, 'Someone else’s');
  await expect(card(page, 'one.txt and 1 more').getByText('Someone else’s words')).toBeVisible();
  await check(page);
});

test('where folders cannot be read it says so and offers import', async ({ page }) => {
  await page.addInitScript(() => { delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker; delete (Window.prototype as { showDirectoryPicker?: unknown }).showDirectoryPicker; });
  await openApp(page, '/#/notes/sources');
  await expect(page.getByText('Folders can be connected on a PC.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Connect a folder' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Import files' })).toBeVisible();
  await check(page);
});

test('one file has a page of its own, read only, at the quoted passage', async ({ page }) => {
  const quoted = 'The quoted passage: the harbor fee is 40.';
  const body = ['---\ndate: 2026-03-04\n---', '## Fees', ...Array.from({ length: 30 }, (_, i) => `Paragraph ${i}. ${'Filler words go here. '.repeat(8)}`), quoted].join('\n\n');
  await openApp(page, '/#/notes/sources');
  await pick(page, { 'Fees #1?.md': body });
  await sayWhose(page);
  await expect(card(page, 'Fees #1?.md')).toBeVisible();
  const id = (await kept(page)).sources[0]!.id;
  const key = textKey(passagesOf('file:x', [{ text: quoted, date: '2026-03-04', by: 'me' }])[0]!.id);

  await page.goto(`/#/notes/file/${encodeURIComponent(`${id}/Fees #1?.md`)}/${key}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Fees #1?.md' })).toBeVisible();
  await expect(page.getByText('Mar 4, 2026 · Your words', { exact: true })).toBeVisible();
  const passage = page.locator('.sources-quoted');
  await expect(passage).toContainText(quoted);
  await expect(passage).toBeFocused();
  await expect(passage).toBeInViewport();
  await expect(page.locator('main input, main textarea, main [contenteditable]')).toHaveCount(0);
  await check(page);

  await page.goto(`/#/notes/file/${encodeURIComponent(`${id}/Fees #1?.md`)}/nothing`);
  await expect(page.getByText('That passage is no longer in the file.')).toBeVisible();
  await page.goto('/#/notes/file/nowhere%2Fa.md');
  await expect(page.getByText('This file is not on this device')).toBeVisible();
});

test('nothing of a file leaves the device: no request, saved data or copy holds it', async ({ page, context }) => {
  const sent: string[] = [];
  context.on('request', (request) => sent.push(`${request.url()} ${request.postData() ?? ''}`));
  await fakePicker(page);
  await openApp(page, '/#/notes/sources');
  await writeFiles(page, { 'shut.md': 'The vault word is mauvegoose.' });
  await page.getByRole('button', { name: 'Connect a folder' }).click();
  await sayWhose(page);
  await pick(page, { 'also.md': 'The other word is tealheron.' });
  await sayWhose(page, 'Mine', true);
  await expect(page.locator('.sources-card')).toHaveCount(2);
  await lookAgain(page);
  await page.reload();
  await expect(page.locator('.sources-card')).toHaveCount(2);

  await openApp(page, '/#/?core');
  const download = page.waitForEvent('download');
  await page.getByRole('dialog', { name: 'Core' }).getByRole('button', { name: 'Save a copy' }).click();
  const copy = readFileSync(await (await download).path(), 'utf8');
  expect(copy.length).toBeGreaterThan(100);
  for (const word of ['mauvegoose', 'tealheron', 'shut.md']) {
    expect(copy).not.toContain(word);
    expect(sent.join('\n')).not.toContain(word);
    expect(JSON.stringify(await readSaved(page))).not.toContain(word);
  }
  expect(sent.length).toBeGreaterThan(0);

  // The reset of the app forgets them too.
  const core = page.getByRole('dialog', { name: 'Core' });
  await core.getByRole('button', { name: 'Reset sample data' }).click();
  await core.getByRole('button', { name: 'Delete and reset' }).click();
  await expect.poll(async () => (await kept(page)).files.length + (await kept(page)).sources.length).toBe(0);
});

test('pictures of Sources', async ({ page }, info) => {
  test.skip(info.project.name === 'ipad', 'phone and desktop only');
  await fakePicker(page);
  await openApp(page, '/#/notes/sources');
  await writeFiles(page, { 'a.md': 'Harbor fee is 40.', 'b.md': 'Curing is 7 days.' });
  await page.getByRole('button', { name: 'Connect a folder' }).click();
  await sayWhose(page, 'Mine', true);
  await writeFiles(page, { 'x.md': 'Old.' }, 'Old drive');
  await pick(page, { 'Pulong sa Sabado.md': '## Decisions\n\nDesisyon: bukas ang tindahan sa Linggo. #bigasan\n\nThe supplier moved the payment to the twenty-first.' });
  await sayWhose(page, 'Someone else’s');
  await expect(page.locator('.sources-card')).toHaveCount(2);
  const imported = (await kept(page)).sources.find((s) => s.name === 'Pulong sa Sabado.md')!.id;
  const key = textKey(passagesOf('file:x', [{ text: '## Decisions\n\nDesisyon: bukas ang tindahan sa Linggo. #bigasan\n\nThe supplier moved the payment to the twenty-first.', date: '2026-01-01', by: 'me' }])[0]!.id);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    const shot = async (name: string) => {
      await check(page);
      const size = page.viewportSize()!;
      await page.screenshot({ path: `test-results/sources/${name}-${size.width}x${size.height}-${scheme}.png` });
    };
    await page.goto('/#/notes/sources');
    await expect(page.locator('.sources-card')).toHaveCount(2);
    await shot('list');
    await pick(page, { 'new.md': 'New.' });
    await expect(addSheet(page)).toBeVisible();
    await shot('add');
    await page.keyboard.press('Escape');
    await expect(addSheet(page)).toBeHidden();
    await page.goto(`/#/notes/file/${encodeURIComponent(`${imported}/Pulong sa Sabado.md`)}/${key}`);
    await expect(page.locator('.sources-quoted')).toBeVisible();
    await shot('file');
  }
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/#/notes/sources');
  await expect(page.locator('.sources-card')).toHaveCount(2);
  await check(page);
  await pick(page, { 'new.md': 'New.' });
  await expect(addSheet(page)).toBeVisible();
  await check(page);
});
