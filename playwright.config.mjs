import { defineConfig, devices } from '@playwright/test';

// Browser UI tests against the exported web app served by the real Spring Boot jar.
// OpenAI is replaced by a local fixture (e2e/serve.mjs), so no API key or cost is involved.
// PW_CHANNEL lets you use an installed browser instead of downloading one,
// e.g. PW_CHANNEL=msedge on Windows or PW_CHANNEL=chrome.
const port = Number(process.env.E2E_PORT || 3100);
const channel = process.env.PW_CHANNEL || undefined;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    channel,
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'], channel } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 900 }, channel } },
  ],
  webServer: {
    command: 'node e2e/serve.mjs',
    url: `http://127.0.0.1:${port}/api/status`,
    reuseExistingServer: !process.env.CI,
    timeout: 90_000,
    env: { E2E_PORT: String(port) },
  },
});
