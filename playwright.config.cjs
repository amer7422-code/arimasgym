const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './test/ui',
  testMatch: '**/*.spec.cjs',
  fullyParallel: false,
  reporter: 'list',
  timeout: 30_000,
  use: {
    baseURL: 'http://127.0.0.1:4173',
    browserName: 'chromium',
    headless: true,
    // LIVE-SYNC-01: the console registers a code-only service worker after sign-in. Requests that pass
    // through a service worker are not seen by page.route(), so the mocked API would be bypassed and the
    // real test server would answer 404. These tests mock the API, so service workers stay off here.
    serviceWorkers: 'block',
    // A failed test keeps its trace and a screenshot, so a failure in CI can be read afterwards.
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node test/ui/server.cjs',
    url: 'http://127.0.0.1:4173/admin/',
    reuseExistingServer: !process.env.CI,
    timeout: 15_000,
  },
});
