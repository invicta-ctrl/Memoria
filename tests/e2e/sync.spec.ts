// Two devices of one owner, each with its own session, on a server of their own: what one does shows on the other,
// and nothing is lost over going offline, reloading, closing, resetting or signing out. In order, in one worker: each
// test starts from what the ones before it left on the server.
import { readFileSync } from 'node:fs';
import { expect, request as api, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { SCHEMA_VERSION } from '../../src/core/data-adapter';
import { isLocal, type SyncRequest } from '../../src/core/shared';
import { MOCK_CODE } from '../../src/core/account-api';
import { createSeed } from '../fixtures/sample';
import { cookiesOf } from './owner.setup';
import { CARD, madeUpMap, pair, WORDS } from './pc-line';
import { checkAccessibility, checkNoOverflow, checkTapTargets, openApp, loadSample, readSaved } from './support';

test.describe.configure({ mode: 'serial', timeout: 90_000 });

interface Device {
  context: BrowserContext;
  page: Page;
  errors: string[];
}

/** What the page keeps of each live connection it made. */
interface Connections { made: WebSocket[]; codes: number[] }
declare global {
  interface Window { connections: Connections }
}

let url = '';
let a: Device;
let b: Device;
/** Every body any device sent to the shared copy, over the whole run. */
const bodies: string[] = [];
const devices: Device[] = [];

const owner = () => JSON.parse(readFileSync(test.info().config.metadata.syncOwner as string, 'utf8')) as { username: string; key: string };

/** A new session's cookies, as a device that signs in gets its own. */
async function signIn() {
  const request = await api.newContext({ baseURL: url });
  const answer = await request.post('/api/session', { headers: { Origin: url }, data: owner() });
  expect(answer.status(), await answer.text()).toBe(200);
  const cookies = cookiesOf(answer);
  await request.dispose();
  return cookies;
}

function watch(device: Device, page: Page) {
  device.page = page;
  page.on('console', (message) => { if (message.type() === 'error') device.errors.push(message.text()); });
  page.on('pageerror', (error) => device.errors.push(error.message));
}

/** A browser of its own, signed in, with automatic sync turned on before the app first opens. `off`: with no choice made, as on a new device. */
async function device(browser: Browser, { off = false, wide = false, cookies }: { off?: boolean; wide?: boolean; cookies?: ReturnType<typeof cookiesOf> } = {}): Promise<Device> {
  const context = await browser.newContext({
    baseURL: url,
    viewport: wide ? { width: 1440, height: 900 } : { width: 390, height: 844 },
    hasTouch: !wide,
    isMobile: !wide,
    storageState: { cookies: [], origins: off ? [] : [{ origin: url, localStorage: [{ name: 'memoria:sync', value: 'on' }] }] },
  });
  await context.addCookies(cookies ?? (await signIn()));
  // The app starts empty, so the sample that these tests change is put there first.
  await loadSample(context);
  context.on('request', (sent) => {
    if (new URL(sent.url()).pathname === '/api/sync' && sent.method() === 'POST') bodies.push(sent.postData() ?? '');
  });
  await context.addInitScript(() => {
    const connections: Connections = (window.connections = { made: [], codes: [] });
    window.WebSocket = class extends window.WebSocket {
      constructor(address: string | URL) {
        super(address);
        connections.made.push(this);
        this.addEventListener('close', (event) => connections.codes.push(event.code));
      }
    };
  });
  const made: Device = { context, page: null as unknown as Page, errors: [] };
  watch(made, await context.newPage());
  await openApp(made.page);
  // The app's files are saved from here on, so it opens and works without a connection.
  await made.page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
  });
  devices.push(made);
  return made;
}

/** The browser logs refused and offline requests itself; only exactly those are let through. */
const expected = (made: Device, pattern: RegExp) => made.errors.splice(0, made.errors.length, ...made.errors.filter((e) => !pattern.test(e)));
const OFFLINE = /^Failed to load resource: net::ERR_INTERNET_DISCONNECTED$/;

test.beforeAll(async () => {
  url = test.info().project.use.baseURL!;
});
test.afterEach(() => {
  for (const made of devices) expect(made.errors).toEqual([]);
});
test.afterAll(async () => {
  for (const made of devices) await made.context.close();
});

/* What a device holds and shows */

interface Kept { device: string; outbox: unknown[]; since: number }
const readSync = (page: Page) =>
  page.evaluate(() => new Promise<Kept | null>((resolve, reject) => {
    const open = indexedDB.open('memoria', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const get = open.result.transaction('meta').objectStore('meta').get('sync');
      get.onsuccess = () => { open.result.close(); resolve((get.result as Kept | undefined) ?? null); };
    };
  }));

/** Joined, and nothing waiting to go. */
const sent = (page: Page) => expect.poll(async () => (await readSync(page))?.outbox.length, { timeout: 15_000 }).toBe(0);

const go = async (page: Page, hash: string) => {
  await page.evaluate((to) => { window.location.hash = to; }, hash);
};
const note = (page: Page, text: string) => page.getByRole('link', { name: new RegExp(text) });

async function writeNote(page: Page, text: string) {
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Add' });
  await sheet.getByLabel('Note').fill(text);
  await sheet.getByRole('button', { name: 'Save note' }).click();
  await expect(sheet).toBeHidden();
}

const tasks = async (page: Page) => (await readSaved(page, 'focus.tasks')).map((r) => r.v as { id: string; title: string; status: string });
const notes = async (page: Page) => (await readSaved(page, 'notes')).map((r) => (r.v as { blocks: { text: string }[] }).blocks[0]!.text);
const task = async (page: Page, id: string) => (await tasks(page)).find((t) => t.id === id);

const core = (page: Page) => page.getByRole('dialog', { name: 'Core' });
const row = (page: Page) => core(page).locator('.row-item').filter({ hasText: 'Your devices' });
const toggle = (page: Page) => core(page).getByRole('switch', { name: 'Automatic sync' });
const openCore = async (page: Page) => {
  // Over the screen that is up, so that closing comes back to it.
  await page.evaluate(() => { window.location.hash = `${window.location.hash.split('?')[0] || '#/'}?core`; });
  await expect(core(page)).toBeVisible();
};
const closeCore = async (page: Page) => {
  await page.keyboard.press('Escape');
  await expect(core(page)).toBeHidden();
};

/** Connections that are open. There is never more than one. */
const live = (made: Device) => made.page.evaluate(() => window.connections.made.filter((s) => s.readyState === 1).length);

/* The tests */

test('1: a second device joins, and both have everything once', async ({ browser }) => {
  a = await device(browser);
  await go(a.page, '#/notes');
  await writeNote(a.page, 'Made up on the first');
  await sent(a.page);

  // Signed in with no choice made: it asks the shared copy for nothing and sends nothing, also after a reload.
  b = await device(browser, { off: true });
  const asked: string[] = [];
  b.page.on('request', (made) => { if (new URL(made.url()).pathname.startsWith('/api/sync')) asked.push(made.url()); });
  await go(b.page, '#/notes');
  await writeNote(b.page, 'Made up on the second');
  await b.page.reload();
  await expect(note(b.page, 'Made up on the second')).toBeVisible();
  await openCore(b.page);
  await expect(row(b.page)).toContainText('Off on this device');
  await expect(toggle(b.page)).not.toBeChecked();
  expect(await readSync(b.page)).toBeNull();
  expect(await b.page.evaluate(() => window.connections.made.length)).toBe(0);
  expect(asked).toEqual([]);
  expect(bodies.some((body) => body.includes('Made up on the second'))).toBe(false);

  // Turned on, it joins, and stays on after a reload.
  await toggle(b.page).click();
  await expect(row(b.page)).toContainText(/Up to date, \d/);
  await b.page.reload();
  await expect(core(b.page)).toBeVisible();
  await expect(toggle(b.page)).toBeChecked();
  await expect(row(b.page)).toContainText(/Up to date, \d/);
  await closeCore(b.page);
  await go(b.page, '#/notes');

  const sample = createSeed(new Date()).focus.tasks.map((t) => t.title).sort();
  for (const made of [a, b]) {
    await expect(note(made.page, 'Made up on the first')).toBeVisible();
    await expect(note(made.page, 'Made up on the second')).toBeVisible();
    await sent(made.page);
    expect((await tasks(made.page)).map((t) => t.title).sort()).toEqual(sample);
  }
});

test('2: a note saved on one shows on the other without touching it', async () => {
  await expect.poll(async () => [await live(a), await live(b)]).toEqual([1, 1]);
  const delays: number[] = [];
  for (let i = 1; i <= 10; i += 1) {
    const text = `Made up to be timed, number ${i}.`;
    await a.page.getByRole('button', { name: 'Add', exact: true }).click();
    const sheet = a.page.getByRole('dialog', { name: 'Add' });
    await sheet.getByLabel('Note').fill(text);
    // Timed in the page: a locator's own waiting looks only every so often.
    const shown = b.page.evaluate((wanted) => new Promise<number>((done) => {
      const look = () => {
        if (![...document.querySelectorAll('a')].some((link) => link.textContent?.includes(wanted))) return;
        watcher.disconnect();
        done(Date.now());
      };
      const watcher = new MutationObserver(look);
      watcher.observe(document.body, { subtree: true, childList: true, characterData: true });
      look();
    }), `number ${i}.`);
    const save = sheet.getByRole('button', { name: 'Save note' });
    // The sheet has slid in, so the time starts at the press itself.
    await save.click({ trial: true });
    const pressed = Date.now();
    await save.click();
    delays.push((await shown) - pressed);
    await expect(sheet).toBeHidden();
  }
  const sorted = [...delays].sort((x, y) => x - y);
  const median = (sorted[4]! + sorted[5]!) / 2;
  console.log(`Delay between two devices, 10 times: median ${median} ms, worst ${sorted.at(-1)} ms (${delays.join(', ')})`);
  expect(sorted.at(-1)).toBeLessThan(5000);
});

test('3: both work offline, and everything is on both afterwards', async () => {
  await go(a.page, '#/focus');
  await go(b.page, '#/focus');
  await expect(a.page.getByRole('button', { name: 'Finish Send the sample quotation', exact: true })).toBeVisible();
  await expect(b.page.getByRole('button', { name: 'Finish Surveying mock exam', exact: true })).toBeVisible();
  await a.context.setOffline(true);
  await b.context.setOffline(true);

  await a.page.getByRole('button', { name: 'Finish Send the sample quotation', exact: true }).click();
  await b.page.getByRole('button', { name: 'Finish Surveying mock exam', exact: true }).click();
  await writeNote(a.page, 'Made up offline on the first');
  await writeNote(b.page, 'Made up offline on the second');
  await openCore(a.page);
  await expect(row(a.page)).toContainText('2 changes waiting. They go when you are online.');
  await closeCore(a.page);

  await a.context.setOffline(false);
  await b.context.setOffline(false);
  for (const made of [a, b]) {
    await expect.poll(() => notes(made.page), { timeout: 15_000 }).toEqual(expect.arrayContaining(['Made up offline on the first', 'Made up offline on the second']));
    await expect.poll(async () => [(await task(made.page, 'task-kawing-1'))?.status, (await task(made.page, 'task-mste'))?.status], { timeout: 15_000 }).toEqual(['done', 'done']);
    await sent(made.page);
    expected(made, OFFLINE);
  }
});

test('4: a task deleted on one stays deleted after the other edited it offline', async () => {
  await a.context.setOffline(true);
  await a.page.getByRole('button', { name: 'Beam design problem set', exact: true }).click();
  await a.page.getByRole('button', { name: 'Edit task' }).click();
  await a.page.getByLabel('Task', { exact: true }).fill('Beam design, renamed offline');
  await a.page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(async () => (await task(a.page, 'task-steel-1'))?.title).toBe('Beam design, renamed offline');
  await a.page.keyboard.press('Escape');

  await b.page.getByRole('button', { name: 'Beam design problem set', exact: true }).click();
  await b.page.getByRole('button', { name: 'Edit task' }).click();
  await b.page.getByRole('button', { name: 'Delete', exact: true }).click();
  await b.page.getByRole('button', { name: 'Confirm delete' }).click();
  await expect.poll(() => task(b.page, 'task-steel-1')).toBeUndefined();
  await sent(b.page);

  await a.context.setOffline(false);
  await sent(a.page);
  for (const made of [a, b]) await expect.poll(() => task(made.page, 'task-steel-1')).toBeUndefined();
  await openCore(a.page);
  await expect(core(a.page).getByText('1 older change was replaced by a newer one. A copy is kept on this device.')).toBeVisible();
  await closeCore(a.page);
  expected(a, OFFLINE);
});

test('5: a change still waiting is sent after a reload, and after closing the app', async () => {
  await go(a.page, '#/notes');
  await go(b.page, '#/notes');
  const before = (await readSync(a.page))!;

  await a.context.setOffline(true);
  await writeNote(a.page, 'Made up before a reload');
  await a.page.reload();
  await expect(note(a.page, 'Made up before a reload')).toBeVisible();
  // The record that says what waits is in the database, and is the same one after the reload.
  const kept = (await readSync(a.page))!;
  expect([kept.device, kept.outbox.length]).toEqual([before.device, 1]);
  await a.context.setOffline(false);
  await expect(note(b.page, 'Made up before a reload')).toBeVisible();
  await sent(a.page);

  await a.context.setOffline(true);
  await writeNote(a.page, 'Made up before closing offline');
  await a.page.close();
  await a.context.setOffline(false);
  watch(a, await a.context.newPage());
  await openApp(a.page, '/#/notes');
  await expect(note(b.page, 'Made up before closing offline')).toBeVisible();

  // Closed right after saving, with the connection on: whether it went before the page did or after the next opening.
  await sent(a.page);
  await writeNote(a.page, 'Made up and closed at once');
  await a.page.close();
  watch(a, await a.context.newPage());
  await openApp(a.page, '/#/notes');
  await expect(note(b.page, 'Made up and closed at once')).toBeVisible();
  await sent(a.page);
  expect((await notes(b.page)).filter((text) => text === 'Made up and closed at once')).toHaveLength(1);
  expected(a, OFFLINE);
});

test('6: a restore leaves the other device as it was, and turning sync on brings everything back', async () => {
  const others = await notes(b.page);
  const theirTasks = await tasks(b.page);
  await openCore(a.page);
  // A copy from before anything was written here: restoring it is the one way left to replace what a device holds.
  const copy = JSON.stringify({ version: SCHEMA_VERSION, data: createSeed(new Date()) });
  // A restore that cannot keep a copy of what is here changes nothing, sync included.
  await a.page.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (value: unknown, key?: IDBValidKey) {
      if (this.name !== 'asides') return add.call(this, value, key);
      IDBObjectStore.prototype.add = add;
      throw new DOMException('Full', 'QuotaExceededError');
    };
  });
  await core(a.page).getByLabel('Copy to restore').setInputFiles({ name: 'copy.json', mimeType: 'application/json', buffer: Buffer.from(copy) });
  await core(a.page).getByRole('button', { name: 'Restore this copy' }).click();
  await expect(core(a.page).getByText('A copy of what is here now could not be kept, so nothing was changed.', { exact: true })).toBeVisible();
  await expect(toggle(a.page)).toBeChecked();
  await core(a.page).getByLabel('Copy to restore').setInputFiles({ name: 'copy.json', mimeType: 'application/json', buffer: Buffer.from(copy) });
  await expect(core(a.page).getByText('Sync turns off on this device, and your other devices keep what they have.', { exact: false })).toBeVisible();
  await core(a.page).getByRole('button', { name: 'Restore this copy' }).click();
  await expect(core(a.page).getByText('Copy restored. Sync is off on this device.')).toBeVisible();
  await expect(row(a.page)).toContainText('Off on this device');
  await expect(toggle(a.page)).not.toBeChecked();
  expect(await readSync(a.page)).toBeNull();
  expect(await notes(a.page)).not.toContain('Made up on the first');

  // A change on the other side still goes to the shared copy, and nothing of the restore reaches it.
  await writeNote(b.page, 'Made up after the restore');
  await sent(b.page);
  expect((await notes(b.page)).sort()).toEqual([...others, 'Made up after the restore'].sort());
  expect(await tasks(b.page)).toEqual(theirTasks);

  await toggle(a.page).click();
  await expect(row(a.page)).toContainText(/Up to date, \d/);
  await expect.poll(async () => (await notes(a.page)).sort()).toEqual((await notes(b.page)).sort());
  const titles = (await tasks(a.page)).map((t) => t.title).sort();
  expect(titles).toEqual((await tasks(b.page)).map((t) => t.title).sort());
  expect(new Set(titles).size).toBe(titles.length);
  await closeCore(a.page);
});

test('6b: turned off, a device sends and gets nothing and keeps what it has; on again brings both up to date', async () => {
  const before = await notes(a.page);
  await openCore(a.page);
  await toggle(a.page).click();
  await expect(row(a.page)).toContainText('Off on this device');
  await expect.poll(() => live(a)).toBe(0);
  await a.page.reload();
  await expect(core(a.page)).toBeVisible();
  await expect(toggle(a.page)).not.toBeChecked();
  await closeCore(a.page);
  await go(a.page, '#/notes');
  await writeNote(a.page, 'Made up while turned off');
  await writeNote(b.page, 'Made up on the one still on');
  await sent(b.page);
  expect((await notes(a.page)).sort()).toEqual([...before, 'Made up while turned off'].sort());
  expect(await notes(b.page)).not.toContain('Made up while turned off');
  expect(bodies.some((body) => body.includes('Made up while turned off'))).toBe(false);

  await openCore(a.page);
  await toggle(a.page).click();
  await expect(row(a.page)).toContainText(/Up to date, \d/);
  await closeCore(a.page);
  await expect(note(a.page, 'Made up on the one still on')).toBeVisible();
  await expect.poll(() => notes(b.page)).toContain('Made up while turned off');
});

test('7: signed out, the row says so, saving still works and signing in sends it', async () => {
  await go(a.page, '#/notes');
  await expect.poll(() => live(a)).toBe(1);
  expect(await live(b)).toBe(1);
  await a.page.evaluate(() => { window.connections.codes.length = 0; });
  expect(await a.page.evaluate(async () => (await fetch('/api/session', { method: 'DELETE' })).status)).toBe(200);
  // The server closed this session's connection, and no other's.
  await expect.poll(() => a.page.evaluate(() => window.connections.codes)).toEqual([4001]);
  expect(await live(a)).toBe(0);
  expect(await live(b)).toBe(1);
  await openCore(a.page);
  await expect(row(a.page)).toContainText('Sign in to sync');
  await closeCore(a.page);
  await writeNote(a.page, 'Made up while signed out');
  await expect(note(a.page, 'Made up while signed out')).toBeVisible();
  expect((await readSync(a.page))!.outbox).toHaveLength(1);
  expect(await notes(b.page)).not.toContain('Made up while signed out');

  await a.context.addCookies(await signIn());
  await a.page.reload();
  await expect(note(b.page, 'Made up while signed out')).toBeVisible();
  await sent(a.page);
  expected(a, /status of 401/);
});

test('8: the addresses refuse who they should, are never cached and never answered by the service worker', async ({ playwright }) => {
  const nobody = await playwright.request.newContext({ baseURL: url });
  const Cookie = (await signIn()).map((c) => `${c.name}=${c.value}`).join('; ');
  const data = { device: 'looking-on', epoch: null, since: 0, version: 99 };
  const upgrade = { Connection: 'Upgrade', Upgrade: 'websocket' };
  const elsewhere = 'https://elsewhere.example';
  const post = (headers: Record<string, string>) => nobody.post('/api/sync', { headers, data });
  const socket = (headers: Record<string, string>) => nobody.get('/api/sync/live?device=looking-on', { headers });

  const answers = {
    'post, no session': [await post({ Origin: url }), 401],
    'post, a session header of its own': [await post({ Origin: url, 'X-Memoria-Session': 'made-up' }), 401],
    'post, another origin': [await post({ Origin: elsewhere, Cookie }), 403],
    'post, no origin': [await post({ Cookie }), 403],
    'post, signed in': [await post({ Origin: url, Cookie, 'X-Memoria-Session': 'made-up' }), 200],
    'live, no session': [await socket({ Origin: url, ...upgrade }), 401],
    'live, another origin': [await socket({ Origin: elsewhere, Cookie, ...upgrade }), 403],
    'live, no origin': [await socket({ Cookie, ...upgrade }), 403],
    'live, not a socket': [await socket({ Origin: url, Cookie }), 426],
  } as const;
  for (const [what, [answer, status]] of Object.entries(answers)) {
    expect(answer.status(), what).toBe(status);
    expect(answer.headers()['cache-control'], what).toBe('no-store');
    expect(answer.headers()['x-content-type-options'], what).toBe('nosniff');
  }
  await nobody.dispose();

  const fromWorker: boolean[] = [];
  b.page.on('response', (answer) => { if (new URL(answer.url()).pathname.startsWith('/api/sync')) fromWorker.push(answer.fromServiceWorker()); });
  await writeNote(b.page, 'Made up with a service worker in front');
  await sent(b.page);
  await b.page.evaluate(() => fetch('/api/sync/live?device=looking-on'));
  await expect.poll(() => fromWorker.length).toBeGreaterThan(1);
  expect(fromWorker).not.toContain(true);
  const cached = await b.page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (key) => (await (await caches.open(key)).keys()).map((r) => new URL(r.url).pathname)))).flat());
  expect(cached).toContain('/');
  expect(cached.filter((path) => path.startsWith('/api'))).toEqual([]);
  expected(b, /status of 426/);
});

test('9: no request of the whole run held anything that stays on a device', () => {
  const rows = bodies.flatMap((body) => (JSON.parse(body) as SyncRequest).push?.rows ?? []);
  expect(rows.length).toBeGreaterThan(100);
  expect(createSeed(new Date()).people.length).toBeGreaterThan(0);
  expect(rows.filter((r) => r.c === 'people')).toEqual([]);
  expect(rows.filter((r) => r.v !== null && isLocal(r.c, JSON.parse(r.v)))).toEqual([]);
});

test('9b: a kept copy is read, copied, dismissed and brought back', async () => {
  await openCore(a.page);
  const sheet = core(a.page);
  await sheet.getByRole('button', { name: /^Replaced copies/ }).click();
  const copies = sheet.locator('.core-hub-kept > li');
  await expect(copies.first()).toBeVisible();
  const before = await copies.count();
  const first = copies.first().getByRole('button').first();
  const name = (await first.textContent())!;
  await first.click();
  await a.context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await sheet.getByRole('button', { name: 'Copy text' }).click();
  await expect(sheet.getByText('Copied.')).toBeVisible();
  await sheet.getByRole('button', { name: 'Dismiss' }).click();
  await expect(copies).toHaveCount(before - 1);
  await sheet.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(copies).toHaveCount(before);
  // It is back in its old place.
  await expect(first).toHaveText(name);
  // A whole copy goes back through the restore that asks first.
  await sheet.getByRole('button', { name: /^This device before it first synced/ }).first().click();
  await sheet.getByRole('button', { name: 'Restore this copy…' }).click();
  await expect(sheet.getByText('Sync turns off on this device, and your other devices keep what they have.', { exact: false })).toBeVisible();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await closeCore(a.page);
});

test('10: Core with the sync row fits, is reachable by touch and passes WCAG 2.2 AA in both themes', async ({ browser }) => {
  const pc = await device(browser, { wide: true });
  for (const made of [a, pc]) {
    for (const theme of ['dark', 'light'] as const) {
      await made.page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
      await openCore(made.page);
      await core(made.page).getByText(theme === 'light' ? 'Light' : 'Dark', { exact: true }).click();
      await expect(made.page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(row(made.page)).toContainText(/Up to date, \d/);
      await toggle(made.page).scrollIntoViewIfNeeded();
      // The sheet has finished sliding in.
      await made.page.waitForTimeout(300);
      await checkNoOverflow(made.page);
      await checkTapTargets(made.page);
      await checkAccessibility(made.page);
      await made.page.screenshot({ path: `test-results/screens/sync-${made === pc ? 'desktop' : 'iphone'}-${theme}.png` });
      // The kept copies, open: the one made as this device first joined is always there.
      await core(made.page).getByRole('button', { name: /^Replaced copies/ }).click();
      await core(made.page).getByRole('button', { name: /^This device before it first synced/ }).first().click();
      await expect(core(made.page).getByRole('button', { name: 'Restore this copy…' })).toBeVisible();
      await checkNoOverflow(made.page);
      await checkTapTargets(made.page);
      await checkAccessibility(made.page);
      await made.page.screenshot({ path: `test-results/screens/replaced-${made === pc ? 'desktop' : 'iphone'}-${theme}.png` });
      await closeCore(made.page);
    }
  }
  await a.page.setViewportSize({ width: 320, height: 640 });
  await openCore(a.page);
  await toggle(a.page).scrollIntoViewIfNeeded();
  await a.page.waitForTimeout(300);
  await checkNoOverflow(a.page);
  await checkTapTargets(a.page);
});

test('10b: a record the server will not take is set aside in plain words, saved as a file and tried again', async () => {
  const words = 'a made up line the server will not take';
  // The case before this one leaves Core up.
  await closeCore(a.page);
  await a.page.setViewportSize({ width: 390, height: 844 });
  await a.context.route('**/api/sync', async (route) => {
    const body = JSON.parse(route.request().postData() ?? '{}') as SyncRequest;
    if (body.push?.rows.some((r) => r.c === 'notes' && r.v?.includes(words))) return route.fulfill({ status: 400, contentType: 'application/json', body: '{}' });
    return route.fallback();
  });
  await writeNote(a.page, words);
  await openCore(a.page);
  const held = core(a.page).locator('.core-hub-held').filter({ hasText: words.slice(0, 30) });
  await expect(held).toContainText('The server did not accept it. Tried 1 of 5.');
  await closeCore(a.page);
  // Each change brings a round, and each round tries the record once. The rest goes through.
  for (let round = 2; round <= 5; round += 1) {
    await writeNote(a.page, `another made up line ${round}`);
    await sent(a.page);
    await openCore(a.page);
    await expect(held).toContainText(round < 5 ? `Tried ${round} of 5.` : 'set aside. Everything else still syncs.');
    await closeCore(a.page);
  }
  await expect.poll(() => notes(b.page), { timeout: 15_000 }).toContain('another made up line 5');
  expect(await notes(b.page)).not.toContain(words);

  await openCore(a.page);
  for (const [width, height] of [[320, 640], [1440, 900], [390, 844]] as const) {
    await a.page.setViewportSize({ width, height });
    for (const theme of ['light', 'dark'] as const) {
      await core(a.page).getByText(theme === 'light' ? 'Light' : 'Dark', { exact: true }).click();
      await expect(a.page.locator('html')).toHaveAttribute('data-theme', theme);
      await held.scrollIntoViewIfNeeded();
      await a.page.waitForTimeout(300);
      await checkNoOverflow(a.page);
      await checkTapTargets(a.page);
      await checkAccessibility(a.page);
    }
  }
  await a.page.screenshot({ path: 'test-results/screens/set-aside-iphone.png' });
  const download = a.page.waitForEvent('download');
  await held.getByRole('button', { name: /^Save as a file/ }).click();
  expect(readFileSync(await (await download).path(), 'utf8')).toContain(words);
  await expect(core(a.page).getByText('Saved as a file.')).toBeVisible();

  await a.context.unroute('**/api/sync');
  await held.getByRole('button', { name: /^Try again/ }).click();
  await expect(held).toHaveCount(0);
  await closeCore(a.page);
  await expect.poll(() => notes(b.page), { timeout: 15_000 }).toContain(words);
  expected(a, /status of 400/);
});

test('11: a second device signs in by emailed code and gets the shared data, and the PC counts as ready', async ({ browser, playwright }) => {
  const request = await playwright.request.newContext({ baseURL: url });
  const headers = { Origin: url };
  const email = owner().username;
  // One code a minute from one network address, and the set-up asked for one.
  await expect.poll(async () => (await request.post('/api/email/code', { headers, data: { email, use: 'signin' } })).status(), { timeout: 70_000, intervals: [5000] }).toBe(200);
  const answer = await request.post('/api/session', { headers, data: { email, code: MOCK_CODE, device: { kind: 'phone', name: 'Test' } } });
  expect(answer.status(), await answer.text()).toBe(200);
  const cookies = cookiesOf(answer);
  await request.dispose();
  const phone = await device(browser, { cookies });
  await go(phone.page, '#/notes');
  await expect(note(phone.page, 'Made up with a service worker in front')).toBeVisible();
  const state = await phone.page.evaluate(async () => (await fetch('/api/account')).json() as Promise<{ pcReady: boolean; email: string }>);
  expect(state).toMatchObject({ pcReady: true, email });
});

test('12: a light card is one of the notes on a phone: listed, found, opened and drawn, and gone when the PC takes it back', async ({ browser, playwright }) => {
  const phone = await device(browser);
  await go(phone.page, '#/notes');
  await expect(note(phone.page, 'Made up with a service worker in front')).toBeVisible();
  const { code } = await phone.page.evaluate(async () => (await fetch('/api/hubs', { method: 'POST' })).json() as Promise<{ code: string }>);
  const hub = await playwright.request.newContext({ baseURL: url });
  const { token } = (await (await hub.post('/api/session', { headers: { 'X-Memoria-Client': 'hub' }, data: { pair: code, name: 'Made-up Brain' } })).json()) as { token: string };
  const headers = { Authorization: `Bearer ${token}`, 'X-Memoria-Client': 'hub' };
  const card = (n: number, title: string, more: object = {}) => ({ id: `card-made-${n}`, kind: 'chat', title, date: '2026-01-05', space: 'Made-up space', tags: ['madeup'], links: [], snippet: 'The first made-up words.', author: 'self', bytes: 182_044, ...more });
  const sentCards = await hub.post('/api/cards', { headers, data: { cards: [card(1, 'Made-up talk about beams', { links: ['card:card-made-2'] }), card(2, 'Made-up long file', { kind: 'file' }), card(3, 'Hidden', { private: true })], gone: [] } });
  expect(await sentCards.json()).toMatchObject({ taken: 2, refused: ['card-made-3'] });

  // Fetched once a screen wants them, a minute apart at most, so the app is opened anew.
  await phone.page.reload();
  await go(phone.page, '#/notes/pc');
  await expect(phone.page).toHaveURL(/#\/notes$/);
  await expect(note(phone.page, 'Made up with a service worker in front')).toBeVisible();
  await expect(phone.page.getByText('On your PC')).toHaveCount(0);
  await phone.page.getByRole('link', { name: /Made-up talk about beams/ }).click();
  await expect(phone.page.getByRole('heading', { name: 'Made-up talk about beams' })).toBeVisible();
  await expect(phone.page.getByText('The full text opens when your PC is back.')).toContainText('about 182 KB');
  for (const theme of ['light', 'dark'] as const) {
    await phone.page.evaluate((name) => { document.documentElement.dataset.theme = name; }, theme);
    await checkNoOverflow(phone.page);
    await checkTapTargets(phone.page);
    await checkAccessibility(phone.page);
    await phone.page.screenshot({ path: `test-results/screens/card-${theme}.png` });
  }
  await phone.page.getByRole('link', { name: 'Made-up long file', exact: true }).first().click();
  await expect(phone.page.getByRole('heading', { name: 'Made-up long file' })).toBeVisible();

  await phone.page.getByRole('button', { name: 'Search' }).click();
  const sheet = phone.page.getByRole('dialog', { name: 'Search' });
  await sheet.getByRole('searchbox').fill('beams');
  await sheet.getByRole('link', { name: /Made-up talk about beams/ }).click();
  await expect(phone.page.getByRole('heading', { name: 'Made-up talk about beams' })).toBeVisible();

  await go(phone.page, '#/mind');
  const dots = () => phone.page.locator('.mind-graph-canvas').evaluate((el) => (el as HTMLElement & { graph: { dots(): { id: string }[] } }).graph.dots().filter((d) => d.id.startsWith('card:')).length);
  await expect.poll(dots).toBe(2);
  await phone.page.getByLabel('Search Mind').fill('beams');
  await expect(phone.page.locator('.mind-results').getByRole('link', { name: /Made-up talk about beams/ })).toBeVisible();

  await phone.page.clock.install();
  await phone.page.reload();
  await go(phone.page, '#/notes');
  await expect(phone.page.getByRole('link', { name: /Made-up long file/ })).toBeVisible();
  await hub.post('/api/cards', { headers, data: { cards: [], gone: ['card-made-2'] } });
  // The screen stays open: it asks again by itself once the minute is over.
  // On a slow machine the first asking can come late, and the next minute is then counted from there.
  await expect(async () => {
    await phone.page.clock.runFor(62_000);
    await expect(phone.page.getByRole('link', { name: /Made-up long file/ })).toHaveCount(0, { timeout: 3000 });
  }).toPass({ timeout: 20_000 });
  await expect(phone.page.getByRole('link', { name: /Made-up talk about beams/ })).toBeVisible();
  await hub.dispose();
});

test('13: Mind is one place with the PC off and on, and whole notes open only while it is on, for who is signed in', async ({ browser }) => {
  // Thirty-odd pictures, in four looks each, on a machine without graphics.
  test.setTimeout(240_000);
  const phone = await device(browser);
  const pc = await pair(phone.page, url);
  const ask = (data: unknown) => phone.page.evaluate(async (body) => { const answer = await fetch('/api/pc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: answer.status, kept: answer.headers.get('Cache-Control') }; }, data);
  const map = madeUpMap();
  const sentMap = await pc.sendMap(map);
  expect(await sentMap.json()).toEqual({ topics: 28, links: map.links.length });
  expect((await pc.sendCards([CARD])).status).toBe(200);
  const look = async (name: string) => {
    for (const [width, height, size] of [[1280, 900, 'wide'], [390, 844, 'phone']] as const) {
      await phone.page.setViewportSize({ width, height });
      for (const theme of ['light', 'dark'] as const) {
        await phone.page.evaluate((to) => { document.documentElement.dataset.theme = to; }, theme);
        await checkNoOverflow(phone.page);
        await checkTapTargets(phone.page);
        await checkAccessibility(phone.page);
        await phone.page.screenshot({ path: `test-results/screens/one-${name}-${size}-${theme}.png`, fullPage: true });
      }
    }
  };
  const apart = () => expect(phone.page.getByText(/on your PC|only on your/i)).toHaveCount(0);

  // Off: what is saved here and every topic, on one map and in one list, and nothing says where each is kept.
  await phone.page.reload();
  await go(phone.page, '#/mind');
  const dots = () => phone.page.locator('.mind-graph-canvas').evaluate((el) => (el as HTMLElement & { graph: { dots(): { id: string }[] } }).graph.dots().map((d) => d.id.split(':')[0]!));
  await expect.poll(async () => [...new Set(await dots())]).toEqual(expect.arrayContaining(['note', 'topic', 'area', 'project', 'subject', 'card']));
  await apart();
  await look('mind-off');
  await phone.page.getByRole('link', { name: /Orchard plan 1.*pruning\.md, 1 h ago/ }).click();
  await expect(phone.page.getByText('Changed 1 h ago')).toBeVisible();
  await expect(phone.page.getByText('trees.csv')).toBeVisible();
  await phone.page.getByRole('link', { name: /^Orchard plan 1.*\bnote/ }).click();
  await expect(phone.page.getByText('Goes with')).toBeVisible();
  // Its light card, and then the one quiet line.
  await expect(phone.page.getByRole('link', { name: /Made-up talk about ladders/ })).toBeVisible();
  await look('topic-off');
  await apart();
  await phone.page.getByRole('link', { name: /Made-up talk about ladders/ }).click();
  await expect(phone.page.getByText('The full text opens when your PC is back.')).toBeVisible();
  await look('card-off');
  await go(phone.page, '#/mind/topic/area%3AOrchard');
  await expect(phone.page.getByText('39 more open when your PC is back.')).toBeVisible();
  // An address from before they were one.
  await go(phone.page, '#/mind/all/topic/area%3AOrchard');
  await expect(phone.page).toHaveURL(/#\/mind\/topic\/area/);
  await go(phone.page, '#/mind');
  await phone.page.getByLabel('Search Mind').fill('orchard plan');
  await expect(phone.page.locator('.mind-results').getByRole('link', { name: /^Orchard plan 1/ })).toBeVisible();
  await expect(phone.page.getByText('Full texts are searched too when your PC is back.')).toBeVisible();
  await look('search-off');
  expect((await ask({ do: 'notes', topic: '', from: 0 })).status).toBe(503);
  // Without a connection too.
  await phone.context.setOffline(true);
  await go(phone.page, '#/mind');
  await phone.page.reload();
  await expect(phone.page.getByRole('link', { name: /^Orchard plan 1/ }).first()).toBeVisible();
  await phone.context.setOffline(false);

  // On: whole notes open, each thing is there once, and nothing of them is kept by the phone.
  const line = (await pc.on())!;
  await phone.page.reload();
  await phone.page.getByRole('link', { name: /An agent is editing ladder\.md/ }).click();
  await expect(phone.page.getByText('An agent is editing ladder.md')).toBeVisible();
  await look('active-on');
  await go(phone.page, '#/mind');
  await phone.page.getByRole('link', { name: /All notes, newest first/ }).click();
  await expect(phone.page.getByRole('link', { name: /^Made-up note 1\b/ }).first()).toBeVisible();
  const sixtieth = phone.page.getByRole('link', { name: /Made-up note 60/ });
  await expect(async () => {
    if (!(await sixtieth.count())) await phone.page.getByRole('button', { name: 'Show more' }).click({ timeout: 2000 });
    await expect(sixtieth).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  await expect(phone.page.getByRole('link', { name: /Made-up talk about ladders/ })).toHaveCount(1);
  await expect(phone.page.getByRole('link', { name: /Made-up note 2\b/ })).toHaveCount(0);
  await expect(note(phone.page, 'Made up with a service worker in front')).toBeVisible();
  await look('notes-on');
  await phone.page.getByRole('link', { name: /Made-up talk about ladders/ }).click();
  await expect(phone.page.getByText(WORDS)).toBeVisible();
  await expect(phone.page.getByText('The full text opens')).toHaveCount(0);
  await go(phone.page, '#/mind/notes');
  await phone.page.getByRole('link', { name: /^Made-up note 1\b/ }).first().click();
  await expect(phone.page.getByText(WORDS)).toBeVisible();
  await look('note-on');
  await expect(phone.page.getByText('layer:x')).toHaveCount(0);
  await phone.page.getByRole('navigation', { name: 'Topics and tags' }).getByRole('link', { name: '#harvest' }).click();
  await expect(phone.page.getByRole('heading', { name: '#harvest' })).toBeVisible();
  await expect(phone.page.getByRole('link', { name: /Made-up note 50/ })).toBeVisible();
  const kept = await phone.page.evaluate(async () => {
    const all: unknown[] = [JSON.stringify(localStorage)];
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((resolve) => { const open = indexedDB.open(name!); open.onsuccess = () => resolve(open.result); });
      for (const list of db.objectStoreNames) all.push(await new Promise((resolve) => { const got = db.transaction(list).objectStore(list).getAll(); got.onsuccess = () => resolve(JSON.stringify(got.result)); }));
      db.close();
    }
    for (const name of await caches.keys()) for (const request of await (await caches.open(name)).keys()) all.push(request.url);
    return all.join('\n');
  });
  expect(kept).toContain('Orchard plan 1');
  expect(kept).not.toMatch(/ladder\.md|made-up words are only|Made-up note|\/api\/pc/);
  expect(await ask({ do: 'search', words: 'made up' })).toEqual({ status: 200, kept: 'no-store' });
  await go(phone.page, '#/mind');
  await phone.page.getByLabel('Search Mind').fill('made up');
  await expect(phone.page.locator('.mind-results').getByRole('link', { name: /Made-up note 7/ })).toBeVisible();
  await look('search-on');
  await phone.page.getByRole('button', { name: 'Search', exact: true }).first().click();
  const sheet = phone.page.getByRole('dialog', { name: 'Search' });
  await sheet.getByRole('searchbox').fill('made up');
  await expect(sheet.getByRole('link', { name: /Made-up note 7/ })).toBeVisible();
  await phone.page.keyboard.press('Escape');

  // Only the three questions, only from a device that is signed in, and the PC's own token asks nothing.
  const before = pc.asked.length;
  for (const bad of [{ do: 'erase' }, { do: 'read', id: '../made/up' }, { do: 'notes', topic: '', from: -1 }, null]) expect((await ask(bad)).status).toBe(400);
  const question = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"do":"notes","topic":"","from":0}' };
  expect((await fetch(`${url}/api/pc`, { ...question, headers: { ...question.headers, Origin: url } })).status).toBe(401);
  expect((await fetch(`${url}/api/pc`, { ...question, headers: { ...question.headers, ...pc.headers } })).status).toBe(401);
  expect((await fetch(`${url}/api/pc`, { headers: pc.headers })).status).toBe(401);
  expect((await phone.page.evaluate(async () => (await fetch('/api/map', { method: 'POST', body: '{"topics":[],"links":[]}' })).status))).toBe(403);
  expect(await phone.page.evaluate(() => new Promise((resolve) => { const line = new WebSocket('/api/hub/live'); line.onopen = () => resolve('open'); line.onerror = () => resolve('refused'); }))).toBe('refused');
  // Mind is still open and may ask its own live question; none of the refused ones came through.
  expect(pc.asked.slice(before).filter((one) => (one as { do?: string }).do !== 'active')).toEqual([]);

  // Off in the middle, and off for good once it is removed.
  line.close();
  await expect.poll(async () => (await ask({ do: 'notes', topic: '', from: 0 })).status).toBe(503);
  const again = (await pc.on())!;
  const closed = new Promise((resolve) => { again.onclose = ({ code }) => resolve(code); });
  await phone.page.evaluate((id) => fetch(`/api/hubs/${id}`, { method: 'DELETE' }), pc.id);
  expect(await closed).toBe(4001);
  expect(await pc.on()).toBeNull();
  // The map it sent goes with it.
  expect(await phone.page.evaluate(async () => ((await (await fetch('/api/map')).json()) as { topics: unknown[] }).topics)).toEqual([]);
  expect((await ask({ do: 'notes', topic: '', from: 0 })).status).toBe(503);
  expected(phone, /status of (400|403|503)|ERR_INTERNET_DISCONNECTED|WebSocket connection to/);
});
