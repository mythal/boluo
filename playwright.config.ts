import { defineConfig } from '@playwright/test';
import { apiPort, apiUrl, appPort, appUrl } from './tests/e2e/environment';

const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: './tests/e2e',
  outputDir: './.tmp/playwright',
  timeout: 45_000,
  expect: { timeout: 8_000 },
  workers: isCI ? 2 : 1,
  retries: isCI ? 1 : 0,
  forbidOnly: isCI,
  reporter: isCI
    ? [['list'], ['github'], ['html', { outputFolder: '.tmp/playwright-report', open: 'never' }]]
    : 'list',
  use: {
    baseURL: appUrl,
    locale: 'en-US',
    viewport: { width: 1050, height: 700 },
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  webServer: [
    {
      command: 'sh scripts/e2e-backend.sh',
      url: `${apiUrl}/api/info`,
      env: { BOLUO_E2E_APP_URL: appUrl, BOLUO_E2E_API_PORT: String(apiPort) },
      timeout: 300_000,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
    },
    {
      command: `npm run dev --workspace=spa -- --hostname 127.0.0.1 --port ${appPort}`,
      url: `${appUrl}/en`,
      env: { BACKEND_URL: apiUrl, NEXT_TELEMETRY_DISABLED: '1' },
      timeout: 120_000,
    },
  ],
});
