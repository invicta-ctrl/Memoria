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
  await expect(sheet.getByRole('alert').filter({ hasText: 'Choose whose words these are.' })).toBeVisible();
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

test('folders inside are shown with their counts before anything is read, and can be left out or ticked later', async ({ page }) => {
  await fakePicker(page);
  await openApp(page, '/#/notes/sources');
  await writeFiles(page, { 'top.md': 'At the top.', 'Chats/one.md': 'Said by a machine.', 'Chats/old/two.md': 'Also said by it.', 'Journal/day.md': 'My day.', 'Drafts/x.md': 'A draft.', '.trash/no.md': 'never' });
  await page.getByRole('button', { name: 'Connect a folder' }).click();
  const sheet = addSheet(page);
  await expect(sheet.getByRole('checkbox')).toHaveCount(3);
  for (const box of await sheet.getByRole('checkbox').all()) await expect(box).toBeChecked();
  await expect(sheet.getByText('1 file outside these folders, always read.')).toBeVisible();
  await expect(sheet.locator('li').filter({ hasText: 'Chats' }).getByText('2 files')).toBeVisible();
  // Nothing is read or kept while he chooses.
  expect((await kept(page)).files).toEqual([]);
  await sheet.getByRole('checkbox', { name: /^Drafts/ }).focus();
  await page.keyboard.press('Space');
  await sheet.getByLabel('Whose words in Chats').selectOption({ label: 'An AI’s' });
  await check(page);
  await sayWhose(page, 'Mine', true);

  const folder = card(page, 'Harbor notes');
  await expect(folder.getByText(/^Folder · 4 files · looked /)).toBeVisible();
  await expect(folder.getByText('Your words · Chats: An AI’s words')).toBeVisible();
  await expect(folder.getByText('1 folder left out')).toBeVisible();
  expect((await kept(page)).files.map((f) => f.path).sort()).toEqual(['Chats/old/two.md', 'Chats/one.md', 'Journal/day.md', 'top.md']);

  const open = folder.getByRole('button', { name: /^Folders inside/ });
  await open.click();
  const later = page.getByRole('dialog', { name: 'Folders inside' });
  await expect(later.getByRole('checkbox', { name: /^Drafts/ })).not.toBeChecked();
  await expect(later.getByLabel('Whose words in Chats')).toHaveValue('ai');
  await later.getByRole('checkbox', { name: /^Chats/ }).click();
  await later.getByRole('checkbox', { name: /^Drafts/ }).click();
  await check(page);
  await later.getByRole('button', { name: 'Save' }).click();
  await expect(later).toBeHidden();
  await expect(open).toBeFocused();
  await expect(folder.getByText(/^Folder · 3 files · /)).toBeVisible();
  await expect.poll(async () => (await kept(page)).files.map((f) => f.path).sort()).toEqual(['Drafts/x.md', 'Journal/day.md', 'top.md']);
});

test('a first look that is closed half way shows how far it was and goes on', async ({ page }) => {
  // Slow enough to be caught in the middle.
  await page.addInitScript(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function (this: File) {
      await new Promise((done) => setTimeout(done, 10));
      return read.call(this);
    };
  });
  await fakePicker(page);
  await openApp(page, '/#/notes/sources');
  await writeFiles(page, Object.fromEntries(Array.from({ length: 350 }, (_, i) => [`n${String(i).padStart(3, '0')}.md`, `Line ${i}.`])));
  await page.getByRole('button', { name: 'Connect a folder' }).click();
  await sayWhose(page);
  const folder = card(page, 'Harbor notes');
  // The sheet is gone and the screen answers while it reads.
  await expect(folder.getByRole('progressbar', { name: 'Reading Harbor notes' })).toBeVisible();
  await expect(folder.getByText(/^Reading [12]00 of 350 files/)).toBeVisible();
  await expect(folder.getByText('Folder not connected')).toHaveCount(0);
  await check(page);
  await page.reload();
  const half = (await kept(page)).files.length;
  expect(half).toBeGreaterThanOrEqual(100);
  expect(half).toBeLessThan(350);
  await expect(folder.getByText(/^Folder · 350 files · looked /)).toBeVisible({ timeout: 30_000 });
  await expect(folder.getByRole('progressbar')).toHaveCount(0);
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
  await writeFiles(page, { 'a.md': 'Harbor fee is 40.', 'Chats/b.md': 'Curing is 7 days.', 'Journal/c.md': 'A day.' });
  await page.getByRole('button', { name: 'Connect a folder' }).click();
  await addSheet(page).getByLabel('Whose words in Chats').selectOption('ai');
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
    await page.getByRole('button', { name: 'Connect a folder' }).click();
    await expect(addSheet(page).getByRole('checkbox')).toHaveCount(2);
    await shot('add-folder');
    await page.keyboard.press('Escape');
    await expect(addSheet(page)).toBeHidden();
    await page.getByRole('button', { name: /^Folders inside/ }).click();
    const inside = page.getByRole('dialog', { name: 'Folders inside' });
    await expect(inside.getByRole('checkbox')).toHaveCount(2);
    await shot('folders');
    await page.keyboard.press('Escape');
    await expect(inside).toBeHidden();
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
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Folders inside/ }).click();
  await expect(page.getByRole('dialog', { name: 'Folders inside' }).getByRole('checkbox')).toHaveCount(2);
  await check(page);
});

// Run by hand, on the desktop size: MEASURE=1. 3,000 made-up files of about 14 kB, some 43 MB.
test('measures a first look at 3,000 files', async ({ page }, info) => {
  test.skip(!process.env.MEASURE || info.project.name !== 'desktop', 'a measurement, not a check');
  test.setTimeout(600_000);
  await page.addInitScript(() => {
    const long: number[] = [];
    (window as { long?: number[] }).long = long;
    new PerformanceObserver((list) => long.push(...list.getEntries().map((e) => e.duration))).observe({ entryTypes: ['longtask'] });
  });
  await fakePicker(page);
  await openApp(page, '/#/notes/sources');
  await page.evaluate(async () => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Harbor notes', { create: true });
    const words = 'the harbor fee is due and the supplier moved it again #harbor [[Old Plan]] ';
    for (let f = 0; f < 10; f += 1) {
      const dir = await root.getDirectoryHandle(`part${f}`, { create: true });
      for (let i = 0; i < 300; i += 1) {
        const out = await (await dir.getFileHandle(`n${i}.md`, { create: true })).createWritable();
        await out.write(Array.from({ length: 36 }, (_, p) => `## Part ${p}\n\nFile ${f}-${i}, line ${p}. ${words.repeat(5)}`).join('\n\n'));
        await out.close();
      }
    }
  });
  const longest = () => page.evaluate(() => (window as unknown as { long: number[] }).long.splice(0).reduce((max, d) => Math.max(max, d), 0));
  const folder = card(page, 'Harbor notes');
  // The control: a task blocked on purpose is seen, so that a 0 below means something.
  await longest();
  await page.evaluate(() => new Promise<void>((done) => setTimeout(() => {
    const until = performance.now() + 150;
    while (performance.now() < until);
    setTimeout(done, 100);
  })));
  console.log(`control, 150 ms blocked on purpose: ${Math.round(await longest())} ms seen`);
  let from = Date.now();
  await page.getByRole('button', { name: 'Connect a folder' }).click();
  await expect(addSheet(page).getByRole('checkbox')).toHaveCount(10, { timeout: 120_000 });
  console.log(`count names: ${Date.now() - from} ms`);
  await longest();
  from = Date.now();
  await sayWhose(page, 'Mine', true);
  await expect(folder.getByText(/^Folder · 3,000 files · looked /)).toBeVisible({ timeout: 300_000 });
  console.log(`first look: ${Date.now() - from} ms, longest task ${Math.round(await longest())} ms`);
  from = Date.now();
  await page.reload();
  await expect(folder.getByText(/3,000 files/)).toBeVisible({ timeout: 120_000 });
  console.log(`open again, files shown: ${Date.now() - from} ms`);
  await page.waitForTimeout(8000);
  console.log(`longest task while opening and looking again: ${Math.round(await longest())} ms`);
  const bytes = await page.evaluate(async () => (await navigator.storage.estimate()).usage);
  console.log(`storage used: ${Math.round(bytes! / 1024 / 1024)} MB`);
});
