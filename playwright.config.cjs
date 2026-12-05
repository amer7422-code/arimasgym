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
  },
  webServer: {
    command: 'node test/ui/server.cjs',
    url: 'http://127.0.0.1:4173/admin/',
    reuseExistingServer: !process.env.CI,
    timeout: 15_000,
  },
});
