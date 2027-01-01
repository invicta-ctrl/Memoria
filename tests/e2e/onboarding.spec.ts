// Every screen and every failure of the sign-in and setup journey, at the three sizes. The account is a stand-in that
// keeps to src/core/account-api.ts, so each answer can be chosen. account.spec.ts walks the journey on the real Worker.
import type { Locator, Page, Route } from '@playwright/test';
import { MOCK_CODE, type AccountState } from '../../src/core/account-api';
import { checkAccessibility, checkNoOverflow, checkTapTargets, expect, homeHeading, test } from './support';

test.use({ serviceWorkers: 'block' });

const PASSPHRASE = 'made up words for a test';
const ADDRESS = 'sam@example.com';
/** A made-up link code, as the PC shows it. */
const LINK = 'K7MQ2XHD9PRT';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

interface Reply { status?: number; json: unknown; headers?: Record<string, string> }
interface Fake {
  state: AccountState;
  calls: { route: string; body: Record<string, unknown> }[];
  /** Answers that take the place of the usual ones, by "POST /api/email/code". */
  answers: Record<string, Reply | undefined>;
  profile: { profile: unknown; confirmed: boolean };
  /** Rounds of sync that were tried. Each is refused, so no test writes to the server the screens share. */
  syncs: number;
}

async function serve(page: Page, state: Partial<AccountState> = {}): Promise<Fake> {
  const fake: Fake = {
    state: { setUp: false, signedIn: false, salt: null, username: null, email: null, pcReady: false, emailOn: true, ...state },
    calls: [],
    answers: {},
    profile: { profile: null, confirmed: false },
    syncs: 0,
  };
  await page.route(/\/api\/sync/, async (handled: Route) => {
    fake.syncs += 1;
    await handled.fulfill({ status: 503, json: { message: 'Not now.' } });
  });
  const enter = () => Object.assign(fake.state, { setUp: true, signedIn: true, salt: 'AAAAAAAAAAAAAAAAAAAAAA' });
  if (fake.state.setUp) fake.state.salt = 'AAAAAAAAAAAAAAAAAAAAAA';
  const usual = (route: string, body: Record<string, unknown>): Reply => {
    const wrong = { status: 401, json: { message: 'That code is wrong, too old or already used.' } };
    switch (route) {
      case 'GET /api/account': return { json: fake.state };
      case 'HEAD /api/session': return { json: {} };
      case 'POST /api/email/code': return { json: { state: 'SENT', again: 60 } };
      case 'POST /api/email/verify': return body.code === MOCK_CODE ? { json: { ticket: 'made-up-ticket' } } : wrong;
      case 'POST /api/account': enter(); return { json: { recovery: 'ABCD-EFGH-JKLM-NPQR-STUV' } };
      case 'POST /api/session': if ((body.code && body.code !== MOCK_CODE) || (body.link && String(body.link).replace(/-/g, '').toUpperCase() !== LINK)) return wrong; enter(); return { json: {} };
      case 'POST /api/recover': if (body.email && body.code !== MOCK_CODE) return wrong; enter(); return { json: { recovery: 'WXYZ-2345-6789-ABCD-EFGH' } };
      case 'PUT /api/email': {
        if (body.code !== MOCK_CODE || !body.key) return { status: 401, json: { message: 'The code or the passphrase is not right.' } };
        const told = !!fake.state.email && fake.state.email !== body.email;
        fake.state.email = String(body.email);
        return { json: { told } };
      }
      case 'GET /api/profile': return { json: fake.profile };
      case 'PUT /api/profile': fake.profile = body as unknown as Fake['profile']; return { json: {} };
      default: return { status: 404, json: { message: 'There is nothing here.' } };
    }
  };
  await page.route(/\/api\/(account|session|email|recover|profile)/, async (handled: Route) => {
    const request = handled.request();
    const route = `${request.method()} ${new URL(request.url()).pathname}`;
    const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
    if (request.method() !== 'GET') fake.calls.push({ route, body });
    const reply = fake.answers[route] ?? usual(route, body);
    await handled.fulfill({ status: reply.status ?? 200, headers: reply.headers, json: reply.json });
  });
  return fake;
}

const title = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name });
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
/** Signing in loads the app anew, which takes as long as the connection does: its screen is waited for, not timed. */
const arrived = (screen: Locator) => screen.waitFor();
/** Refused and failed requests are logged by the browser; the ones asked for here are expected. */
const forget = (errors: string[]) => errors.splice(0, errors.length, ...errors.filter((e) => !/Failed to load resource/.test(e)));

/** A picture in each theme, and the checks of the design floor. */
async function look(page: Page, name: string) {
  const { width, height } = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 640 });
  await checkNoOverflow(page);
  await page.setViewportSize({ width, height });
  await checkNoOverflow(page);
  await checkTapTargets(page);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await checkAccessibility(page);
    await page.screenshot({ path: `test-results/pictures/onboarding/${test.info().project.name}-${scheme}-${name}.png`, animations: 'disabled' });
  }
}

test('a new account with an email address: welcome, email, code, passphrase, profile, linked, app', async ({ page, errors }) => {
  test.setTimeout(180_000);
  const fake = await serve(page);
  await page.goto('/signin');
  await expect(title(page, 'Welcome to Memoria')).toBeFocused();
  await expect(page.getByRole('progressbar')).toHaveCount(1);
  await expect(page.locator('svg.constellation')).toHaveAttribute('aria-hidden', 'true');
  await look(page, '01-welcome');
  await press(page, 'Get Started');

  await expect(title(page, 'What is your email?')).toBeFocused();
  await page.getByLabel('Email').fill('not an address');
  await page.getByLabel('Email').press('Enter');
  await expect(page.getByRole('alert').filter({ hasText: 'Check the email address.' })).toBeVisible();
  await look(page, '02-email');
  await page.getByLabel('Email').fill(' SAM@example.com ');
  await page.getByLabel('Email').press('Enter');

  await expect(title(page, 'Check your email')).toBeFocused();
  const code = page.getByLabel('6-digit code');
  await expect(code).toHaveAttribute('autocomplete', 'one-time-code');
  await expect(code).toHaveAttribute('inputmode', 'numeric');
  await expect(page.getByRole('button', { name: /^Send again in \d+ s$/ })).toBeDisabled();
  await code.fill('111111');
  await press(page, 'Continue');
  await expect(page.getByRole('alert').filter({ hasText: 'wrong, too old or already used' })).toBeVisible();
  await look(page, '03-code');
  // Pasted with a space, as some emails show it.
  await code.fill('424 242');
  await expect(code).toHaveValue(MOCK_CODE);
  // Going back and on again does not send a second email.
  await press(page, 'Back');
  await press(page, 'Continue');
  expect(fake.calls.filter((c) => c.route === 'POST /api/email/code')).toHaveLength(1);
  await code.fill(MOCK_CODE);
  await press(page, 'Continue');

  await expect(title(page, 'Make a passphrase')).toBeFocused();
  await page.getByLabel('New passphrase').fill('short');
  await press(page, 'Create my account');
  await expect(page.getByRole('alert').filter({ hasText: 'Use at least 12' })).toBeVisible();
  await look(page, '04-passphrase');
  await page.getByLabel('New passphrase').fill(PASSPHRASE);
  await press(page, 'Create my account');

  // The way back without email, shown this once.
  await expect(title(page, 'Save your recovery code')).toBeFocused();
  await expect(page.locator('.setup-code')).toHaveText('ABCD-EFGH-JKLM-NPQR-STUV');
  await expect(page.getByText('It is your way back in if you forget your passphrase and cannot get email')).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '68');
  await look(page, '04b-recovery-code-email');
  await press(page, 'I saved it');
  await arrived(title(page, 'About you'));
  await expect(title(page, 'About you')).toBeVisible();
  const made = fake.calls.find((c) => c.route === 'POST /api/account')!.body;
  expect(made).toMatchObject({ email: ADDRESS, ticket: 'made-up-ticket', device: { kind: 'pc' } });
  expect(JSON.stringify(fake.calls)).not.toContain(PASSPHRASE);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/example\.com|424242|made up words/);
  await look(page, '05-profile');
  await page.getByLabel('Name').fill('Sam');
  await page.getByLabel('Add a picture').setInputFiles('public/icons/icon-192.png');
  await expect(page.getByRole('img', { name: 'Your picture' })).toBeVisible();
  await press(page, 'Remove picture');
  await expect(page.getByRole('img', { name: 'Your picture' })).toHaveCount(0);
  await press(page, 'Continue');
  await arrived(title(page, 'This device is linked'));
  await expect(title(page, 'This device is linked')).toBeFocused();
  expect(fake.profile).toMatchObject({ confirmed: true, profile: { name: 'Sam' } });
  await expect(page.getByText('People stay on each device.')).toBeVisible();
  await look(page, '06-linked');
  await press(page, 'Not now');
  await expect(page.locator('.app[data-ready]')).toBeAttached();
  // Nothing syncs without the press.
  expect(fake.syncs).toBe(0);
  expect(await page.evaluate(() => localStorage.getItem('memoria:sync'))).toBeNull();
  forget(errors);
});

test('while email is off: a username, a passphrase and a recovery code', async ({ page }) => {
  const fake = await serve(page, { emailOn: false });
  await page.goto('/signin');
  await press(page, 'Get Started');
  await page.getByLabel('Username').fill('a b');
  await press(page, 'Continue');
  await expect(page.getByRole('alert').filter({ hasText: 'Use 3 to 32 letters' })).toBeVisible();
  await look(page, '07-username');
  await page.getByLabel('Username').fill('tester');
  await press(page, 'Continue');
  await page.getByLabel('New passphrase').fill(PASSPHRASE);
  await press(page, 'Create my account');
  await expect(title(page, 'Save your recovery code')).toBeFocused();
  await expect(page.locator('.setup-code')).toHaveText('ABCD-EFGH-JKLM-NPQR-STUV');
  await look(page, '08-recovery-code');
  await press(page, 'I saved it');
  await arrived(title(page, 'About you'));
  await expect(title(page, 'About you')).toBeVisible();
  expect(fake.calls.find((c) => c.route === 'POST /api/account')!.body).toMatchObject({ username: 'tester' });
});

test('every failure says what happened and leaves a way on', async ({ page, context, errors }) => {
  test.setTimeout(120_000);
  await page.clock.install();
  const fake = await serve(page);
  const alert = (text: string) => expect(page.getByRole('alert').filter({ hasText: text })).toBeVisible();
  await page.goto('/signin');
  await press(page, 'Get Started');
  await page.getByLabel('Email').fill(ADDRESS);

  fake.answers['POST /api/email/code'] = { status: 503, json: { message: 'The email could not be sent. Try again.' } };
  await press(page, 'Continue');
  await alert('could not be sent');
  fake.answers['POST /api/email/code'] = { status: 429, headers: { 'Retry-After': '600' }, json: { message: 'Too many codes. Wait 10 minutes, then try again.' } };
  await press(page, 'Continue');
  await alert('Wait 10 minutes');
  await context.setOffline(true);
  await press(page, 'Continue');
  await alert('could not be reached');
  await context.setOffline(false);

  delete fake.answers['POST /api/email/code'];
  await press(page, 'Continue');
  await expect(title(page, 'Check your email')).toBeVisible();
  await page.clock.fastForward('11:00');
  await page.getByLabel('6-digit code').fill(MOCK_CODE);
  await press(page, 'Continue');
  await alert('That code is too old');
  await press(page, 'Send again');
  await expect(page.getByText('A new code is on its way.')).toBeAttached();
  await page.getByLabel('6-digit code').fill(MOCK_CODE);

  fake.answers['POST /api/email/verify'] = { status: 429, json: { message: 'Too many wrong tries. Wait 15 minutes, then try again.' } };
  await press(page, 'Continue');
  await alert('Wait 15 minutes');
  delete fake.answers['POST /api/email/verify'];
  await press(page, 'Continue');

  // Another tab made the account first: this one is led to the sign-in.
  await page.getByLabel('New passphrase').fill(PASSPHRASE);
  Object.assign(fake.state, { setUp: true, salt: 'AAAAAAAAAAAAAAAAAAAAAA' });
  fake.answers['POST /api/account'] = { status: 409, json: { message: 'Memoria already has an owner. Sign in instead.' } };
  await press(page, 'Create my account');
  await expect(title(page, 'Welcome back')).toBeVisible();
  await alert('already has an account');
  await look(page, '09-taken');
  forget(errors);
});

test('a server that turns out to send no email asks for a username instead', async ({ page, errors }) => {
  const fake = await serve(page);
  fake.answers['POST /api/email/code'] = { status: 501, json: { message: 'Email is not set up here. Pick a username instead.' } };
  await page.goto('/signin');
  await press(page, 'Get Started');
  await page.getByLabel('Email').fill(ADDRESS);
  await press(page, 'Continue');
  await expect(title(page, 'Pick a username')).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Email is not set up' })).toBeVisible();
  forget(errors);
});

test('signing in: by passphrase with the older username, or by an emailed code', async ({ page, errors }) => {
  test.setTimeout(120_000);
  const fake = await serve(page, { setUp: true, pcReady: false });
  await page.goto('/signin');
  await press(page, 'I Already Have an Account');
  await page.getByLabel('Email or username').fill('tester');
  await look(page, '10-sign-in-name');
  await press(page, 'Continue');
  await expect(title(page, 'Your passphrase')).toBeFocused();
  // A username has no inbox.
  await expect(page.getByRole('button', { name: 'Email me a code' })).toHaveCount(0);
  await press(page, 'Back');
  await page.getByLabel('Email or username').fill(ADDRESS);
  await press(page, 'Continue');
  await look(page, '11-sign-in-passphrase');
  await press(page, 'Email me a code');
  await page.getByLabel('6-digit code').fill(MOCK_CODE);
  await press(page, 'Continue');
  await arrived(title(page, 'This device is linked'));
  await expect(title(page, 'This device is linked')).toBeVisible();
  await expect(page).toHaveURL(/#\/setup\/linked$/);
  expect(fake.calls.find((c) => c.route === 'POST /api/session')!.body).toMatchObject({ email: ADDRESS, code: MOCK_CODE, device: { kind: 'pc' } });
  await look(page, '12-sign-in-linked');
  expect(fake.syncs).toBe(0);
  await press(page, 'Turn on sync');
  await expect(page.getByRole('status').filter({ hasText: 'Sync will catch up later. You can go on.' })).toBeVisible();
  expect(fake.syncs).toBeGreaterThan(0);
  await look(page, '12b-sync-later');
  // A device whose profile was never settled goes on to it.
  await press(page, 'Open Memoria');
  await expect(title(page, 'About you')).toBeVisible();
  forget(errors);
});

test('a device that syncs already goes straight to the screen it asked for', async ({ page, errors }) => {
  const fake = await serve(page, { setUp: true });
  fake.profile = { profile: null, confirmed: true };
  await page.addInitScript(() => localStorage.setItem('memoria:sync', 'on'));
  await page.goto('/signin#/focus');
  await press(page, 'I Already Have an Account');
  await page.getByLabel('Email or username').fill('tester');
  await press(page, 'Continue');
  await page.getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE);
  await press(page, 'Sign in');
  await arrived(page.getByRole('heading', { level: 1, name: 'Focus' }));
  await expect(page.getByRole('heading', { level: 1, name: 'Focus' })).toBeVisible();
  forget(errors);
});

test('a screen that was asked for is where signing in ends', async ({ page }) => {
  const fake = await serve(page, { setUp: true });
  fake.profile = { profile: null, confirmed: true };
  await page.goto('/signin#/focus');
  await press(page, 'I Already Have an Account');
  await page.getByLabel('Email or username').fill('tester');
  await press(page, 'Continue');
  await page.getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE);
  await page.getByLabel('Passphrase', { exact: true }).press('Enter');
  // This device does not sync yet, so it is asked first.
  await arrived(title(page, 'This device is linked'));
  await expect(title(page, 'This device is linked')).toBeVisible();
  await press(page, 'Not now');
  await expect(page.getByRole('heading', { level: 1, name: 'Focus' })).toBeVisible();
  expect(fake.calls.find((c) => c.route === 'POST /api/session')!.body).toMatchObject({ username: 'tester' });
});

test('a forgotten passphrase: an emailed code, or the recovery code', async ({ page, errors }) => {
  test.setTimeout(150_000);
  const fake = await serve(page, { setUp: true });
  const toForgot = async (name: string) => {
    await press(page, 'I Already Have an Account');
    await page.getByLabel('Email or username').fill(name);
    await press(page, 'Continue');
    await press(page, 'I forgot my passphrase');
  };
  await page.goto('/signin');
  await toForgot(ADDRESS);
  await expect(title(page, 'Get a code by email')).toBeVisible();
  await look(page, '13-forgot-email');
  await press(page, 'Email me a code');
  await page.getByLabel('6-digit code').fill('000000');
  await press(page, 'Continue');
  await page.getByLabel('New passphrase').fill(`${PASSPHRASE} again`);
  await press(page, 'Save and sign in');
  // A wrong code is found where it is used, and can be typed again.
  await expect(title(page, 'Check your email')).toBeVisible();
  await page.getByLabel('6-digit code').fill(MOCK_CODE);
  await press(page, 'Continue');
  await press(page, 'Save and sign in');
  // The older recovery code is gone with the reset, so the new one is shown.
  await expect(title(page, 'Save your recovery code')).toBeFocused();
  await expect(page.locator('.setup-code')).toHaveText('WXYZ-2345-6789-ABCD-EFGH');
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '68');
  // A slow connection: after the reset the app takes longer to arrive than an expectation waits. No one is stranded.
  await page.route(/\/assets\//, async (handled: Route) => {
    await new Promise((later) => setTimeout(later, 6000));
    await handled.continue();
  });
  await press(page, 'I saved it');
  await arrived(title(page, 'This device is linked'));
  await expect(title(page, 'This device is linked')).toBeVisible();
  await page.unroute(/\/assets\//);

  Object.assign(fake.state, { signedIn: false });
  await page.goto('/signin');
  await toForgot('tester');
  await expect(title(page, 'Set a new passphrase')).toBeVisible();
  await page.getByLabel('Recovery code').fill('abcd efgh');
  await page.getByLabel('New passphrase').fill(`${PASSPHRASE} again`);
  await look(page, '14-forgot-recovery-code');
  await press(page, 'Save and sign in');
  await expect(page.locator('.setup-code')).toHaveText('WXYZ-2345-6789-ABCD-EFGH');
  await press(page, 'I saved it');
  await arrived(title(page, 'This device is linked'));
  await expect(title(page, 'This device is linked')).toBeVisible();
  forget(errors);
});

test('with email off, an owner with an address is led to the recovery code, and gets the new one', async ({ page, errors }) => {
  const fake = await serve(page, { setUp: true, emailOn: false });
  await page.goto('/signin');
  await press(page, 'I Already Have an Account');
  await page.getByLabel('Email or username').fill(ADDRESS);
  await press(page, 'Continue');
  await expect(page.getByRole('button', { name: 'Email me a code' })).toHaveCount(0);
  await press(page, 'I forgot my passphrase');
  await expect(page.getByText('Email codes are off here, so use the recovery code you saved.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: /code by email|Email me/ })).toHaveCount(0);
  await look(page, '14b-forgot-email-off');
  await page.getByLabel('Recovery code').fill('abcd efgh');
  await page.getByLabel('New passphrase').fill(`${PASSPHRASE} again`);
  await press(page, 'Save and sign in');
  await expect(page.locator('.setup-code')).toHaveText('WXYZ-2345-6789-ABCD-EFGH');
  await press(page, 'I saved it');
  await arrived(title(page, 'This device is linked'));
  await expect(title(page, 'This device is linked')).toBeVisible();
  expect(fake.calls.find((c) => c.route === 'POST /api/recover')!.body).toMatchObject({ code: 'abcd efgh' });
  forget(errors);
});

test('a server that stops sending email while signing in leads back to the passphrase, not to a blank start', async ({ page, errors }) => {
  const fake = await serve(page, { setUp: true });
  fake.answers['POST /api/email/code'] = { status: 501, json: { message: 'Email is not set up here.' } };
  await page.goto('/signin');
  await press(page, 'I Already Have an Account');
  await page.getByLabel('Email or username').fill(ADDRESS);
  await press(page, 'Continue');
  await press(page, 'Email me a code');
  await expect(title(page, 'Your passphrase')).toBeVisible();
  await press(page, 'I forgot my passphrase');
  await expect(title(page, 'Set a new passphrase')).toBeVisible();
  forget(errors);
});

for (const told of [true, false]) {
  test(`changing the address says the old one was told only when it was (${told})`, async ({ page }) => {
    const fake = await serve(page, { setUp: true, signedIn: true, email: 'old@example.com' });
    fake.profile = { profile: null, confirmed: true };
    fake.answers['PUT /api/email'] = { json: { told } };
    await page.goto('/#/?core');
    const sheet = page.getByRole('dialog', { name: 'Core' });
    await sheet.getByRole('button', { name: 'Change email' }).click();
    await sheet.getByLabel('Email').fill(ADDRESS);
    await sheet.getByRole('button', { name: 'Send code' }).click();
    await sheet.getByLabel('6-digit code').fill(MOCK_CODE);
    await sheet.getByLabel('Passphrase').fill(PASSPHRASE);
    await sheet.getByRole('button', { name: 'Save email' }).click();
    await expect(sheet.getByText(told ? 'Email saved. Your old address was told.' : 'Email saved. Your old address could not be told.')).toBeVisible();
    await expect(sheet.getByText('Your old address was told.', { exact: false })).toHaveCount(told ? 1 : 0);
  });
}

test('a new Memoria has no account to sign in to, and a reload starts the journey over', async ({ page }) => {
  await serve(page);
  await page.goto('/signin');
  await press(page, 'I Already Have an Account');
  await expect(title(page, 'No account here yet')).toBeVisible();
  await look(page, '15-no-account');
  await press(page, 'Get Started');
  await page.getByLabel('Email').fill(ADDRESS);
  await press(page, 'Continue');
  await page.reload();
  await expect(title(page, 'Welcome to Memoria')).toBeVisible();
});

test('the object gives under a drag and comes back, and stands still with reduced motion', async ({ page }) => {
  await serve(page);
  await page.goto('/signin');
  const object = page.locator('svg.constellation');
  const core = object.locator('.cn-core');
  const at = () => core.getAttribute('cx').then(Number);
  const rest = await at();
  const box = (await object.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2, { steps: 5 });
  await expect.poll(at).toBeGreaterThan(rest + 10);
  await page.mouse.up();
  await page.mouse.move(0, 0);
  await expect.poll(at).toBe(rest);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await object.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2);
  await page.mouse.up();
  expect(await at()).toBe(rest);
  await look(page, '16-welcome-reduced-motion');
});

test('with solid surfaces chosen in Core, the journey has no see-through card either', async ({ page }) => {
  await serve(page);
  await page.addInitScript(() => localStorage.setItem('memoria:solid', 'on'));
  await page.goto('/signin');
  await expect(page.locator('html')).toHaveAttribute('data-solid', '');
  await look(page, '20-welcome-solid');
});

/** What an iPhone's camera would see: a QR code of https://memoria.example/signin#link=K7MQ2XHD9PRT, made for this test. */
const QR = [
  '#######....#.#..#####..#..#######', '#.....#...#.######...#..#.#.....#', '#.###.#.##.#.#.#.##..####.#.###.#',
  '#.###.#.###...#.#...###...#.###.#', '#.###.#.#.####.#.##...###.#.###.#', '#.....#.##..#####...##..#.#.....#',
  '#######.#.#.#.#.#.#.#.#.#.#######', '........##.##..#..#..##..........', '#.#####......#.#.#..#.#...#####..',
  '...###.....##...#.####.#..##.##.#', '##.#..#.#..#...#..#.##...##.#.##.', '...#.#..#####.#.#...##.#.#..####.',
  '.#.##.##.####.....##.#####.#.#..#', '..#.#..###.##.###...###..#...#.##', '#..#..##..#.###....#.#..###.#..#.',
  '#..#.#.#...#....#..####.###..##..', '#.##..####.......###...###.##...#', '##..#...###.....######.#..##.##.#',
  '##..###.##.#######..#......##.##.', '.##.#..#..#..#..###..#...#.####..', '..##.######....##...#####...##.##',
  '#...##.###.....#.##...#..###....#', '#...#.##..#.#.####..#.#.###.##.#.', '#.####..######.#.....#..##.##.#..',
  '#.##..#####.####.#....########...', '........#..##.#.#..###..#...#.#.#', '#######..##.#..##.#..####.#.#.##.',
  '#.....#.#.####.#.....#.##...#####', '#.###.#.##..#.#...##.#..######...', '#.###.#.###..#.##...##.###..##.##',
  '#.###.#.#...#....###.####.##.##..', '#.....#..#.####.#..######...###..', '#######.#.###....#.##.###.##..##.',
];
/** A camera that sees `rows`, or one that the person refuses. */
const camera = (page: Page, rows: string[] | 'refused') => page.addInitScript((seen) => {
  navigator.mediaDevices.getUserMedia = async () => {
    if (seen === 'refused') throw new DOMException('no', 'NotAllowedError');
    const canvas = Object.assign(document.createElement('canvas'), { width: 480, height: 640 });
    const pen = canvas.getContext('2d')!;
    const draw = () => {
      pen.fillStyle = 'white';
      pen.fillRect(0, 0, 480, 640);
      pen.fillStyle = 'black';
      (seen as string[]).forEach((row, y) => [...row].forEach((dot, x) => { if (dot === '#') pen.fillRect(75 + x * 10, 150 + y * 10, 10, 10); }));
    };
    draw();
    setInterval(draw, 50);
    const stream = canvas.captureStream(20);
    for (const track of stream.getTracks()) {
      const stop = track.stop.bind(track);
      // Kept past the way into the app, where it is looked at.
      track.stop = () => { sessionStorage.setItem('camera', 'let go'); stop(); };
    }
    return stream;
  };
}, rows);

for (const [kind, userAgent] of [['phone', IPHONE], ['tablet', IPAD]] as const) {
  test.describe(`linking a ${kind}`, () => {
    test.use({ userAgent });
    test.beforeEach(() => test.skip(test.info().project.name !== (kind === 'phone' ? 'iphone' : 'ipad'), 'one size each'));

    test('the code from the PC signs it in, turns sync on and opens the app', async ({ page, errors }) => {
      test.setTimeout(120_000);
      const fake = await serve(page, { setUp: true });
      fake.profile = { profile: null, confirmed: true };
      await page.goto('/signin');
      await look(page, '17-welcome-phone');
      await press(page, 'Type the code');
      await page.getByLabel('Code from your PC').fill('wrong code');
      await press(page, 'Link this phone');
      await expect(page.getByRole('alert').filter({ hasText: /code/i })).toBeVisible();
      await look(page, '18-link');
      await page.getByLabel('Code from your PC').fill('k7mq-2xhd-9prt');
      await press(page, 'Link this phone');
      await arrived(homeHeading(page));
      expect(await page.evaluate(() => localStorage.getItem('memoria:sync'))).toBe('on');
      expect(fake.calls.filter((c) => c.route === 'POST /api/session').at(-1)!.body).toMatchObject({ device: { kind } });
      forget(errors);
    });

    test('the camera reads the code on the PC’s screen, and is let go', async ({ page, errors }) => {
      await camera(page, QR);
      const fake = await serve(page, { setUp: true });
      fake.profile = { profile: null, confirmed: true };

      await page.goto('/signin');
      const session = page.waitForRequest((request) => request.url().endsWith('/api/session') && request.method() === 'POST');
      await press(page, 'Scan the code on your PC');
      expect((await session).postDataJSON()).toMatchObject({ link: LINK, device: { kind } });
      await arrived(homeHeading(page));
      expect(await page.evaluate(() => sessionStorage.getItem('camera'))).toBe('let go');
      expect(fake.calls.filter((c) => c.route === 'POST /api/session')).toHaveLength(1);
      expect(await page.evaluate(() => localStorage.getItem('memoria:sync'))).toBe('on');
      forget(errors);
    });

    test('a refused camera, and a code that ran out, lead to typing', async ({ page, errors }) => {
      await camera(page, 'refused');
      const fake = await serve(page, { setUp: true });
      await page.goto('/signin');
      await press(page, 'Scan the code on your PC');
      await expect(title(page, 'Scan the code on your PC')).toBeFocused();
      await expect(page.getByRole('alert').filter({ hasText: 'The camera could not be used.' })).toBeVisible();
      await look(page, '20-scan-refused');
      await press(page, 'Type the code instead');
      await expect(title(page, 'Type the code on your PC')).toBeFocused();

      const later = await page.context().newPage();
      await camera(later, QR.map((row) => row));
      await serve(later, { setUp: true });
      await later.route('**/api/session', (route) => route.request().method() === 'POST' ? route.fulfill({ status: 401, json: { message: 'That code is not right or has run out.' } }) : route.fallback());
      let tries = 0;
      later.on('request', (request) => { if (request.url().endsWith('/api/session') && request.method() === 'POST') tries += 1; });
      await later.goto('/signin');
      await press(later, 'Scan the code on your PC');
      await expect(title(later, 'Type the code on your PC')).toBeFocused();
      await expect(later.getByRole('alert').filter({ hasText: 'has run out' })).toBeVisible();
      await later.waitForTimeout(1000);
      expect(tries).toBe(1);
      await later.close();
      expect(fake.calls.filter((c) => c.route === 'POST /api/session')).toEqual([]);
      forget(errors);
    });

    test('a code opened by the phone’s own camera is used only on a press, and leaves the address', async ({ page, errors }) => {
      const fake = await serve(page, { setUp: true });
      fake.profile = { profile: null, confirmed: true };
      await page.goto(`/signin#link=${LINK}`);
      await expect(title(page, 'Link this browser?')).toBeFocused();
      expect(page.url()).not.toContain(LINK);
      expect(fake.calls).toEqual([]);
      await look(page, '19-link-here');
      await press(page, 'Link this browser');
      await arrived(homeHeading(page));
      forget(errors);
    });

    test('is not asked for a code from the PC before there is an account, and is once there is one', async ({ page }) => {
      const fake = await serve(page, { claimNeeded: true });
      await page.goto('/signin');
      await expect(page.getByText('Your PC signs in to it afterwards.')).toBeVisible();
      await expect(page.getByRole('button', { name: /code/i })).toHaveCount(0);
      await look(page, '24-welcome-phone-new');
      await press(page, 'Set Up Memoria');
      await expect(title(page, 'Type the claim code')).toBeFocused();
      await expect(page.getByText('It is not the code a PC shows to link a phone.')).toBeVisible();
      await press(page, 'Back');
      await press(page, 'I Already Have an Account');
      await expect(title(page, 'No account here yet')).toBeVisible();
      await press(page, 'Back');
      // Made on another device while this page was open.
      fake.state.setUp = true;
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await press(page, 'Type the code');
      await press(page, 'Back');
      await expect(page.getByRole('button', { name: 'Scan the code on your PC' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Set Up Memoria' })).toHaveCount(0);
    });
  });
}

test('a device that still holds what was erased is asked before it goes into a new account', async ({ page }) => {
  await serve(page, { setUp: false, claimNeeded: true });
  await page.goto('/signin');
  const hold = () => page.evaluate(() => new Promise<void>((done) => { const r = indexedDB.open('memoria'); r.onsuccess = () => { r.result.close(); done(); }; }));
  const held = () => page.evaluate(async () => (await indexedDB.databases()).some((d) => d.name === 'memoria'));
  await hold();
  await press(page, 'Get Started');
  await expect(title(page, 'Start empty on this device?')).toBeFocused();
  await look(page, '23-start-empty');
  await press(page, 'Keep what is here');
  await expect(title(page, 'Type the claim code')).toBeVisible();
  expect(await held()).toBe(true);
  await press(page, 'Back');
  await press(page, 'Get Started');
  await press(page, 'Erase it and start empty');
  await expect(title(page, 'Type the claim code')).toBeVisible();
  expect(await held()).toBe(false);
  // Nothing is left to ask about.
  await press(page, 'Back');
  await press(page, 'Get Started');
  await expect(title(page, 'Type the claim code')).toBeVisible();
});

test('it is asked as well where no claim is wanted, and where the claim is still here', async ({ page }) => {
  const hold = () => page.evaluate(() => new Promise<void>((done) => { const r = indexedDB.open('memoria'); r.onsuccess = () => { r.result.close(); done(); }; }));
  await serve(page, { setUp: false, claimNeeded: false });
  await page.goto('/signin');
  await hold();
  await press(page, 'Get Started');
  await press(page, 'Erase it and start empty');
  await expect(title(page, 'What is your email?')).toBeVisible();
  await serve(page, { setUp: false, claimNeeded: true });
  await page.evaluate(() => localStorage.setItem('memoria:claim', 'MADE-UP-CLAIM'));
  await hold();
  await page.reload();
  await press(page, 'Set up now');
  await press(page, 'Erase it and start empty');
  await expect(title(page, 'What is your email?')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('memoria:claim'))).toBe('MADE-UP-CLAIM');
});

test('where Memoria was erased, only the claim code goes on to a new account', async ({ page, errors }) => {
  test.setTimeout(120_000);
  const fake = await serve(page, { setUp: false, claimNeeded: true });
  await page.goto('/signin');
  await press(page, 'Get Started');
  await expect(title(page, 'Type the claim code')).toBeFocused();
  await press(page, 'Continue');
  await expect(page.getByRole('alert').filter({ hasText: 'claim code' })).toBeVisible();
  await page.getByLabel('Claim code').fill('MADE-UP-CLAIM');
  await look(page, '22-claim');
  await press(page, 'Continue');
  await page.getByLabel('Email').fill(ADDRESS);
  // The server finds it wrong only now: back to where it can be typed again.
  fake.answers['POST /api/email/code'] = { status: 401, json: { message: 'That claim code is not right.' } };
  await press(page, 'Continue');
  await expect(title(page, 'Type the claim code')).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'not right' })).toBeVisible();
  delete fake.answers['POST /api/email/code'];
  fake.calls.length = 0;
  await press(page, 'Continue');
  await press(page, 'Continue');
  await expect(title(page, 'Check your email')).toBeVisible();
  expect(fake.calls.find((c) => c.route === 'POST /api/email/code')!.body).toMatchObject({ claim: 'MADE-UP-CLAIM' });

  // The device that erased it holds the claim, shows it, and goes straight on.
  await page.evaluate(() => localStorage.setItem('memoria:claim', 'KEPT-CLAIM'));
  await page.reload();
  await expect(title(page, 'Memoria is new again')).toBeFocused();
  await expect(page.locator('.setup-code')).toHaveText('KEPT-CLAIM');
  await look(page, '23-new-again');
  await press(page, 'Set up now');
  await expect(title(page, 'What is your email?')).toBeVisible();
  forget(errors);
});

test('with the claim code, the account can be made without an email', async ({ page, errors }) => {
  test.setTimeout(120_000);
  const fake = await serve(page, { setUp: false, claimNeeded: true });
  await page.goto('/signin');
  await press(page, 'Get Started');
  await page.getByLabel('Claim code').fill('MADE-UP-CLAIM');
  await press(page, 'Continue');
  await page.getByLabel('Email').fill(ADDRESS);
  fake.answers['POST /api/email/code'] = { status: 503, json: { message: 'No code is on its way. Or go on without email.' } };
  await press(page, 'Continue');
  await expect(page.getByRole('alert').filter({ hasText: 'without email' })).toBeVisible();
  await look(page, '25-email-failed');
  await press(page, 'Go on without email');
  await expect(title(page, 'Pick a username')).toBeFocused();
  await expect(page.getByLabel('Username')).toHaveValue('');
  // Back to the email, and here again.
  await press(page, 'Back');
  await expect(title(page, 'What is your email?')).toBeFocused();
  await press(page, 'Go on without email');
  await look(page, '26-username');
  await page.getByLabel('Username').fill('sam');
  await press(page, 'Continue');
  await page.getByLabel('New passphrase').fill(PASSPHRASE);
  await press(page, 'Create my account');
  await expect(page.getByText('ABCD-EFGH-JKLM-NPQR-STUV')).toBeVisible();
  const made = fake.calls.find((c) => c.route === 'POST /api/account')!.body;
  expect(made).toMatchObject({ username: 'sam', claim: 'MADE-UP-CLAIM' });
  expect(made).not.toHaveProperty('ticket');
  forget(errors);
});

test('a claim that was refused, or tried too often, can be typed again, and the way without email is kept', async ({ page, errors }) => {
  const fake = await serve(page, { setUp: false, claimNeeded: true });
  await page.goto('/signin');
  await press(page, 'Get Started');
  await page.getByLabel('Claim code').fill('WRONG-CLAIM');
  await press(page, 'Continue');
  await press(page, 'Go on without email');
  await page.getByLabel('Username').fill('sam');
  await press(page, 'Continue');
  await page.getByLabel('New passphrase').fill(PASSPHRASE);
  fake.answers['POST /api/account'] = { status: 429, json: { message: 'Too many wrong tries. Wait 15 minutes, then try again.' } };
  await press(page, 'Create my account');
  await expect(page.getByRole('alert').filter({ hasText: 'Wait 15 minutes' })).toBeVisible();
  // Back leads to the claim, past the username and the email.
  for (const name of ['Pick a username', 'What is your email?', 'Type the claim code']) {
    await press(page, 'Back');
    await expect(title(page, name)).toBeFocused();
  }
  await press(page, 'Continue');
  await press(page, 'Go on without email');
  await page.getByLabel('Username').fill('sam');
  await press(page, 'Continue');
  await page.getByLabel('New passphrase').fill(PASSPHRASE);
  fake.answers['POST /api/account'] = { status: 401, json: { message: 'That claim code is not right.' } };
  await press(page, 'Create my account');
  await expect(title(page, 'Type the claim code')).toBeFocused();
  await page.getByLabel('Claim code').fill('MADE-UP-CLAIM');
  await press(page, 'Continue');
  await expect(title(page, 'Pick a username')).toBeFocused();
  await expect(page.getByLabel('Username')).toHaveValue('sam');

  // Another device made the account meanwhile: this is a sign-in now, and Back leaves it.
  await press(page, 'Continue');
  await page.getByLabel('New passphrase').fill(PASSPHRASE);
  Object.assign(fake.state, { setUp: true, claimNeeded: false, salt: 'AAAAAAAAAAAAAAAAAAAAAA' });
  fake.answers['POST /api/account'] = { status: 409, json: { message: 'Memoria already has an owner. Sign in instead.' } };
  await press(page, 'Create my account');
  await expect(title(page, 'Welcome back')).toBeFocused();
  await press(page, 'Back');
  await expect(title(page, /Welcome to\s+Memoria/)).toBeFocused();
  forget(errors);
});

test('a signed-in owner adds an email address in Core', async ({ page, errors }) => {
  const fake = await serve(page, { setUp: true, signedIn: true, username: 'tester' });
  fake.profile = { profile: null, confirmed: true };
  await page.goto('/#/focus?core');
  await expect(page.getByText('Signed in as tester.')).toBeVisible();
  await press(page, 'Add email');
  await page.getByLabel('Email').fill(ADDRESS);
  await press(page, 'Send code');
  await expect(page.getByText('This address can open your Memoria, so confirm it is you.')).toBeVisible();
  await page.getByLabel('6-digit code').fill('000000');
  await press(page, 'Save email');
  await expect(page.getByRole('alert').filter({ hasText: 'Type your passphrase.' })).toBeVisible();
  await page.getByLabel('Passphrase').fill(PASSPHRASE);
  await press(page, 'Save email');
  await expect(page.getByRole('alert').filter({ hasText: 'code or the passphrase is not right' })).toBeVisible();
  await page.getByLabel('6-digit code').fill(MOCK_CODE);
  await page.locator('#core-hub-account').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `test-results/pictures/onboarding/${test.info().project.name}-19-core-add-email.png` });
  await press(page, 'Save email');
  await expect(page.getByText('Email saved.')).toBeVisible();
  await expect(page.getByText(`Signed in as ${ADDRESS}.`)).toBeVisible();
  // The address never carries the passphrase itself.
  expect(JSON.stringify(fake.calls)).not.toContain(PASSPHRASE);
  await press(page, 'Change email');
  await page.getByLabel('Email').fill('new@example.com');
  await press(page, 'Send code');
  await page.getByLabel('6-digit code').fill(MOCK_CODE);
  await page.getByLabel('Passphrase').fill(PASSPHRASE);
  await press(page, 'Save email');
  await expect(page.getByText('Email saved. Your old address was told.')).toBeVisible();
  await checkAccessibility(page);
  await checkTapTargets(page);
  forget(errors);
});
