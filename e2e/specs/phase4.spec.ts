import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { PASSWORD, registerUser, waitForServiceWorker } from '../helpers/offline.js';
import { driveSession } from '../helpers/session-driver.js';

test('updates settings, completes a session for stats, exports CSV, and deletes account', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const email = `p4-${crypto.randomUUID()}@example.com`;

  await registerUser(page, email);
  await expect(page.getByRole('button', { name: 'Start session' })).toBeVisible();
  await waitForServiceWorker(page);

  await test.step('update study preferences on /app/settings and persist across reload', async () => {
    await page.goto('/app/settings');
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();

    const retentionInput = page.locator('#settings-retention');
    const newPerDayInput = page.locator('#settings-new-per-day');
    const saveButton = page.getByRole('button', { name: 'Save settings' });

    await retentionInput.fill('85');
    await newPerDayInput.fill('5');
    await saveButton.click();
    await expect(page.getByRole('status').filter({ hasText: 'Settings saved' })).toBeVisible();

    await page.reload();
    await expect(retentionInput).toHaveValue('85');
    await expect(newPerDayInput).toHaveValue('5');
  });

  await test.step('complete a session and view summary', async () => {
    await page.goto('/app');
    await expect(page.getByRole('button', { name: 'Start session' })).toBeVisible();
    await page.getByRole('button', { name: 'Start session' }).click();
    await expect(page).toHaveURL(/\/app\/session$/);

    const { answered } = await driveSession(page);
    expect(answered).toBeGreaterThan(0);

    await expect(page.getByRole('heading', { name: /Session complete/ })).toBeVisible();
    await expect(page.getByText('Up to date')).toBeVisible({ timeout: 15_000 });
  });

  await test.step('verify /app/stats renders overview metrics and forecast', async () => {
    await page.goto('/app/stats');
    await expect(page.getByRole('heading', { name: 'Stats' })).toBeVisible();
    await expect(page.locator('dt', { hasText: 'Known cards' })).toBeVisible();
    await expect(page.locator('dt', { hasText: 'Current streak' })).toBeVisible();
    await expect(page.locator('dt', { hasText: 'Level' })).toBeVisible();
    await expect(page.locator('dt', { hasText: 'Trip readiness' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '30-day review forecast' })).toBeVisible();
  });

  await test.step('download CSV export from /app/settings', async () => {
    await page.goto('/app/settings');
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download CSV export' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('hanji-export.csv');
    const path = await download.path();
    expect(path).toBeTruthy();
    const contents = readFileSync(path!, 'utf8');
    expect(contents.length).toBeGreaterThan(0);
  });

  await test.step('delete disposable account and verify sign-in fails', async () => {
    await page.locator('#delete-confirm').fill('DELETE');
    await page.getByRole('button', { name: 'Delete account' }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.goto('/login');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
  });
});
