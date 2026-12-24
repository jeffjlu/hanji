import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { registerUser, waitForServiceWorker } from '../helpers/offline.js';

async function expectNoSeriousViolations(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).analyze();
  const severe = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical'
  );
  expect(
    severe,
    `${label} has serious/critical a11y violations: ${severe.map((v) => v.id).join(', ')}`
  ).toEqual([]);
}

test('core screens have no serious or critical accessibility violations', async ({ page }) => {
  test.setTimeout(90_000);
  const email = `a11y-${crypto.randomUUID()}@example.com`;

  await registerUser(page, email);
  await expect(page.getByRole('button', { name: 'Start session' })).toBeVisible();
  await waitForServiceWorker(page);
  await expectNoSeriousViolations(page, 'Home');

  await page.getByRole('button', { name: 'Start session' }).click();
  await expect(page).toHaveURL(/\/app\/session$/);

  const introButton = page.getByRole('button', { name: 'Got it' });
  const questionSection = page.locator('section[aria-labelledby="question"]');
  await expect(introButton.or(questionSection).first()).toBeVisible();
  if (await introButton.isVisible()) {
    await introButton.click();
  }
  await expect(questionSection).toBeVisible();
  await expectNoSeriousViolations(page, 'Session prompt');

  // Answer once to check feedback state
  const firstOption = page.locator('[role="group"] button').first();
  if ((await firstOption.count()) > 0) {
    await firstOption.click();
  } else {
    await page.locator('#reading').fill('test');
    await page.getByRole('button', { name: 'Check' }).click();
  }
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
  await expectNoSeriousViolations(page, 'Session feedback');
});
