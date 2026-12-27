// A voice note from the button to its words, with a real MediaRecorder, a made microphone and a made
// /api/transcribe. No test reaches a model.
import type { Page, Route } from '@playwright/test';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, openApp, readSaved, test } from './support';

async function check(page: Page) {
  await checkNoOverflow(page);
  await checkTapTargets(page);
  await checkAccessibility(page);
}

/** A real stream without a real microphone, counting what was asked for. */
const fakeMicrophone = () => {
  const spy = window as unknown as { micAsks: number; micStream?: MediaStream };
  spy.micAsks = 0;
  navigator.mediaDevices.getUserMedia = async () => {
    spy.micAsks += 1;
    const audio = new AudioContext();
    const out = audio.createMediaStreamDestination();
    const tone = audio.createOscillator();
    tone.connect(out);
    tone.start();
    await audio.resume();
    spy.micStream = out.stream;
    return out.stream;
  };
};
const micAsks = (page: Page) => page.evaluate(() => (window as unknown as { micAsks: number }).micAsks);
const released = (page: Page) => page.evaluate(() => (window as unknown as { micStream: MediaStream }).micStream.getTracks().every((t) => t.readyState === 'ended'));

/** Answers /api/transcribe with each reply in turn, the last one for good, and keeps what was sent. */
async function transcribes(page: Page, ...replies: ((route: Route) => unknown)[]) {
  const sent: { type: string; seconds: string; start: number[]; bytes: number }[] = [];
  await page.route('**/api/transcribe', async (route) => {
    const request = route.request();
    const body = request.postDataBuffer() ?? Buffer.alloc(0);
    sent.push({ type: request.headers()['content-type'] ?? '', seconds: request.headers()['x-audio-seconds'] ?? '', start: [...body.subarray(0, 4)], bytes: body.length });
    await (replies.length > 1 ? replies.shift()! : replies[0]!)(route);
  });
  return sent;
}
const words = (text: string) => (route: Route) => route.fulfill({ json: { text } });
const status = (code: number) => (route: Route) => route.fulfill({ status: code, json: { message: 'no' } });
/** A reply that waits to be let go. */
function held(text: string) {
  let go = () => {};
  const released = new Promise<void>((resolve) => { go = resolve; });
  return { reply: async (route: Route) => { await released; await route.fulfill({ json: { text } }).catch(() => undefined); }, go: () => go() };
}

/** The browser logs a refused request by itself; anything else still fails the test. */
function expectRefused(errors: string[], code: number) {
  expect(errors.filter((e) => !e.includes(`status of ${code}`))).toEqual([]);
  errors.length = 0;
}

const sheet = (page: Page) => page.getByRole('dialog', { name: 'Voice note' });
const player = (page: Page) => page.getByLabel('Your recording');
const said = (page: Page) => page.locator('.notes-voice [role="status"]');
const count = (page: Page) => page.evaluate(() => new Promise<number>((resolve) => {
  const open = indexedDB.open('memoria-recordings');
  open.onsuccess = () => {
    const all = open.result.transaction('recordings').objectStore('recordings').count();
    all.onsuccess = () => { open.result.close(); resolve(all.result); };
  };
}));
/** The note just recorded, as saved. */
const saved = async (page: Page) => (await readSaved(page, 'notes')).map((r) => r.v as { source: string; tags: string[]; blocks: { kind: string; by: string; text: string }[] }).filter((n) => n.source === 'voice' && !n.blocks[0]!.text);

/** Records what the app takes to be exactly a second: its clock is held, so a slow machine cannot make it two. */
async function record(page: Page) {
  await page.evaluate(() => {
    const at = Date.now();
    (window as unknown as { realNow: () => number }).realNow = Date.now;
    Date.now = () => at;
  });
  await sheet(page).getByRole('button', { name: 'Start recording' }).click();
  await expect(sheet(page).getByRole('status').first()).toHaveText('Recording.');
  // Real time passes, so there is sound to keep.
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    const at = Date.now() + 1000;
    Date.now = () => at;
  });
  await expect(sheet(page).getByRole('timer')).toHaveText('0:01');
  await sheet(page).getByRole('button', { name: 'Stop and save' }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(page).toHaveURL(/#\/notes\/note-/);
  await page.evaluate(() => { Date.now = (window as unknown as { realNow: () => number }).realNow; });
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(fakeMicrophone);
});

test('record and stop: it is saved, the words appear by themselves, and the recording plays', async ({ page }) => {
  const sent = await transcribes(page, words('Bili ng semento bukas #site'));
  await openApp(page, '/#/notes/voice');
  await expect(sheet(page)).toContainText('The sound goes to Cloudflare for that and is kept only on this device.');
  expect(await micAsks(page)).toBe(0);
  await record(page);
  expect(await released(page)).toBe(true);
  await expect(page.getByText('Note added.')).toBeVisible();

  const region = page.getByRole('region', { name: 'Words from your voice' });
  await expect(region).toContainText('Bili ng semento bukas #site');
  await expect(region).toContainText('Made by AI from your voice');
  // Read by the same rules as typed words.
  await expect(page.getByRole('list', { name: 'Tags, people and links' })).toContainText('#site');
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ seconds: '1', start: [0x1a, 0x45, 0xdf, 0xa3] });
  expect(sent[0]!.type).toMatch(/^audio\/webm/);
  expect(sent[0]!.bytes).toBeGreaterThan(100);

  await player(page).evaluate((audio: HTMLAudioElement) => audio.play());
  await expect.poll(() => player(page).evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeGreaterThan(0);
  await check(page);

  await page.reload();
  await expect(region).toContainText('Bili ng semento');
  await expect(player(page)).toBeVisible();
  await page.getByRole('link', { name: 'All notes' }).click();
  await expect(page.getByRole('link', { name: /Bili ng semento/ })).toContainText('Voice 0:01');
  expect(sent).toHaveLength(1);
});

test('a correction is the person’s own words, beside the machine’s', async ({ page }) => {
  await transcribes(page, words('Call the supplyer on Monday'));
  await openApp(page, '/#/notes/voice');
  await record(page);
  await expect(page.getByRole('region', { name: 'Words from your voice' })).toBeVisible();

  const correct = page.getByRole('button', { name: 'Correct the words' });
  await correct.click();
  const box = page.getByRole('textbox', { name: 'Corrected words' });
  await expect(box).toBeFocused();
  await expect(box).toHaveValue('Call the supplyer on Monday');
  await page.getByRole('button', { name: 'Save words' }).click();
  await expect(page.getByText('Change something first.')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(correct).toBeFocused();
  await correct.click();
  await box.fill('Call the supplier on Monday');
  // The other box on the page must not lie over the button.
  await expect(page.getByRole('button', { name: 'Save words' })).toBeInViewport({ ratio: 1 });
  expect(await page.getByRole('button', { name: 'Save words' }).evaluate((button) => {
    const { x, y, width, height } = button.getBoundingClientRect();
    return button.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  })).toBe(true);
  await check(page);
  await page.getByRole('button', { name: 'Save words' }).click();

  await expect(page.getByRole('region', { name: 'Captured words' })).toContainText('Call the supplier on Monday');
  await page.getByText('From your voice', { exact: true }).click();
  await expect(page.getByRole('region', { name: 'Words from your voice' })).toContainText('Call the supplyer on Monday');
  expect((await saved(page))[0]!.blocks.map((b) => [b.kind, b.by])).toEqual([['original', 'me'], ['derived', 'ai'], ['original', 'me']]);
});

test('while a slow answer is on its way the note can be written by hand, and both are kept', async ({ page }) => {
  const slow = held('what the machine heard');
  await transcribes(page, slow.reply);
  await openApp(page, '/#/notes/voice');
  await record(page);
  await expect(said(page)).toHaveText('Turning it into words.');
  await check(page);
  await page.getByRole('button', { name: 'Write it yourself' }).click();
  await page.getByRole('textbox', { name: 'What you said' }).fill('what I typed');
  await page.getByRole('button', { name: 'Save words' }).click();
  await expect(page.getByRole('region', { name: 'Captured words' })).toContainText('what I typed');
  slow.go();
  await expect(page.getByText('From your voice', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Captured words' })).toContainText('what I typed');
});

test('offline it waits, and sends itself once when the connection returns', async ({ page, context }) => {
  const sent = await transcribes(page, words('sent once I was back'));
  await openApp(page, '/#/notes/voice');
  // The app fetches its Add sheet a moment after opening; cutting the line under that would log an error of its own.
  await page.waitForFunction(() => performance.getEntriesByType('resource').some((e) => e.name.includes('AddSheet')));
  await context.setOffline(true);
  await record(page);
  await expect(said(page)).toHaveText('Waiting until you are online.');
  await expect(page.getByRole('region', { name: 'Recording' })).toContainText(/You · .*Voice 0:01.*Waiting for words/s);
  await expect(player(page)).toBeVisible();
  await check(page);
  expect(sent).toHaveLength(0);
  await context.setOffline(false);
  await expect(page.getByRole('region', { name: 'Words from your voice' })).toContainText('sent once I was back');
  expect(sent).toHaveLength(1);
});

test('a reload while it waits sends it again, and the words come once', async ({ page }) => {
  const never = held('too late');
  const sent = await transcribes(page, never.reply, words('after the reload'));
  await openApp(page, '/#/notes/voice');
  await record(page);
  await expect(said(page)).toHaveText('Turning it into words.');
  await page.reload();
  const region = page.getByRole('region', { name: 'Words from your voice' });
  await expect(region).toContainText('after the reload');
  never.go();
  await page.reload();
  await expect(region).toContainText('after the reload');
  expect(sent).toHaveLength(2);
  expect((await saved(page))[0]!.blocks.filter((b) => b.kind === 'derived')).toHaveLength(1);
});

test('past the day’s limit it says so and keeps the recording', async ({ page, errors }) => {
  const sent = await transcribes(page, status(429), words('the next day'));
  await openApp(page, '/#/notes/voice');
  await record(page);
  await expect(said(page)).toHaveText('Voice notes are full for today. The recording is kept here.');
  await expect(player(page)).toBeVisible();
  await check(page);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('region', { name: 'Words from your voice' })).toContainText('the next day');
  expect(sent).toHaveLength(2);
  expectRefused(errors, 429);
});

for (const [name, code, line] of [
  ['signed out', 401, 'Waiting until you sign in.'],
  ['voice to words off', 501, 'Voice to words is off. The recording is kept here.'],
  ['busy', 503, 'Voice to words is busy. The recording is kept here.'],
  ['a model that could not read it', 502, 'It could not be turned into words. The recording is kept here.'],
] as const) {
  test(`${name}: the note stays, and says why it has no words`, async ({ page, errors }) => {
    await transcribes(page, status(code));
    await openApp(page, '/#/notes/voice');
    await record(page);
    await expect(said(page)).toHaveText(line);
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(player(page)).toBeVisible();
    await check(page);
    expectRefused(errors, code);
  });
}

test('silence gets no words, and is not sent again by itself', async ({ page }) => {
  const sent = await transcribes(page, words(''));
  await openApp(page, '/#/notes/voice');
  await record(page);
  await expect(said(page)).toHaveText('Nothing was heard.');
  await check(page);
  await page.reload();
  await expect(said(page)).toHaveText('Nothing was heard.');
  await page.getByRole('link', { name: 'All notes' }).click();
  await expect(page.getByRole('link', { name: /Nothing was heard/ })).toContainText('Voice 0:01');
  expect(sent).toHaveLength(1);
  expect((await saved(page))[0]!.blocks).toHaveLength(1);
});

test('a discarded recording saves nothing, sends nothing and lets the microphone go', async ({ page }) => {
  const sent = await transcribes(page, words('never'));
  await openApp(page, '/#/notes');
  const hero = page.locator('.notes-hero');
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  const start = sheet(page).getByRole('button', { name: 'Start recording' });
  await start.click();
  await expect(sheet(page).getByRole('timer')).toHaveText('0:01');
  await check(page);
  await sheet(page).getByRole('button', { name: 'Discard recording' }).click();
  await expect(sheet(page).getByRole('status').first()).toHaveText('Ready to record.');
  await expect(start).toBeFocused();
  expect(await released(page)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  await expect(sheet(page).getByRole('status').first()).toHaveText('Ready to record.');
  await expect(hero).toContainText('10 notes');
  expect(await count(page)).toBe(0);
  expect(sent).toHaveLength(0);
});

/** Drags the sheet down by its title until it goes. */
async function swipeAway(page: Page) {
  // The entrance has to finish before a drag counts.
  await page.waitForTimeout(600);
  const title = (await sheet(page).getByRole('heading', { name: 'Voice note' }).boundingBox())!;
  const [x, y] = [title.x + title.width / 2, title.y + title.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 500, { steps: 8 });
  await page.mouse.up();
}

const WAYS: [string, (page: Page) => Promise<unknown>][] = [
  ['the X', (page) => sheet(page).getByRole('button', { name: 'Close' }).click()],
  ['a swipe', swipeAway],
  ['Escape', (page) => page.keyboard.press('Escape')],
  ['a tap outside', (page) => page.mouse.click(20, 20)],
  ['Back', (page) => page.goBack()],
];

for (const [way, closeIt] of WAYS) {
  test(`closing with ${way} keeps the recording as unsaved, also over a reload`, async ({ page }) => {
    const sent = await transcribes(page, words('kept after all'));
    // From another screen, so that Back leaves the sheet and the notes altogether.
    await openApp(page, '/#/pulse');
    await page.evaluate(() => { location.hash = '#/notes/voice'; });
    const start = sheet(page).getByRole('button', { name: 'Start recording' });
    await start.click();
    await expect(sheet(page).getByRole('timer')).toHaveText('0:01');
    await closeIt(page);
    await expect(sheet(page)).toBeHidden();
    await expect.poll(() => released(page)).toBe(true);
    await expect.poll(() => count(page)).toBe(1);
    expect(sent).toHaveLength(0);

    await page.reload();
    await page.evaluate(() => { location.hash = '#/notes/voice'; });
    await expect(sheet(page).getByRole('status').first()).toHaveText('Not saved yet.');
    await expect(player(page)).toBeVisible();
    // Only one at a time: there is nothing to start until this one is saved or discarded.
    await expect(start).toHaveCount(0);
    const save = sheet(page).getByRole('button', { name: 'Save recording' });
    await expect(save).toBeFocused();
    expect(await micAsks(page)).toBe(0);
    await page.waitForTimeout(600);
    await check(page);

    // Closed the same way again before it is saved, it is still there, with both choices.
    await closeIt(page);
    await expect(sheet(page)).toBeHidden();
    await page.reload();
    await page.evaluate(() => { location.hash = '#/notes/voice'; });
    await expect(sheet(page).getByRole('status').first()).toHaveText('Not saved yet.');
    await expect(sheet(page).getByRole('button', { name: 'Discard recording' })).toBeVisible();
    expect(await count(page)).toBe(1);
    expect(sent).toHaveLength(0);

    await save.click();
    await expect(page).toHaveURL(/#\/notes\/note-/);
    await expect(page.getByRole('region', { name: 'Words from your voice' })).toContainText('kept after all');
    expect(sent).toHaveLength(1);
    expect(sent[0]!.bytes).toBeGreaterThan(100);
    expect(await saved(page)).toHaveLength(1);
    await expect.poll(() => count(page)).toBe(1);
  });
}

test('only Discard throws an unsaved recording away', async ({ page }) => {
  const sent = await transcribes(page, words('never'));
  await openApp(page, '/#/notes/voice');
  const start = sheet(page).getByRole('button', { name: 'Start recording' });
  await start.click();
  await expect(sheet(page).getByRole('timer')).toHaveText('0:01');
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  const record = page.getByRole('button', { name: 'Record', exact: true });
  // Opening and closing again, and choosing to write instead, leave it where it is.
  await record.click();
  await sheet(page).getByRole('button', { name: 'Write or dictate instead' }).click();
  await expect(page.getByRole('dialog', { name: 'New note' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await record.click();
  await expect(sheet(page).getByRole('status').first()).toHaveText('Not saved yet.');

  await sheet(page).getByRole('button', { name: 'Discard recording' }).click();
  await expect(sheet(page).getByRole('status').first()).toHaveText('Ready to record.');
  await expect(start).toBeFocused();
  await expect.poll(() => count(page)).toBe(0);
  await page.reload();
  await record.click();
  await expect(sheet(page).getByRole('status').first()).toHaveText('Ready to record.');
  await expect(page.locator('.notes-hero')).toContainText('10 notes');
  expect(sent).toHaveLength(0);
});

test('a device that will not keep the note’s copy of a recording keeps the unsaved one', async ({ page }) => {
  await transcribes(page, words('still here'));
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value: { noteId?: string }, key?: IDBValidKey) {
      if (this.name === 'recordings' && value.noteId !== 'unsaved') throw new DOMException('No room.', 'QuotaExceededError');
      return put.call(this, value, key);
    };
  });
  await openApp(page, '/#/notes/voice');
  await record(page);
  // Held in memory for the note until the app closes, and still on the device as unsaved.
  await expect(page.getByRole('region', { name: 'Words from your voice' })).toContainText('still here');
  await expect(player(page)).toBeVisible();
  await page.reload();
  await page.evaluate(() => { location.hash = '#/notes/voice'; });
  await expect(sheet(page).getByRole('status').first()).toHaveText('Not saved yet.');
  await expect(player(page)).toBeVisible();
  expect(await count(page)).toBe(1);
});

test('Undo takes the note and its recording away, and a reset takes every recording', async ({ page }) => {
  await transcribes(page, words('gone in a moment'));
  await openApp(page, '/#/notes/voice');
  await record(page);
  await expect(page.getByRole('region', { name: 'Words from your voice' })).toBeVisible();
  expect(await count(page)).toBe(1);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page).toHaveURL(/#\/notes$/);
  await expect(page.locator('.notes-hero')).toContainText('10 notes');
  await expect.poll(() => count(page)).toBe(0);

  await page.getByRole('button', { name: 'Record', exact: true }).click();
  await record(page);
  await expect.poll(() => count(page)).toBe(1);
  await page.goto('/#/?core');
  const core = page.getByRole('dialog');
  await core.getByRole('button', { name: 'Reset sample data' }).click();
  await core.getByRole('button', { name: 'Delete and reset' }).click();
  await expect(core.getByText('Sample data restored.')).toBeVisible();
  await expect.poll(() => count(page)).toBe(0);
});

test('pictures of every state, light and dark', async ({ page, context, errors }, info) => {
  test.skip(info.project.name === 'ipad', 'Pictures are taken at the phone and desktop sizes.');
  test.setTimeout(120_000);
  const { width, height } = page.viewportSize()!;
  const slow = held('Bili ng semento bukas, then call the supplier about the price sheet.');
  let next: (route: Route) => unknown = slow.reply;
  await transcribes(page, (route) => next(route));
  const shot = async (name: string) => {
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await page.waitForTimeout(500);
      await page.screenshot({ path: `test-results/voice/${name}-${width}x${height}-${scheme}.png` });
    }
  };

  await openApp(page, '/#/notes/voice');
  await shot('01-sheet-ready');
  await sheet(page).getByRole('button', { name: 'Start recording' }).click();
  await expect(sheet(page).getByRole('timer')).toHaveText('0:01');
  await shot('02-sheet-recording');
  await sheet(page).getByRole('button', { name: 'Stop and save' }).click();
  await expect(said(page)).toHaveText('Turning it into words.');
  await shot('03-turning-into-words');
  slow.go();
  await expect(page.getByRole('region', { name: 'Words from your voice' })).toBeVisible();
  await shot('04-words-arrived');
  await page.getByRole('button', { name: 'Correct the words' }).click();
  await shot('05-correcting');

  for (const [name, reply, line] of [
    ['06-offline', undefined, 'Waiting until you are online.'],
    ['07-full-today', status(429), 'Voice notes are full for today. The recording is kept here.'],
    ['08-signed-out', status(401), 'Waiting until you sign in.'],
    ['09-busy', status(503), 'Voice to words is busy. The recording is kept here.'],
    ['10-failed', status(502), 'It could not be turned into words. The recording is kept here.'],
    ['11-nothing-heard', words(''), 'Nothing was heard.'],
  ] as const) {
    // A fresh page, so that nothing kept from the last state is sent along.
    await page.goto('/#/notes');
    await page.evaluate(() => new Promise((resolve) => { indexedDB.deleteDatabase('memoria-recordings').onsuccess = resolve; }));
    await page.reload();
    if (reply) next = reply;
    await page.getByRole('button', { name: 'Record', exact: true }).click();
    if (!reply) await context.setOffline(true);
    await record(page);
    await expect(said(page)).toHaveText(line);
    await shot(name);
    if (!reply) {
      next = words('back again');
      await context.setOffline(false);
      await expect(page.getByRole('region', { name: 'Words from your voice' })).toBeVisible();
    }
  }
  await page.goto('/#/notes');
  await shot('12-list');
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  await sheet(page).getByRole('button', { name: 'Start recording' }).click();
  await expect(sheet(page).getByRole('timer')).toHaveText('0:01');
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  await expect(sheet(page).getByRole('status').first()).toHaveText('Not saved yet.');
  await shot('13-unsaved');
  errors.length = 0;
});
