// The PC's status in Core, with the route faked in every state. All names and numbers are made up.
import type { Page } from '@playwright/test';
import type { Incident, TelemetryView } from '../../src/core/telemetry-types';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, openApp, test } from './support';

// A service worker would fetch past the fake route. The notification test stands in its own registration.
test.use({ serviceWorkers: 'block' });

const NONE: TelemetryView = { reported: false, received_at: null, age_ms: null, pc_online: false, overall: null, snapshot: null, incidents: [] };

function live(change: { online?: boolean; bridge?: 'up' | 'down'; incidents?: Incident[] } = {}): TelemetryView {
  const { online = true, bridge = online ? 'up' : 'down', incidents = [] } = change;
  const at = new Date(Date.now() - (online ? 120_000 : 600_000)).toISOString();
  const endpoint = { status: bridge, local_ok: true, tunnel_ok: true, latency_ms: 42, restarts_24h: 1, last_ok_at: at } as const;
  const overall = online && bridge === 'up' ? 'healthy' : 'outage';
  return {
    reported: true, received_at: at, age_ms: Date.now() - Date.parse(at), pc_online: online, overall, incidents,
    snapshot: {
      schema_version: '1.0.0', node: 'pc-1', reported_at: at, overall, incidents: [],
      services: {
        bridge: endpoint,
        router: { ...endpoint, status: online ? 'degraded' : 'down' },
        cortex: { status: 'up', chains_valid: true, engrams_total: 1200, engrams_kept: 1100, engrams_saved: 1150, reading_off: false, writing_off: false, last_verified_at: at },
        ingest: { status: 'up', last_run_at: at, last_exit_code: 0, files_tracked: 2345, subagents_tracked: 67, accuracy_ok: true, parse_errors_24h: 0, by_source: { 'source-a': 2345 } },
      },
    },
  };
}

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const incidents = (): Incident[] => [
  { id: 'pc-1', service: 'pc', severity: 'critical', state: 'open', message: 'PC has stopped reporting', started_at: ago(10), resolved_at: null },
  ...Array.from({ length: 12 }, (_, i): Incident => ({ id: `bridge-${i}`, service: 'bridge', severity: 'critical', state: 'recovered', message: 'PC Bridge is down', started_at: ago(100 + i * 60), resolved_at: ago(95 + i * 60) })),
];

/** Answers the route with whatever `now` holds, and counts how often it was asked. */
async function fake(page: Page, now: { view?: TelemetryView; status?: number }) {
  const asked = { count: 0 };
  await page.route('**/api/telemetry', (route) => {
    asked.count += 1;
    return route.fulfill({ status: now.status ?? 200, contentType: 'application/json', body: JSON.stringify(now.view ?? { message: 'no' }) });
  });
  return asked;
}

async function openCore(page: Page) {
  await openApp(page, '/#/?core');
  const sheet = page.getByRole('dialog', { name: 'Core' });
  await expect(sheet).toBeVisible();
  return sheet;
}

/** What the app does on coming back to it: asks at once. */
const comeBack = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('focus')));

test('a PC that never reported is one calm line and no outage', async ({ page }) => {
  await fake(page, { view: NONE });
  const sheet = await openCore(page);
  await expect(sheet.getByText('Your PC has not reported yet. Its status shows here once it does.')).toBeVisible();
  await expect(sheet.getByText('Outage', { exact: true })).toHaveCount(0);
  await expect(sheet.getByRole('heading', { name: 'Incidents' })).toHaveCount(0);
  // No sample number and no zero stands in for it.
  await expect(sheet.getByText('Requests today')).toHaveCount(0);
  await expect(sheet.getByText('PC Bridge', { exact: true })).toHaveCount(0);
});

test('live rows, then an outage with its incidents, then this device offline', async ({ page, context }) => {
  const now = { view: live() };
  await fake(page, now);
  const sheet = await openCore(page);
  for (const name of ['PC Bridge', 'Skill Router', 'Memory Ledger', 'Session Sync']) await expect(sheet.getByText(name, { exact: true })).toBeVisible();
  await expect(sheet.getByText('pc-1, last seen 2 min ago')).toBeVisible();
  await expect(sheet.getByText('42 ms, 1 restart in 24 h').first()).toBeVisible();
  await expect(sheet.getByText('2,345 sessions and 67 subagents saved')).toBeVisible();
  await expect(sheet.getByText('Checks out')).toBeVisible();
  await expect(sheet.getByText('Degraded')).toBeVisible();
  await expect(sheet.getByText('No incidents recorded')).toBeVisible();
  await expect(sheet.getByText('Outage', { exact: true })).toHaveCount(0);

  now.view = live({ bridge: 'down' });
  await comeBack(page);
  await expect(sheet.getByText('The PC Bridge is down.')).toBeVisible();

  now.view = live({ online: false, incidents: incidents() });
  await comeBack(page);
  await expect(sheet.getByText('Your PC has stopped reporting.')).toBeVisible();
  await expect(sheet.getByText('Not reporting')).toBeVisible();
  await expect(sheet.getByText('Not known')).toHaveCount(2);
  await expect(sheet.getByText('PC, 10 min ago, open for 10 min')).toBeVisible();
  await expect(sheet.getByText('lasted 5 min', { exact: false })).toHaveCount(9);

  now.view = live({ incidents: [{ id: 'one', service: 'cortex', severity: 'warning', state: 'recovered', message: 'Verification was slow', started_at: ago(10), resolved_at: null }] });
  await comeBack(page);
  await expect(sheet.getByText('Memory Ledger, 10 min ago, length not known')).toBeVisible();

  now.view = live();
  await comeBack(page);
  await expect(sheet.getByText('Outage', { exact: true })).toHaveCount(0);
  await context.setOffline(true);
  await expect(sheet.getByText('This device is offline, so this may be old. It says nothing about your PC.')).toBeVisible();
  await expect(sheet.getByText('Online', { exact: true })).toBeVisible();
  await expect(sheet.getByText('Outage', { exact: true })).toHaveCount(0);
  await context.setOffline(false);
  await expect(sheet.getByText('This device is offline', { exact: false })).toHaveCount(0);
});

test('it rests while hidden, stops on a sign-out, and is quiet where the route is not there', async ({ page, errors }) => {
  const now: { view?: TelemetryView; status?: number } = { view: live() };
  const asked = await fake(page, now);
  const sheet = await openCore(page);
  await expect(sheet.getByText('PC Bridge', { exact: true })).toBeVisible();

  const visibility = (state: string) => page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
  await visibility('hidden');
  const before = asked.count;
  await comeBack(page);
  await page.waitForTimeout(500);
  expect(asked.count).toBe(before);
  await visibility('visible');
  await expect.poll(() => asked.count).toBe(before + 1);

  now.status = 503;
  // Pressed again while the last answer is still on its way, as a focus then asks nothing: never two at once.
  await expect(async () => {
    await comeBack(page);
    await expect(sheet.getByText('Memoria could not be reached, so this may be old. Trying again.')).toBeVisible({ timeout: 500 });
  }).toPass();

  now.status = 401;
  await comeBack(page);
  await expect(sheet.getByText('Sign in to see your PC.')).toBeVisible();
  const stopped = asked.count;
  await comeBack(page);
  await page.waitForTimeout(500);
  expect(asked.count).toBe(stopped);

  now.status = 404;
  await page.reload();
  await expect(sheet.getByRole('heading', { name: 'Given to Agents' })).toBeVisible();
  await expect(sheet.getByRole('heading', { name: 'Your PC' })).toHaveCount(0);
  // The browser's own note of each refused answer, which these three were meant to be.
  errors.splice(0, errors.length, ...errors.filter((text) => !/status of (401|404|503)/.test(text)));
});

/** Stands in for the browser's notifications and the service worker's registration. */
async function notifications(page: Page, answer: NotificationPermission) {
  await page.addInitScript((given) => {
    const shown: string[] = [];
    const stub = { permission: localStorage.getItem('test:permission') ?? 'default', requestPermission: async () => { stub.permission = given; localStorage.setItem('test:permission', given); return given; } };
    Object.assign(window, { shown });
    Object.defineProperty(window, 'Notification', { configurable: true, value: stub });
    Object.defineProperty(navigator.serviceWorker, 'getRegistration', { value: async () => ({ showNotification: async (title: string) => void shown.push(title) }) });
  }, answer);
}
const shown = (page: Page) => page.evaluate(() => (window as unknown as { shown: string[] }).shown);

test('the alert is off until asked for, and fires once for each disconnect, after Core is closed too', async ({ page }) => {
  await notifications(page, 'granted');
  const now = { view: live() };
  const asked = await fake(page, now);
  const sheet = await openCore(page);
  const alert = sheet.getByRole('switch', { name: 'Alert me when PC Bridge disconnects' });
  await expect(alert).not.toBeChecked();
  expect(await page.evaluate(() => (window.Notification as unknown as { permission: string }).permission)).toBe('default');
  await alert.click();
  await expect(alert).toBeChecked();

  const answered = async (view: TelemetryView) => {
    now.view = view;
    const before = asked.count;
    await comeBack(page);
    await expect.poll(() => asked.count).toBeGreaterThan(before);
    await page.waitForTimeout(200);
  };
  await answered(live({ bridge: 'down' }));
  await answered(live({ online: false }));
  expect(await shown(page)).toEqual(['PC Bridge disconnected']);

  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await answered(live());
  await answered(live({ online: false }));
  expect(await shown(page)).toHaveLength(2);

  // Kept on this device.
  await page.goto('/#/?core');
  await page.reload();
  await expect(alert).toBeChecked();
  await alert.click();
  await expect(alert).not.toBeChecked();
});

test('refused permission says so and stays off', async ({ page }) => {
  await notifications(page, 'denied');
  await fake(page, { view: live() });
  const sheet = await openCore(page);
  const alert = sheet.getByRole('switch', { name: 'Alert me when PC Bridge disconnects' });
  await alert.click();
  await expect(sheet.getByText('Notifications are not allowed for Memoria, so the alert stays off.', { exact: false })).toBeVisible();
  await expect(alert).not.toBeChecked();
});

for (const theme of ['dark', 'light'] as const) {
  test(`the outage fits at 320 px, is reachable by touch and passes WCAG 2.2 AA (${theme})`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
    await fake(page, { view: live({ online: false, incidents: incidents() }) });
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const sheet = await openCore(page);
      await expect(sheet.getByText('Your PC has stopped reporting.')).toBeVisible();
      await page.waitForTimeout(300);
      await checkNoOverflow(page);
      await checkTapTargets(page);
      await checkAccessibility(page);
      await sheet.getByText('Your PC has stopped reporting.').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `test-results/screens/${info.project.name}-${theme}-${width}-telemetry.png` });
      await sheet.getByRole('heading', { name: 'Your PC', exact: true }).evaluate((el) => el.scrollIntoView({ block: 'start' }));
      await page.screenshot({ path: `test-results/screens/${info.project.name}-${theme}-${width}-telemetry-rows.png` });
      await sheet.getByRole('heading', { name: 'Incidents' }).scrollIntoViewIfNeeded();
      await checkNoOverflow(page);
      await page.screenshot({ path: `test-results/screens/${info.project.name}-${theme}-${width}-telemetry-incidents.png` });
    }
  });
}
