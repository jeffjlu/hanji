import { test, expect } from '@playwright/test';
import {
  goOffline,
  goOnline,
  pullSync,
  readLocalMeta,
  readLocalUserCards,
  readRejectedEvents,
  registerUser,
  signInUser,
  waitForServiceWorker,
} from '../helpers/offline.js';
import { driveSession, EXPECTED_SESSION_CARDS } from '../helpers/session-driver.js';

test('completes a full session offline, syncs on reconnect, with zero divergences', async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  const email = `offline-${crypto.randomUUID()}@example.com`;

  await registerUser(page, email);
  await expect(page.getByRole('button', { name: 'Start session' })).toBeVisible();
  await waitForServiceWorker(page);

  await goOffline(context);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Start session' })).toBeVisible();

  await page.getByRole('button', { name: 'Start session' }).click();
  await expect(page).toHaveURL(/\/app\/session$/);

  const { wrongCardReturned } = await driveSession(page, { answerOneWrong: true });
  expect(wrongCardReturned).toBe(true);
  await expect(page.locator('h1:has-text("Session complete")')).toBeVisible();

  // Chip shows offline and pending count
  await expect(page.getByText(/Offline/i)).toBeVisible();
  await expect(page.getByText(/[0-9]+ to sync/i)).toBeVisible();

  await goOnline(context);
  await expect(page.getByText(/Up to date/i)).toBeVisible({ timeout: 20_000 });

  await expect
    .poll(async () => (await pullSync(page)).cardStates.length, { timeout: 15_000 })
    .toBe(EXPECTED_SESSION_CARDS);

  const server = await pullSync(page);
  const local = await readLocalUserCards(page);
  const meta = await readLocalMeta(page);

  expect(meta['divergences'] ?? 0).toBe(0);
  expect(local.length).toBe(server.cardStates.length);

  const serverById = new Map(server.cardStates.map((c) => [c.cardId, c]));
  for (const card of local) {
    const s = serverById.get(card.cardId);
    expect(s).toBeDefined();
    expect(card.reps).toBe(s!.reps);
    expect(card.state).toBe(s!.state);
    expect(card.lastSeq).toBe(s!.lastSeq);
    expect(card.due).toBe(s!.due);
  }
});

test('two devices reviewing offline converge after A -> B -> A sync', async ({ browser }) => {
  test.setTimeout(120_000);
  const email = `twodev-${crypto.randomUUID()}@example.com`;

  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();

  try {
    await registerUser(pageA, email);
    await waitForServiceWorker(pageA);

    await signInUser(pageB, email);
    await waitForServiceWorker(pageB);

    await goOffline(ctxA);
    await goOffline(ctxB);

    await pageA.getByRole('button', { name: 'Start session' }).click();
    await driveSession(pageA, { maxCards: 3 });

    await pageB.getByRole('button', { name: 'Start session' }).click();
    await driveSession(pageB, { maxCards: 3 });

    // A -> B -> A
    await goOnline(ctxA);
    await expect(pageA.getByText(/Up to date/i)).toBeVisible({ timeout: 20_000 });

    await goOnline(ctxB);
    await expect(pageB.getByText(/Up to date/i)).toBeVisible({ timeout: 20_000 });

    // Trigger catch-up on A
    await pageA.goto('/app');
    await expect(pageA.getByText(/Up to date/i)).toBeVisible({ timeout: 20_000 });

    const server = await pullSync(pageA);

    const summarize = (rows: { cardId: string; reps: number; state: string }[]) =>
      rows.map((r) => `${r.cardId}:${r.reps}:${r.state}`).sort();

    await expect
      .poll(async () => summarize(await readLocalUserCards(pageA)), { timeout: 15_000 })
      .toEqual(summarize(server.cardStates));

    await expect
      .poll(async () => summarize(await readLocalUserCards(pageB)), { timeout: 15_000 })
      .toEqual(summarize(server.cardStates));
  } finally {
    await ctxA.close();
    await ctxB.close();
  }
});

test('future-dated review is rejected, shows banner, and Retry keeps it', async ({ page }) => {
  test.setTimeout(90_000);
  const email = `badclock-${crypto.randomUUID()}@example.com`;

  await registerUser(page, email);
  await waitForServiceWorker(page);

  // Advance the page clock by 1 day
  await page.clock.install();
  await page.clock.setFixedTime(Date.now() + 24 * 60 * 60 * 1000);

  await page.getByRole('button', { name: 'Start session' }).click();
  await expect(page).toHaveURL(/\/app\/session$/);
  await driveSession(page, { maxCards: 1 });

  await page.goto('/app');
  await expect(page.getByRole('button', { name: /Retry/i })).toBeVisible({ timeout: 20_000 });

  const rejectedBefore = await readRejectedEvents(page);
  expect(rejectedBefore.length).toBeGreaterThanOrEqual(1);

  const server = await pullSync(page);
  expect(server.cardStates).toHaveLength(0);

  // Clicking Retry keeps the rejected event rather than losing it
  await page.getByRole('button', { name: /Retry/i }).click();
  await expect
    .poll(async () => (await readRejectedEvents(page)).length, { timeout: 10_000 })
    .toBe(rejectedBefore.length);
});

test('offline reload and deep links serve the app shell', async ({ page, context }) => {
  const email = `deeplink-${crypto.randomUUID()}@example.com`;
  await registerUser(page, email);
  await waitForServiceWorker(page);

  await goOffline(context);
  for (const path of ['/', '/login', '/app/session']) {
    await page.goto(path);
    await expect(page.locator('body')).not.toBeEmpty();
    await expect(page).not.toHaveTitle(/error/i);
  }
  await goOnline(context);
});
