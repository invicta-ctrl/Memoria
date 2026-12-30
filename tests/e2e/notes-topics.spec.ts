// Topics and suggested links: the topic page, Link and Not related with Undo, the small map, browsing, and Mind.
import type { Page } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, heading, openApp, readSaved, test } from './support';

interface Dot { id: string; x: number; y: number }

async function check(page: Page) {
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
}

/** Nothing sticks out on the narrowest phone either. */
async function checkNarrow(page: Page) {
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: size.height });
  await checkNoOverflow(page);
  await page.setViewportSize(size);
}

async function write(page: Page, text: string) {
  await openApp(page, '/#/notes');
  await page.getByRole('button', { name: 'New note' }).click();
  const dialog = page.getByRole('dialog', { name: 'New note' });
  await dialog.getByRole('textbox', { name: 'Note' }).fill(text);
  await dialog.getByRole('button', { name: 'Save note' }).click();
  await expect(dialog).toBeHidden();
}

const open = (page: Page, words: RegExp) => page.getByRole('link', { name: words }).first().click();
const group = (page: Page, name: string) => page.getByRole('region', { name });
const links = async (page: Page) => (await readSaved(page, 'noteLinks')).map((row) => (row.v as { state: string; to: string }));
const dots = (page: Page, selector: string) => page.locator(selector).evaluate((el) => (el as HTMLElement & { graph: { dots(): Dot[] } }).graph.dots());

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('a note suggests a link by its words, and Link and Not related can both be undone', async ({ page }) => {
  await write(page, 'Ask Lola about the price sheet');
  await open(page, /Ask Lola/);
  const suggested = group(page, 'Suggested links');
  await expect(suggested.getByRole('listitem')).toHaveCount(2);
  await expect(suggested).toContainText('Names “Lola”');
  await expect(suggested).toContainText('Names “Price sheet”');
  await check(page);
  await checkNarrow(page);
  // Nothing is saved by looking.
  expect(await links(page)).toEqual([]);

  await suggested.getByRole('button', { name: 'Link: Price sheet' }).click();
  await expect(suggested.getByRole('status')).toHaveText('Linked.');
  await expect(suggested.getByRole('button', { name: 'Undo' })).toBeFocused();
  const marks = page.getByRole('list', { name: 'Tags, people and links' });
  await expect(marks.getByRole('link', { name: 'Price sheet' })).toBeVisible();
  expect(await links(page)).toEqual([expect.objectContaining({ state: 'linked', to: 'topic:topic-price-sheet' })]);
  await check(page);
  await suggested.getByRole('button', { name: 'Undo' }).click();
  await expect(suggested.getByRole('listitem')).toHaveCount(2);
  await expect(marks).toHaveCount(0);
  expect(await links(page)).toEqual([]);

  await suggested.getByRole('button', { name: 'Not related: Lola Sample' }).click();
  await expect(suggested.getByRole('status')).toHaveText('Hidden.');
  await suggested.getByRole('button', { name: 'Undo' }).click();
  await expect(suggested.getByRole('listitem')).toHaveCount(2);
  await suggested.getByRole('button', { name: 'Not related: Lola Sample' }).click();
  // Said once it is saved, so the reload cannot come first.
  await expect(suggested.getByRole('status')).toHaveText('Hidden.');
  await page.reload();
  await expect(suggested.getByRole('listitem')).toHaveCount(1);
  await expect(suggested).not.toContainText('Lola');
  // The words themselves are as written.
  await expect(page.locator('.notes-words .notes-text')).toHaveText('Ask Lola about the price sheet');
});

test('a topic page lists its notes by date and those that only name it', async ({ page }) => {
  await write(page, 'The price sheet is old');
  await open(page, /Price sheet\]\]/);
  await page.getByRole('list', { name: 'Tags, people and links' }).getByRole('link', { name: 'Price sheet' }).click();
  await expect(page).toHaveURL(/#\/notes\/topic\/topic-price-sheet$/);
  await expect(heading(page, 'Notes')).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Price sheet' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '1 note', exact: true })).toBeVisible();
  const mentions = group(page, 'Also mention it');
  await expect(mentions.getByRole('listitem')).toHaveCount(1);
  await check(page);
  await checkNarrow(page);

  await mentions.getByRole('button', { name: 'Link: The price sheet is old' }).click();
  await expect(page.getByRole('heading', { name: '2 notes', exact: true })).toBeVisible();
  await expect(mentions.getByRole('listitem')).toHaveCount(0);
  // Newest first.
  await expect(page.locator('.group').first().getByRole('listitem').first()).toContainText('The price sheet is old');
  await mentions.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('heading', { name: '1 note', exact: true })).toBeVisible();
  await mentions.getByRole('button', { name: 'Not related: The price sheet is old' }).click();
  await mentions.getByRole('button', { name: 'Undo' }).click();
  await expect(mentions.getByRole('listitem')).toHaveCount(1);

  // A tag has a page too.
  await page.evaluate(() => { location.hash = '#/notes/topic/tag%3Acele'; });
  await expect(page.getByRole('heading', { level: 2, name: '#cele' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '2 notes', exact: true })).toBeVisible();
  await check(page);
});

test('a topic is renamed, given another name and merged, and no note changes', async ({ page }) => {
  await openApp(page, '/#/notes/topic/topic-price-sheet');
  const before = await readSaved(page, 'notes');
  await page.getByRole('button', { name: 'Edit' }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit topic' });
  await sheet.getByRole('textbox', { name: 'Name', exact: true }).fill('Prices');
  await sheet.getByRole('button', { name: 'Rename' }).click();
  await expect(sheet.getByRole('list', { name: 'Other names' })).toContainText('Price sheet');
  await sheet.getByRole('textbox', { name: 'Another name for it' }).fill('Ana Example');
  await sheet.getByRole('button', { name: 'Add name' }).click();
  await expect(sheet.getByRole('alert').filter({ hasText: 'person' })).toHaveText('That name belongs to a person.');
  await sheet.getByRole('textbox', { name: 'Another name for it' }).fill('Price list');
  await sheet.getByRole('button', { name: 'Add name' }).click();
  await expect(sheet.getByRole('list', { name: 'Other names' }).getByRole('listitem')).toHaveCount(2);
  await page.waitForTimeout(600);
  await check(page);
  await sheet.getByRole('button', { name: 'Remove Price list' }).click();
  await expect(sheet.getByRole('list', { name: 'Other names' }).getByRole('listitem')).toHaveCount(1);

  await sheet.getByLabel('Merge into another topic').selectOption({ label: 'RCA Thesis Matrix' });
  await sheet.getByRole('button', { name: 'Merge', exact: true }).click();
  await expect(sheet).toContainText('cannot be undone');
  await sheet.getByRole('button', { name: 'Merge them' }).click();
  await expect(page).toHaveURL(/#\/notes\/topic\/topic-rca-thesis-matrix$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '2 notes', exact: true })).toBeVisible();
  await expect(page.getByText('Topic, also Prices, Price sheet')).toBeVisible();
  expect(await readSaved(page, 'notes')).toEqual(before);
});

test('a note has a still map of what it is joined to, and a press on it opens that', async ({ page }) => {
  await openApp(page, '/#/notes/note-3');
  const map = page.locator('.notes-map');
  await expect(map.locator('canvas')).toHaveCount(1);
  await expect(map).toHaveAttribute('role', 'img');
  await expect(map).toHaveAttribute('aria-label', 'Map of this note and its 2 links, listed above');
  const before = await dots(page, '.notes-map');
  expect(before.map((d) => d.id).sort()).toEqual(['note:note-3', 'tag:kawing', 'topic:topic-price-sheet']);
  await page.waitForTimeout(300);
  expect(await dots(page, '.notes-map')).toEqual(before);
  await check(page);
  const topic = before.find((d) => d.id === 'topic:topic-price-sheet')!;
  await map.click({ position: { x: topic.x, y: topic.y } });
  await expect(page).toHaveURL(/#\/notes\/topic\/topic-price-sheet$/);

  // A note joined to nothing has no map.
  await page.evaluate(() => { location.hash = '#/notes/note-chat'; });
  await expect(page.locator('.notes-entry').first()).toBeVisible();
  await expect(map).toHaveCount(0);
});

test('notes are browsed by topic, person and date, and filtered to those with no links', async ({ page }) => {
  await openApp(page, '/#/notes');
  const browse = page.getByRole('navigation', { name: 'Browse notes' });
  await expect(browse.getByRole('link')).toHaveText([/^All 10$/, /^Topics 2$/, /^People 3$/, /^Dates \d+$/]);
  await check(page);
  await checkNarrow(page);

  const loose = page.getByRole('button', { name: /^No links yet/ });
  await loose.click();
  await expect(loose).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: '1 note', exact: true })).toBeVisible();
  await loose.click();
  await expect(page.getByRole('heading', { name: '10 notes', exact: true })).toBeVisible();

  await browse.getByRole('link', { name: /^Topics/ }).click();
  await expect(page).toHaveURL(/#\/notes\/topics$/);
  await expect(browse.getByRole('link', { name: /^Topics/ })).toHaveAttribute('aria-current', 'page');
  await expect(group(page, 'Topics').getByRole('link')).toHaveCount(2);
  await expect(group(page, 'Projects')).toContainText('STEELDES');
  await check(page);
  await checkNarrow(page);
  await group(page, 'Topics').getByRole('link', { name: /Price sheet/ }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Price sheet' })).toBeVisible();

  await page.goBack();
  await browse.getByRole('link', { name: /^People/ }).click();
  await expect(group(page, 'People').getByRole('link')).toHaveCount(3);
  await check(page);
  await group(page, 'People').getByRole('link', { name: /Eli Fixture/ }).click();
  await expect(page).toHaveURL(/#\/notes\/topic\/person%3Aeli$/);
  await expect(page.getByRole('link', { name: 'Profile' })).toHaveAttribute('href', '#/network/person/eli');
  await check(page);

  await page.goBack();
  await browse.getByRole('link', { name: /^Dates/ }).click();
  await expect(page).toHaveURL(/#\/notes\/dates$/);
  await expect(page.locator('.tab-panel, .screen').getByRole('heading', { level: 2 }).first()).toContainText(/\d{4}/);
  await check(page);
  await checkNarrow(page);
});

test('Mind shows topics, finds one by an old name, and draws suggestions only when asked', async ({ page }) => {
  await openApp(page, '/#/notes/topic/topic-price-sheet');
  await page.getByRole('button', { name: 'Edit' }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit topic' });
  await sheet.getByRole('textbox', { name: 'Name', exact: true }).fill('Prices');
  await sheet.getByRole('button', { name: 'Rename' }).click();
  await expect(sheet.getByRole('list', { name: 'Other names' })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.evaluate(() => { location.hash = '#/mind'; });
  await expect(page.locator('.mind-graph-canvas canvas')).toHaveCount(1);
  expect((await dots(page, '.mind-graph-canvas')).map((d) => d.id)).toContain('topic:topic-price-sheet');
  const box = page.getByRole('searchbox', { name: 'Search Mind' });
  await box.fill('price sheet');
  await expect(page.locator('.mind-results a.row[href="#/notes/topic/topic-price-sheet"]')).toContainText('Prices');
  await box.fill('');

  const suggest = page.getByRole('switch', { name: 'Show suggestions' });
  await expect(suggest).not.toBeChecked();
  const count = (await dots(page, '.mind-graph-canvas')).length;
  await suggest.click();
  await expect(suggest).toBeChecked();
  // A suggestion is not a link: it adds no node.
  expect((await dots(page, '.mind-graph-canvas')).length).toBe(count);

  const loose = page.getByRole('button', { name: /^No links yet/ });
  await loose.click();
  await expect.poll(async () => (await dots(page, '.mind-graph-canvas')).map((d) => d.id)).toEqual(['note:note-chat']);
  await check(page);
  await checkNarrow(page);
  await loose.click();
  await expect.poll(async () => (await dots(page, '.mind-graph-canvas')).length).toBe(count);
});

test('Mind keeps its nodes where they were between visits', async ({ page }) => {
  await openApp(page, '/#/mind');
  await expect(page.locator('.mind-graph-canvas canvas')).toHaveCount(1);
  const places = async () => new Map((await dots(page, '.mind-graph-canvas')).map((d) => [d.id, `${Math.round(d.x)},${Math.round(d.y)}`]));
  await expect.poll(async () => (await places()).size).toBeGreaterThan(7);
  const before = await places();
  await page.evaluate(() => { location.hash = '#/notes'; });
  await expect(page.getByRole('region', { name: 'Capture' })).toBeVisible();
  await page.evaluate(() => { location.hash = '#/mind'; });
  await expect.poll(places).toEqual(before);
});

for (const theme of ['dark', 'light'] as const) {
  test(`the note, topic and browse screens pass in ${theme}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
    await write(page, 'Ask Lola about the price sheet #kawing');
    for (const hash of ['#/notes/note-3', '#/notes/topic/topic-price-sheet', '#/notes/topics']) {
      await page.evaluate((to) => { location.hash = to; }, hash);
      await expect(page.locator(hash.endsWith('note-3') ? '.notes-map canvas' : '.group').first()).toBeVisible();
      await check(page);
    }
    await page.evaluate(() => { location.hash = '#/notes'; });
    await open(page, /Ask Lola/);
    await expect(group(page, 'Suggested links')).toBeVisible();
    await check(page);
  });
}

test('notes about the same thing suggest a topic, which can be made, taken back or turned down', async ({ page }) => {
  for (const text of ['Moist curing raises concrete strength in the beam', 'Beam strength after curing the concrete seven days', 'Concrete curing notes, beam cracked at low strength']) await write(page, text);
  await openApp(page, '/#/notes/topics');
  const possible = group(page, 'Possible topics');
  await expect(possible.getByRole('listitem')).toHaveCount(1);
  await expect(possible.getByRole('listitem')).toContainText('3 notes');
  await check(page);
  await checkNarrow(page);
  // Nothing is saved by looking.
  expect(await links(page)).toEqual([]);

  await possible.getByRole('button', { name: /^Make topic: / }).click();
  await expect(possible.getByRole('status')).toHaveText(/^Made /);
  await expect(possible.getByRole('button', { name: 'Undo' })).toBeFocused();
  expect(await links(page)).toHaveLength(3);
  await possible.getByRole('button', { name: 'Undo' }).click();
  await expect(possible.getByRole('listitem')).toHaveCount(1);
  expect(await links(page)).toEqual([]);

  await possible.getByRole('button', { name: /^Not a topic: / }).click();
  await expect(possible.getByRole('status')).toHaveText('Hidden.');
  await page.reload();
  await expect(heading(page, 'Notes')).toBeVisible();
  await expect(possible).toHaveCount(0);

  // The same words suggest a link between two of them.
  await openApp(page, '/#/notes');
  await open(page, /Beam strength after/);
  await expect(group(page, 'Suggested links')).toContainText(/Both say \w+, \w+/);
  await check(page);
});

test('two notes opened together twice in a day are listed on each other, until told they are not related', async ({ page }) => {
  for (const minute of [0, 10]) {
    await page.clock.setFixedTime(new Date(2026, 2, 10, 12, minute));
    for (const words of [/Good roll today/, /Tawagan si Lola/]) {
      await openApp(page, '/#/notes');
      await open(page, words);
      await expect(page.locator('.notes-words')).toBeVisible();
    }
  }
  const related = group(page, 'Related notes');
  await expect(related).toContainText('Often opened together');
  await check(page);

  await related.getByRole('button', { name: /^Not related: Good roll today/ }).click();
  await expect(related.getByRole('status')).toHaveText('Hidden.');
  await expect(related).not.toContainText('Often opened together');
  await expect.poll(async () => (await links(page)).map((link) => link.state)).toContain('dismissed');
  // It lasts, and holds from the other note too, where it was never said.
  await page.reload();
  await expect(page.locator('.notes-words')).toBeVisible();
  await expect(page.getByText('Often opened together')).toHaveCount(0);
  await openApp(page, '/#/notes');
  await open(page, /Good roll today/);
  await expect(page.locator('.notes-words')).toBeVisible();
  await expect(page.getByText('Often opened together')).toHaveCount(0);

  // The way back, on either note, long after the Undo of the moment.
  const apart = group(page, 'Not related');
  await expect(apart.getByRole('link', { name: /Tawagan si Lola/ })).toBeVisible();
  await check(page);
  await apart.getByRole('button', { name: /^Undo not related: Tawagan si Lola/ }).click();
  await expect(apart).toHaveCount(0);
  await expect(related).toContainText('Often opened together');
  await expect.poll(async () => (await links(page)).length).toBe(0);
});

test('a link that was made can be taken away again, with Undo, on either note', async ({ page }) => {
  for (const minute of [0, 10]) {
    await page.clock.setFixedTime(new Date(2026, 2, 10, 12, minute));
    for (const words of [/Good roll today/, /Tawagan si Lola/]) {
      await openApp(page, '/#/notes');
      await open(page, words);
      await expect(page.locator('.notes-words')).toBeVisible();
    }
  }
  await group(page, 'Related notes').getByRole('button', { name: /^Link: Good roll today/ }).click();
  const linked = group(page, 'Linked');
  await expect(linked.getByRole('link', { name: /Good roll today/ })).toBeVisible();
  await check(page);

  await linked.getByRole('button', { name: /^Unlink: Good roll today/ }).click();
  await expect(linked.getByRole('status')).toHaveText('Unlinked.');
  await expect(linked.getByRole('button', { name: 'Undo' })).toBeFocused();
  await expect.poll(() => links(page)).toEqual([]);
  await linked.getByRole('button', { name: 'Undo' }).click();
  await expect(linked.getByRole('link', { name: /Good roll today/ })).toBeVisible();

  // The same link, from the other note, where it was never said.
  await openApp(page, '/#/notes');
  await open(page, /Good roll today/);
  await group(page, 'Linked').getByRole('button', { name: /^Unlink: Tawagan si Lola/ }).click();
  await expect.poll(() => links(page)).toEqual([]);
});
