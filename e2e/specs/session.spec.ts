import { test, expect, type Page } from '@playwright/test';
import { driveSession, EXPECTED_CARDS, EXPECTED_SESSION_CARDS } from '../helpers/session-driver.js';

const INVITE_CODE = 'e2e-invite-code';
const PASSWORD = 'Password123!';

function countsLocator(page: Page, label: string) {
  return page.locator(`xpath=//dt[normalize-space()="${label}"]/following-sibling::dd`);
}

async function captureCounts(page: Page) {
  const due = Number(await countsLocator(page, 'Reviews due').textContent());
  const newTodayText = await countsLocator(page, 'New today').textContent();
  const newCards = Number(newTodayText?.match(/[0-9]+/)?.[0] ?? '0');
  const doneText = await page.getByText(/^[0-9]+ done$/).textContent();
  const introduced = Number(doneText?.match(/[0-9]+/)?.[0] ?? '0');
  return { due, newCards, introducedToday: introduced };
}

async function pull(page: Page) {
  const res = await page.request.post('/api/v1/sync', {
    headers: { Origin: new URL(page.url()).origin },
    data: { deviceId: crypto.randomUUID(), sinceSeq: 0, events: [] },
  });
  expect(res.ok()).toBe(true);
  return (await res.json()) as { cardStates: { cardId: string; lastSeq: number; reps: number }[] };
}

test('a learner completes a session and the card state persists', async ({ page }) => {
  test.setTimeout(120_000);
  const email = `e2e-${crypto.randomUUID()}@example.com`;

  // --- Register and land on Home ---
  await page.goto('/register');
  await expect(page.getByRole('heading', { name: 'Create an account' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
  await page.getByRole('textbox', { name: 'Invite code' }).fill(INVITE_CODE);
  await page.getByRole('button', { name: 'Create an account' }).click();
  await expect(page).toHaveURL(/\/app$/);

  // --- Home: capture the counts before the session ---
  await expect(page.getByRole('button', { name: 'Start session' })).toBeVisible();
  const before = await captureCounts(page);
  expect(before.newCards).toBe(EXPECTED_SESSION_CARDS);
  expect(before.introducedToday).toBe(0);

  // --- Start the session ---
  await page.getByRole('button', { name: 'Start session' }).click();
  await expect(page).toHaveURL(/\/app\/session$/);

  // --- Drive the session to the end ---
  const { wrongCardReturned } = await driveSession(page, { answerOneWrong: true });

  expect(await page.locator('h1:has-text("Session complete")').isVisible()).toBeTruthy();
  expect(wrongCardReturned).toBe(true);

  // --- The session outbox syncs at the end ---
  await expect(page.getByText('Up to date')).toBeVisible({ timeout: 15_000 });

  // --- Reload Home: the counts changed ---
  await page.getByRole('button', { name: 'Back to Today' }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole('button', { name: 'Start session' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Start session' })).toBeVisible();
  const after = await captureCounts(page);
  expect(after.introducedToday).toBeGreaterThan(before.introducedToday);
  expect(after.introducedToday).toBe(EXPECTED_SESSION_CARDS);
  expect(after.newCards).toBe(EXPECTED_CARDS - EXPECTED_SESSION_CARDS);

  // --- Pull card states from /sync with an explicit Origin header ---
  await expect
    .poll(async () => (await pull(page)).cardStates.length, { timeout: 15_000 })
    .toBe(EXPECTED_SESSION_CARDS);
  const { cardStates: states } = await pull(page);
  for (const state of states) {
    expect(typeof state.cardId).toBe('string');
    expect(state.lastSeq).toBeGreaterThan(0);
  }

  // The card answered wrong was shown again, so it has more reviews than the rest.
  const maxReps = Math.max(...states.map((state) => state.reps));
  expect(states.filter((state) => state.reps === maxReps)).toHaveLength(1);
  expect(maxReps).toBeGreaterThan(Math.min(...states.map((state) => state.reps)));
});
