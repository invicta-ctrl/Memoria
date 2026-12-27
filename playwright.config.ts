import { defineConfig, devices } from '@playwright/test';

// Set E2E_PORT when another checkout is running its browser tests at the same time.
const port = Number(process.env.E2E_PORT ?? 8800);
const url = `http://127.0.0.1:${port}`;
/** A second server that nobody owns yet, for the first-time setup. */
const freshUrl = `http://127.0.0.1:${port + 1}`;
/** A third, for the devices that sync with each other. */
const syncUrl = `http://127.0.0.1:${port + 2}`;
const SIGNED_IN = 'test-results/signed-in.json';
const SYNC_OWNER = 'test-results/sync-owner.json';
const size = (width: number, height: number, touch: boolean) => ({ ...devices['Desktop Chrome'], viewport: { width, height }, hasTouch: touch, isMobile: touch });
const signedIn = <T>(use: T) => ({ ...use, storageState: SIGNED_IN });
const ALONE = [/update\.spec/, /account\.spec/, /sync\.spec/];
const SCREENS = ['iphone', 'ipad', 'desktop'];

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/owner.setup.ts',
  metadata: { url, signedIn: SIGNED_IN, syncUrl, syncOwner: SYNC_OWNER },
  outputDir: 'test-results/artifacts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { baseURL: url, trace: 'off' },
  projects: [
    { name: 'account', testMatch: /account\.spec/, use: { ...size(390, 844, true), baseURL: freshUrl } },
    { name: 'iphone', testIgnore: ALONE, use: signedIn(size(390, 844, true)) },
    { name: 'ipad', testIgnore: ALONE, use: signedIn(size(768, 1024, true)) },
    { name: 'desktop', testIgnore: ALONE, use: signedIn(size(1440, 900, false)) },
    // Its devices share one server and build on each other, so they run in order, in one worker.
    { name: 'sync', testMatch: /sync\.spec/, workers: 1, use: { ...size(390, 844, true), baseURL: syncUrl } },
    // Rewrites dist/sw.js to stage a new release, so it runs alone and last.
    { name: 'update', testMatch: /update\.spec/, dependencies: [...SCREENS, 'account', 'sync'], use: signedIn(size(390, 844, true)) },
  ],
  // The real Worker over dist/, so the sign-in, the security headers and the SPA fallback are the deployed ones.
  // npm run test:e2e builds dist/ first. serve.mjs starts each run without an account.
  webServer: [url, freshUrl, syncUrl].map((at) => ({ command: `"${process.execPath}" tests/e2e/serve.mjs ${new URL(at).port}`, url: `${at}/signin`, reuseExistingServer: false, timeout: 180_000 })),
});
