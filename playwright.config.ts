import { defineConfig, devices } from '@playwright/test';

const url = 'http://127.0.0.1:8788';
const size = (width: number, height: number, touch: boolean) => ({ ...devices['Desktop Chrome'], viewport: { width, height }, hasTouch: touch, isMobile: touch });
const SCREENS = ['iphone', 'ipad', 'desktop'];

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results/artifacts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { baseURL: url, trace: 'off' },
  projects: [
    { name: 'iphone', testIgnore: /update\.spec/, use: size(390, 844, true) },
    { name: 'ipad', testIgnore: /update\.spec/, use: size(768, 1024, true) },
    { name: 'desktop', testIgnore: /update\.spec/, use: size(1440, 900, false) },
    // Rewrites dist/sw.js to stage a new release, so it runs alone and last.
    { name: 'update', testMatch: /update\.spec/, dependencies: SCREENS, use: size(390, 844, true) },
  ],
  // The real Workers asset server over dist/, so the security headers and SPA fallback are the deployed ones.
  // npm run test:e2e builds dist/ first.
  // Started with node directly: a nested npm lookup fails under the command shim on some Windows setups.
  webServer: { command: `"${process.execPath}" node_modules/wrangler/bin/wrangler.js dev --ip 127.0.0.1 --port 8788`, url, reuseExistingServer: false, timeout: 180_000 },
});
