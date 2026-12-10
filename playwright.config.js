import { defineConfig, devices } from '@playwright/test';

const engines = process.env.STUDY_LOCAL_BROWSERS === '1' ? ['chrome', 'msedge'] : [undefined];
export default defineConfig({
  testDir: './tests/browser',
  timeout: 45_000,
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:4174' },
  projects: engines.map(channel => ({
    name: channel ?? 'chromium', use: { ...devices['Desktop Chrome'], channel },
  })),
  webServer: {
    command: 'node scripts/admin-server.mjs',
    url: 'http://127.0.0.1:4174/',
    reuseExistingServer: !process.env.CI,
  },
});
