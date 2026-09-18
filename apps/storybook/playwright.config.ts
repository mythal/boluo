import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  outputDir: '../../.tmp/pane-browser-results',
  use: {
    baseURL: 'http://127.0.0.1:6175',
    browserName: 'chromium',
    viewport: { width: 1280, height: 850 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run storybook -- --ci --port 6175',
    url: 'http://127.0.0.1:6175',
    reuseExistingServer: true,
  },
});
