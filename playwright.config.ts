import { defineConfig, devices } from '@playwright/test';

// Set E2E_PORT when another checkout is running its browser tests at the same time.
const port = Number(process.env.E2E_PORT ?? 8788);
const url = `http://127.0.0.1:${port}`;
/** A second server that nobody owns yet, for the first-time setup. */
const freshUrl = `http://127.0.0.1:${port + 1}`;
const SIGNED_IN = 'test-results/signed-in.json';
const size = (width: number, height: number, touch: boolean) => ({ ...devices['Desktop Chrome'], viewport: { width, height }, hasTouch: touch, isMobile: touch });
const signedIn = <T>(use: T) => ({ ...use, storageState: SIGNED_IN });
const ALONE = [/update\.spec/, /account\.spec/, /owner\.setup/];
const SCREENS = ['iphone', 'ipad', 'desktop'];

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results/artifacts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { baseURL: url, trace: 'off' },
  projects: [
    { name: 'owner', testMatch: /owner\.setup/ },
    { name: 'account', testMatch: /account\.spec/, use: { ...size(390, 844, true), baseURL: freshUrl } },
    { name: 'iphone', testIgnore: ALONE, dependencies: ['owner'], use: signedIn(size(390, 844, true)) },
    { name: 'ipad', testIgnore: ALONE, dependencies: ['owner'], use: signedIn(size(768, 1024, true)) },
    { name: 'desktop', testIgnore: ALONE, dependencies: ['owner'], use: signedIn(size(1440, 900, false)) },
    // Rewrites dist/sw.js to stage a new release, so it runs alone and last.
    { name: 'update', testMatch: /update\.spec/, dependencies: [...SCREENS, 'account'], use: signedIn(size(390, 844, true)) },
  ],
  // The real Worker over dist/, so the sign-in, the security headers and the SPA fallback are the deployed ones.
  // npm run test:e2e builds dist/ first. serve.mjs starts each run without an account.
  webServer: [url, freshUrl].map((at) => ({ command: `"${process.execPath}" tests/e2e/serve.mjs ${new URL(at).port}`, url: `${at}/signin`, reuseExistingServer: false, timeout: 180_000 })),
});
