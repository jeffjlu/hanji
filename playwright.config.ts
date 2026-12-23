import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const ORIGIN = 'http://localhost:3000';
const WEB_DIST = resolve(import.meta.dirname, 'apps/web/dist');

const E2E_DATABASE_URL =
  process.env['E2E_DATABASE_URL'] ?? 'postgres://hanji:hanji_local_dev@localhost:5432/hanji_e2e';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  workers: process.env['CI'] ? 1 : undefined,
  reporter: process.env['CI']
    ? [['line'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: ORIGIN,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command:
        'NODE_ENV=production pnpm --filter @hanji/web build && pnpm --filter @hanji/api start:e2e',
      url: `${ORIGIN}/api/v1/health`,
      reuseExistingServer: false,
      stdout: 'pipe',
      stderr: 'pipe',
      timeout: 120_000,
      env: {
        NODE_ENV: 'test',
        DATABASE_URL: E2E_DATABASE_URL,
        SESSION_SECRET: 'e2e-secret-at-least-32-characters-long',
        WEB_ORIGIN: ORIGIN,
        WEB_DIST,
        REGISTRATION_CODE: 'e2e-invite-code',
        RATE_LIMIT_MAX: '1000',
      },
    },
  ],
});
