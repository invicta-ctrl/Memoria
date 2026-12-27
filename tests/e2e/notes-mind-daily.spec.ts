// A day of writing notes: what notes.spec, mind.spec, search.spec, storage.spec, pwa.spec and shell.spec do not
// already cover. The `test` from support fails any test that logs a console error.
import type { Page } from '@playwright/test';
import { applyCommand } from '../../src/core/commands';
import { CURRENT_VERSION } from '../../src/core/migrate';
import { createSeed } from '../../src/core/seed-data';
import { expect, heading, openApp, readSaved, test } from './support';

const sheet = (page: Page, name: string) => page.getByRole('dialog', { name });
const rows = (page: Page) => page.locator('a.row[href^="#/notes/"]');
const notesSearch = (page: Page) => page.getByRole('searchbox', { name: 'Search notes' });
const mindSearch = (page: Page) => page.getByRole('searchbox', { name: 'Search Mind' });
const go = (page: Page, hash: string) => page.evaluate((to) => { location.hash = to; }, hash);
const toEnd = (page: Page) => page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));

/** The id of the one saved note that holds these words. */
async function idOf(page: Page, words: string) {
  const found = (await readSaved(page, 'notes')).filter((r) => JSON.stringify(r.v).includes(words));
  expect(found).toHaveLength(1);
  return (found[0]!.v as { id: string }).id;
}

/** Through the Add button, as from any screen. */
async function add(page: Page, text: string) {
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await sheet(page, 'Add').getByLabel('Note').fill(text);
  await sheet(page, 'Add').getByRole('button', { name: 'Save note' }).click();
  await expect(sheet(page, 'Add')).toBeHidden();
}

async function openSearch(page: Page, query: string) {
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await sheet(page, 'Search').getByRole('searchbox', { name: 'Search everything' }).fill(query);
  return sheet(page, 'Search');
}

async function closeSheet(page: Page) {
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('a Taglish note reaches the list, search and Mind, Undo takes it from all three, and a saved one stays', async ({ page }) => {
  const words = 'Bibili ng semento bukas #bodega @eli [[Supplier list]]';
  await openApp(page, '/#/mind');
  const graph = page.locator('.mind-graph-canvas');
  const before = await graph.getAttribute('aria-label');

  await add(page, words);
  await mindSearch(page).fill('semento');
  await expect(page.getByRole('heading', { name: '1 match', exact: true })).toBeVisible();
  await expect(graph).not.toHaveAttribute('aria-label', before!);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(sheet(page, 'Add').getByLabel('Note')).toHaveValue(words);
  await closeSheet(page);

  // Gone from Mind, its new tag with it, from the one search and from the list.
  await expect(page.getByRole('heading', { name: 'No matches' })).toBeVisible();
  await mindSearch(page).fill('#bodega');
  await expect(page.getByRole('heading', { name: 'No matches' })).toBeVisible();
  await expect(graph).toHaveAttribute('aria-label', before!);
  await expect((await openSearch(page, 'semento')).getByText('Nothing found. Try fewer words.')).toBeVisible();
  await closeSheet(page);
  await go(page, '#/notes');
  await expect(rows(page)).toHaveCount(10);
  await notesSearch(page).fill('semento');
  await expect(page.getByRole('heading', { name: 'No matching notes' })).toBeVisible();
  await notesSearch(page).fill('');

  // The words came back to the box. This time they stay.
  await page.getByRole('button', { name: 'New note' }).click();
  await expect(sheet(page, 'New note').getByLabel('Note')).toHaveValue(words);
  await sheet(page, 'New note').getByRole('button', { name: 'Save note' }).click();
  await expect(sheet(page, 'New note')).toBeHidden();
  const id = await idOf(page, 'semento');
  const row = page.locator(`a.row[href="#/notes/${id}"]`);

  // The Undo on the Notes screen takes back only the note just written.
  await page.getByRole('button', { name: 'New note' }).click();
  await sheet(page, 'New note').getByLabel('Note').fill('Mali pala ito');
  await sheet(page, 'New note').getByRole('button', { name: 'Save note' }).click();
  await expect(rows(page)).toHaveCount(12);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(sheet(page, 'New note').getByLabel('Note')).toHaveValue('Mali pala ito');
  await closeSheet(page);
  await expect(rows(page)).toHaveCount(11);

  await page.reload();
  await expect(rows(page)).toHaveCount(11);
  await notesSearch(page).fill('semento');
  await expect(rows(page)).toHaveCount(1);
  await expect(row).toContainText('Bibili ng semento');
  await expect((await openSearch(page, 'semento')).locator(`a[href="#/notes/${id}"]`)).toBeVisible();
  await closeSheet(page);
  await go(page, '#/mind');
  await mindSearch(page).fill('semento');
  await expect(page.getByRole('heading', { name: '1 match', exact: true })).toBeVisible();
  await expect(row).toBeVisible();
  await mindSearch(page).fill('#bodega');
  await expect(page.locator('.mind-results .row-title').filter({ hasText: /^#bodega$/ })).toBeVisible();
  await expect(row).toBeVisible();
});

test('in an opened note every mark leads somewhere except a handle nobody has', async ({ page }) => {
  await openApp(page, '/#/notes');
  await add(page, 'Tanong kay @nobody tungkol sa [[Eli Fixture]] at [[Price sheet]] #errand');
  const note = `#/notes/${await idOf(page, 'Tanong kay')}`;
  await page.locator(`a.row[href="${note}"]`).click();
  const marks = page.getByRole('list', { name: 'Tags, people and links' });
  await expect(marks.getByRole('listitem')).toHaveText(['#errand', 'Eli Fixture', 'Price sheet', '@nobody']);
  await expect(marks.getByRole('link')).toHaveText(['#errand', 'Eli Fixture', 'Price sheet']);
  await expect(marks.getByRole('button')).toHaveCount(0);
  // The same marks inside the words are highlighted, not links.
  await expect(page.locator('.notes-text').locator('a, button')).toHaveCount(0);

  for (const [name, to] of [['#errand', '#/notes/topic/tag%3Aerrand'], ['Eli Fixture', '#/network/person/eli'], ['Price sheet', '#/notes/topic/topic-price-sheet']]) {
    await marks.getByRole('link', { name: name!, exact: true }).click();
    await expect.poll(() => page.evaluate(() => location.hash)).toBe(to);
    await page.goBack();
    await expect(marks).toBeVisible();
  }
  await marks.getByText('@nobody', { exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${note}$`));
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('at the end of a long note nothing covers its last words or the Add thought box', async ({ page }, info) => {
  test.skip(info.project.name !== 'iphone', 'The phone layout, 390x844.');
  await openApp(page, '/#/notes');
  await add(page, `${Array.from({ length: 80 }, (_, i) => `Linya ${i + 1} ng mahabang tala`).join('\n')}\nDULO NG TALA #mahaba @eli`);
  await go(page, `#/notes/${await idOf(page, 'DULO NG TALA')}`);
  // Without the "Saved to Notes" message, which lies over the page for its eight seconds.
  await page.reload();
  const composer = page.locator('.notes-composer');
  const box = page.getByRole('textbox', { name: 'Add a thought' });
  await expect(box).toBeVisible();

  const clear = async () => {
    await toEnd(page);
    const parts = await page.locator('.notes-detail > *').evaluateAll((els) => els.map((el) => {
      const { top, bottom, height } = el.getBoundingClientRect();
      return { form: el.classList.contains('notes-composer'), top, bottom, height };
    }).filter((p) => p.height));
    const form = parts.find((p) => p.form)!;
    // The box lies on nothing, and the last thing on the page ends above the bottom bar.
    expect(parts.filter((p) => !p.form && p.bottom > form.top + 0.5 && p.top < form.bottom - 0.5)).toEqual([]);
    const at = async (selector: string) => (await page.locator(selector).boundingBox())!;
    expect(Math.max(...parts.map((p) => p.bottom))).toBeLessThanOrEqual(Math.min((await at('.dock')).y, (await at('.fab')).y));
    expect(await page.locator('.notes-detail > :last-child').evaluate((el) => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 6));
    })).toBe(true);
  };

  await clear();
  // With added thoughts, and then with an unsent one that makes the box taller.
  await box.fill('Isang dagdag na isip\nna may dalawang linya');
  await composer.getByRole('button', { name: 'Add thought' }).click();
  await expect(box).toHaveValue('');
  await clear();
  await box.fill('Hindi pa naipapadala #isa #dalawa @eli [[Listahan ng bibilhin]]');
  await clear();
  await box.blur();
  await clear();
});

test('the one search takes a word, any order, capitals, accents, a tag, a person or a typo, and opens that note', async ({ page }) => {
  await openApp(page, '/#/notes');
  await add(page, 'Kumain kami ng mangga sa Baguio kasama si @eli #byahe');
  await add(page, 'Si Niño ay may exam sa hydraulics bukas');
  await add(page, 'Nagbayad na ako ng dalawang tickets');
  const baguio = `#/notes/${await idOf(page, 'Kumain kami')}`;
  const exam = `#/notes/${await idOf(page, 'may exam')}`;
  const paid = `#/notes/${await idOf(page, 'tickets')}`;

  const search = await openSearch(page, '');
  const box = search.getByRole('searchbox');
  const found = search.getByRole('listitem').getByRole('link');
  // First, not alone: a name one letter away, "Nilo" for "nino", may follow the word as typed.
  const only = async (query: string, href: string) => {
    await box.fill(query);
    await expect(found.first(), query).toHaveAttribute('href', href);
  };
  await only('mangga', baguio);
  await only('mangga baguio', baguio);
  await only('baguio mangga', baguio);
  await only('MANGGA', baguio);
  await only('nino', exam);
  await only('NIÑO', exam);
  await only('#byahe', baguio);
  await only('mangag', baguio);
  await only('hydraulcs', exam);
  // Word forms that work today: the typed word is part of the written one.
  await only('ticket', paid);
  await only('bayad', paid);
  // A person: their own entry and the notes that name them.
  for (const person of ['@eli', 'Eli Fixture']) {
    await box.fill(person);
    await expect(search.locator(`a[href="${baguio}"]`), person).toBeVisible();
    await expect(search.locator('a[href="#/network/person/eli"]'), person).toBeVisible();
  }
  await box.fill('qzxvbn');
  await expect(search.getByText('Nothing found. Try fewer words.')).toBeVisible();
  await expect(found).toHaveCount(0);

  await only('nino', exam);
  await found.first().click();
  await expect(search).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`${exam}$`));
  await expect(page.locator('.notes-words .notes-text')).toHaveText('Si Niño ay may exam sa hydraulics bukas');

  // The list's own box: order, capitals and accents.
  await go(page, '#/notes');
  for (const query of ['baguio MANGGA', '#byahe']) {
    await notesSearch(page).fill(query);
    await expect(rows(page), query).toHaveCount(1);
  }
  await notesSearch(page).fill('nino');
  await expect(rows(page)).toHaveAttribute('href', exam);
});

test('a saved voice note is still listed after a reload, and its sound is not kept', async ({ page }) => {
  // A real stream and a real MediaRecorder, without a real microphone.
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const audio = new AudioContext();
      const out = audio.createMediaStreamDestination();
      const tone = audio.createOscillator();
      tone.connect(out);
      tone.start();
      await audio.resume();
      return out.stream;
    };
  });
  await openApp(page, '/#/notes');
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  const dialog = sheet(page, 'Voice note');
  await dialog.getByRole('button', { name: 'Start recording' }).click();
  await expect(dialog.getByRole('timer')).toHaveText('0:01');
  await dialog.getByRole('button', { name: 'Stop recording' }).click();
  // Before it is saved it can be played back.
  const player = dialog.getByLabel('Your recording');
  await player.evaluate((el) => (el as HTMLAudioElement).play());
  await expect.poll(() => player.evaluate((el) => (el as HTMLAudioElement).currentTime)).toBeGreaterThan(0);
  await dialog.getByRole('textbox', { name: 'What you said' }).fill('Diligan ang halaman');
  await dialog.getByRole('button', { name: 'Save voice note' }).click();
  await expect(dialog).toBeHidden();

  await page.reload();
  const row = page.getByRole('link', { name: /Diligan ang halaman/ });
  await expect(row).toContainText(/Voice 0:0\d/);
  await row.click();
  await expect(page.locator('.notes-words')).toContainText('Voice 0:0');
  // SPEC.md: "A voice note keeps the words and the length, not the audio."
  await expect(page.locator('audio')).toHaveCount(0);
});

test('a note written without a connection is found, is in Mind, and is there once when back online', async ({ page, context, errors }) => {
  await openApp(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.app[data-ready]')).toBeAttached();
  // Neither Notes nor Mind was opened while online.
  await go(page, '#/notes');
  await expect(heading(page, 'Notes')).toBeVisible();
  await add(page, 'Walang signal sa bukid, tandaan ang abono');
  const href = `#/notes/${await idOf(page, 'abono')}`;
  await expect((await openSearch(page, 'abono')).locator(`a[href="${href}"]`)).toBeVisible();
  await closeSheet(page);
  await go(page, '#/mind');
  await mindSearch(page).fill('abono');
  await expect(page.getByRole('heading', { name: '1 match', exact: true })).toBeVisible();
  await page.reload();
  await mindSearch(page).fill('abono');
  await expect(page.locator(`.mind-results a.row[href="${href}"]`)).toBeVisible();

  await context.setOffline(false);
  await page.reload();
  await mindSearch(page).fill('abono');
  await expect(page.getByRole('heading', { name: '1 match', exact: true })).toBeVisible();
  await go(page, '#/notes');
  await notesSearch(page).fill('abono');
  await expect(rows(page)).toHaveCount(1);
  expect(await idOf(page, 'abono')).toBe(href.slice('#/notes/'.length));
  // Requests that failed for want of a connection are expected.
  errors.splice(0, errors.length, ...errors.filter((e) => !e.includes('ERR_INTERNET_DISCONNECTED')));
});

interface Dot { id: string; x: number; y: number }
type Graph = HTMLElement & { graph?: { dots(): Dot[] } };
const map = (page: Page) => page.locator('.mind-graph-canvas');
const dots = (page: Page) => map(page).evaluate((el) => (el as Graph).graph?.dots() ?? []);
/** The dots' places, rounded, to compare two looks at the map. */
const placed = async (page: Page) => (await dots(page)).map((d) => `${d.id} ${Math.round(d.x)} ${Math.round(d.y)}`);
const scrolled = (page: Page) => page.evaluate(() => window.scrollY);
const centre = (row: ReturnType<Page['locator']>) => row.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));

/** Presses a dot that is well inside the map. */
async function pressDot(page: Page, wanted: (id: string) => boolean) {
  const size = (await map(page).boundingBox())!;
  const dot = (await dots(page)).find((d) => wanted(d.id) && d.x > 20 && d.y > 20 && d.x < size.width - 20 && d.y < size.height - 20)!;
  await map(page).click({ position: { x: dot.x, y: dot.y } });
}

/** Puts a backup's text in the app, through the Core sheet. */
async function restore(page: Page, text: string) {
  const slow = { timeout: 240_000 };
  await openApp(page, '/#/?core');
  const chooser = page.waitForEvent('filechooser');
  await sheet(page, 'Core').getByRole('button', { name: 'Restore a copy' }).click();
  await (await chooser).setFiles({ name: 'copy.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await sheet(page, 'Core').getByRole('button', { name: 'Restore this copy' }).click(slow);
  await expect(sheet(page, 'Core').getByText('Copy restored.')).toBeVisible(slow);
}

test('Back from a record finds Mind as it was left, and the bar opens it clean', async ({ page }) => {
  await openApp(page, '/#/mind');
  await expect.poll(async () => (await dots(page)).length).toBeGreaterThan(7);
  const body = page.getByRole('group', { name: 'Show in the graph' }).getByRole('button', { name: /^Body \d/ });
  await body.click();
  await mindSearch(page).fill('cele');
  const summaries = page.locator('.mind-all summary');
  for (const summary of await summaries.all()) await summary.click();
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await map(page).scrollIntoViewIfNeeded();
  await pressDot(page, (id) => id.startsWith('note:'));
  const link = page.locator('.mind-graph-picked a.row');
  const to = (await link.getAttribute('href'))!;
  await centre(link);
  const [scroll, places] = [await scrolled(page), await placed(page)];
  await link.click();
  await expect(heading(page, 'Notes')).toBeVisible();

  await page.goBack();
  await expect(link).toHaveAttribute('href', to);
  await expect(link).toBeFocused();
  await expect(mindSearch(page)).toHaveValue('cele');
  await expect(body).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.mind-all details[open]')).toHaveCount(await summaries.count());
  await expect.poll(async () => Math.abs((await scrolled(page)) - scroll)).toBeLessThanOrEqual(2);
  await expect.poll(() => placed(page)).toEqual(places);

  await go(page, '#/pulse');
  await expect(heading(page, 'Pulse')).toBeVisible();
  const more = page.getByRole('button', { name: 'More', exact: true });
  if (await more.isVisible()) await more.click();
  await page.getByRole('link', { name: /^Mind/ }).first().click();
  await expect(mindSearch(page)).toHaveValue('');
  await expect(body).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.mind-graph-picked')).toHaveCount(0);
  await expect(page.locator('.mind-all details[open]')).toHaveCount(0);
  expect(await scrolled(page)).toBe(0);
});

test('a selection whose record was taken back while away is dropped', async ({ page }) => {
  await openApp(page, '/#/mind');
  await add(page, 'Buburahin ko ito mamaya');
  const node = `note:${await idOf(page, 'Buburahin')}`;
  await expect.poll(async () => (await dots(page)).map((d) => d.id)).toContain(node);
  await map(page).scrollIntoViewIfNeeded();
  await pressDot(page, (id) => id === node);
  await page.locator('.mind-graph-picked a.row').click();
  await expect(heading(page, 'Notes')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(sheet(page, 'Add').getByLabel('Note')).toBeFocused();
  await closeSheet(page);
  await page.goBack();
  await expect(heading(page, 'Mind')).toBeVisible();
  await expect.poll(async () => (await dots(page)).length).toBeGreaterThan(7);
  await expect(page.locator('.mind-graph-picked')).toHaveCount(0);
  expect((await dots(page)).map((d) => d.id)).not.toContain(node);
});

test('Back into a long list shows as many rows again, at the same row, and keeps the picked pillar', async ({ page }) => {
  await restore(page, copyWithManyNotes(80).text);
  await closeSheet(page);
  await go(page, '#/mind/days');
  const rows = page.locator('.tab-panel:visible a.row');
  await expect(rows.first()).toBeVisible();
  const first = await rows.count();
  await page.getByRole('button', { name: 'Show more' }).click();
  await expect.poll(() => rows.count()).toBeGreaterThan(first);
  const shown = await rows.count();
  const deep = rows.nth(shown - 5);
  await centre(deep);
  const scroll = await scrolled(page);
  await deep.click();
  await expect(heading(page, 'Mind')).toBeHidden();
  await page.goBack();
  await expect(rows).toHaveCount(shown);
  await expect(deep).toBeFocused();
  await expect.poll(async () => Math.abs((await scrolled(page)) - scroll)).toBeLessThanOrEqual(2);

  await page.getByRole('tab', { name: 'Treemap' }).click();
  const tile = page.locator('.mind-tile').nth(1);
  await tile.click();
  await page.locator('.mind-treemap-list a.row').first().click();
  await expect(heading(page, 'Mind')).toBeHidden();
  await page.goBack();
  await expect(tile).toHaveAttribute('aria-pressed', 'true');
});

/** Made-up notes on top of the sample, each written by the app's own capture command, as a copy to restore. */
function copyWithManyNotes(count = 2000) {
  const now = new Date();
  let data = createSeed(now);
  let ids = 0;
  const things = ['semento', 'bakal', 'buhangin', 'surveying', 'hydraulics', 'palengke', 'kape', 'ulan', 'exam', 'bodega'];
  for (let i = 0; i < count; i += 1) {
    const text = `${i === 1000 ? 'karayom ' : ''}Tala ${i}: tandaan ang ${things[i % 10]} at ${things[(i * 7 + 3) % 10]} bago mag-Sabado #gawain${i % 40}${i % 9 ? '' : ' @eli'}`;
    const result = applyCommand(data, { type: 'note.capture', text, source: 'text' }, { now: new Date(now.getTime() - (count - i) * 3_600_000), newId: (prefix) => `${prefix}-bulk${(ids += 1)}` });
    if (!result.ok) throw new Error(result.error.message);
    data = result.data;
  }
  return { notes: data.notes.length, text: JSON.stringify({ version: CURRENT_VERSION, savedAt: now.toISOString(), data }) };
}

test('times with 2,000 notes on a phone at a quarter of the CPU speed', async ({ page }, info) => {
  test.skip(info.project.name !== 'iphone', 'Measured once, at the phone size.');
  test.setTimeout(600_000);
  const slow = { timeout: 240_000 };
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const copy = copyWithManyNotes();
  // Every stretch over 50 ms in which the screen cannot answer.
  await page.addInitScript(() => {
    const w = window as unknown as { blocked: number[] };
    w.blocked = [];
    new PerformanceObserver((list) => w.blocked.push(...list.getEntries().map((e) => e.duration))).observe({ type: 'longtask', buffered: true });
    // When Mind's count and search box were first on the page, from the start of the load.
    new MutationObserver((_, watch) => {
      if (!document.querySelector('#mind-search')) return;
      (window as unknown as { shownAt: number }).shownAt = performance.now();
      watch.disconnect();
    }).observe(document, { childList: true, subtree: true });
  });
  await restore(page, copy.text);

  await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const times: Record<string, number> = {};
  /** The longest freeze since the last call, in seconds. */
  const freeze = () => page.evaluate(() => Math.max(0, ...(window as unknown as { blocked: number[] }).blocked.splice(0)) / 1000);
  const time = async (name: string, step: () => Promise<unknown>) => {
    await freeze();
    const start = Date.now();
    await step();
    times[name] = (Date.now() - start) / 1000;
    times[`${name}, longest freeze`] = await freeze();
  };
  /** A cold open of the app at an address. */
  const fresh = async (path: string) => {
    await page.goto('about:blank');
    await page.goto(path);
  };

  await time('Notes: open to list and search box', async () => {
    await fresh('/#/notes');
    await expect(page.getByRole('heading', { name: `${copy.notes} notes` })).toBeVisible(slow);
    await notesSearch(page).click(slow);
  });
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const search = sheet(page, 'Search');
  await expect(search.getByRole('searchbox')).toBeFocused(slow);
  await time('Search: one word to its one result', async () => {
    await search.getByRole('searchbox').fill('karayom');
    await expect(search.getByText('1 result', { exact: true })).toBeVisible(slow);
  });
  // Emptied first, so the last answer cannot pass for this one.
  await search.getByRole('searchbox').fill('');
  await expect(search.getByRole('heading', { name: 'Recent' })).toBeVisible(slow);
  await time('Search: the same word with a typo', async () => {
    await search.getByRole('searchbox').fill('karayon');
    await expect(search.getByRole('listitem').filter({ hasText: 'karayom' })).toBeVisible(slow);
  });

  const map = page.locator('.mind-graph-canvas');
  type Host = HTMLElement & { graph?: { dots(): { x: number; y: number }[] } };
  const dots = () => map.evaluate((el) => (el as Host).graph?.dots() ?? []);
  // Only two numbers leave the page: copying 2,000 places out would itself hold the screen.
  const sample = () => map.evaluate((el) => {
    const all = (el as Host).graph?.dots() ?? [];
    return [all.length, Math.round(all.reduce((sum, d) => sum + d.x * 7 + d.y, 0))];
  });
  /** Still means two looks a second apart give the same places. */
  const still = async () => {
    let was = '';
    await expect.poll(async () => {
      const [count, places] = await sample();
      const now = `${count} ${places}`;
      const same = count! > 0 && now === was;
      was = now;
      return same;
    }, { ...slow, intervals: [1000] }).toBe(true);
  };
  /** A press, then the screen answering it. */
  const press = (name: string, locator: ReturnType<Page['locator']>, seen: ReturnType<Page['locator']>) =>
    time(name, async () => {
      await locator.click(slow);
      await expect(seen).toBeVisible(slow);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))));
    });

  for (const motion of ['no-preference', 'reduce'] as const) {
    await page.emulateMedia({ reducedMotion: motion });
    const tag = motion === 'reduce' ? 'Mind, reduced motion' : 'Mind';
    const opened = Date.now();
    await freeze();
    await fresh('/#/mind');
    await expect(page.locator('.mind-total')).toBeVisible(slow);
    times[`${tag}: count and search box on the page`] = Math.round(await page.evaluate(() => (window as unknown as { shownAt: number }).shownAt)) / 1000;
    await expect.poll(async () => (await sample())[0], slow).toBeGreaterThan(2000);
    times[`${tag}: open to graph drawn`] = (Date.now() - opened) / 1000;
    await still();
    times[`${tag}: open until the graph is still`] = (Date.now() - opened) / 1000;
    times[`${tag}: longest freeze while it arranges`] = await freeze();
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  await time('Mind: one word to its match', async () => {
    await mindSearch(page).fill('karayom', slow);
    await expect(page.getByRole('heading', { name: '1 match', exact: true })).toBeVisible(slow);
  });
  await time('Mind: a word in every note', async () => {
    await mindSearch(page).fill('tandaan', slow);
    await expect(page.getByRole('heading', { name: /^\d{4} matches$/ })).toBeVisible(slow);
  });
  await time('Mind: emptying the search', async () => {
    await mindSearch(page).fill('', slow);
    await expect(page.locator('.mind-results')).toHaveCount(0, slow);
  });
  await still();
  await freeze();
  await map.scrollIntoViewIfNeeded();
  const box = (await map.boundingBox())!;
  const dot = (await dots())[0]!;
  await time('Mind: dragging a dot', async () => {
    await page.mouse.move(box.x + dot.x, box.y + dot.y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(2000);
  });
  await still();
  const all = page.locator('.mind-all details').filter({ has: page.locator('summary', { hasText: 'Not sorted' }) });
  await press('Mind: open the biggest list', all.locator('summary'), all.locator('.row-item').first());
  await all.locator('summary').click();
  const loose = page.getByRole('button', { name: /^No links yet/ });
  if (await loose.count()) {
    await press('Mind: only notes with no links', loose, map);
    await press('Mind: all notes again', loose, map);
  }
  await press('Mind: show suggestions', page.getByRole('switch', { name: 'Show suggestions' }), map);
  await press('Mind: Days', page.getByRole('tab', { name: 'Days' }), page.locator('.tab-panel:visible .row-item').first());
  await press('Mind: Treemap', page.getByRole('tab', { name: 'Treemap' }), page.locator('.tab-panel:visible .row-item').first());
  await press('Mind: Open Loops', page.getByRole('tab', { name: 'Open Loops' }), page.locator('.tab-panel:visible .row-item').first());
  await press('Mind: Map again', page.getByRole('tab', { name: 'Map', exact: true }), map);
  await press('Mind: Brain', page.getByRole('radiogroup', { name: 'View' }).getByText('Brain', { exact: true }), page.locator('.mind-canvas canvas'));
  console.log(`2,000 notes, 390x844, CPU x4, seconds: ${JSON.stringify(times, null, 2)}`);
});
