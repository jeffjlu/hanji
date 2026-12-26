import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const INVITE_CODE = 'e2e-invite-code';
const PASSWORD = 'Password123!';
const EXPECTED_CARDS = 20; // DEFAULT_NEW_PER_DAY: full cap available on day one
type SeedEntry = { script: string; reading: string; gloss: string[] };
type SeedKanji = { glyph: string; gloss: string[] };
type SeedCard = { kind: string; entry?: string; kanji?: string };
type Seed = { entries: SeedEntry[]; kanji: SeedKanji[]; cards: SeedCard[] };

const seed = JSON.parse(
  readFileSync(new URL('../../packages/db/seed/seed.json', import.meta.url), 'utf8')
) as Seed;

function entryOf(reference: string): SeedEntry | undefined {
  const [script, reading] = reference.split('|');
  return seed.entries.find((e) => e.script === script && e.reading === reading);
}

/** The text a learner sees as this card's prompt. */
function promptKey(card: SeedCard): string | null {
  if (card.kind === 'production' && card.entry) {
    const entry = entryOf(card.entry);
    return entry ? entry.gloss.join(', ') : null;
  }
  if (card.kind === 'recognition' && card.entry) {
    const entry = entryOf(card.entry);
    return entry ? entry.script : null;
  }
  if (card.kind === 'kanji' && card.kanji) return card.kanji;
  return null;
}

/** Meanings that mark a correct option for a prompt key. */
function correctLabels(key: string): Set<string> {
  const labels = new Set<string>();
  for (const entry of seed.entries) if (entry.script === key) labels.add(entry.gloss.join(', '));
  for (const kanji of seed.kanji) if (kanji.glyph === key) labels.add(kanji.gloss.join(', '));
  return labels;
}

const readingByPrompt = new Map(seed.entries.map((e) => [e.gloss.join(', '), e.reading]));

// Prompt keys shared by more than one card (a recognition script and a kanji
// glyph can coincide) cannot identify one specific card, so they are not used
// for the deliberately wrong answer.
const keyCounts = new Map<string, number>();
for (const card of seed.cards) {
  const key = promptKey(card);
  if (key) keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1);
}
const uniqueKeys = new Set(
  [...keyCounts.entries()].filter(([, count]) => count === 1).map(([key]) => key)
);

const EXPECTED_SESSION_CARDS = Math.min(
  EXPECTED_CARDS,
  seed.cards.filter((c) => c.kind === 'recognition' || c.kind === 'kanji').length
);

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

/** Continue saves the review before the card moves on, so wait for that to finish. */
async function continueToNext(page: Page) {
  const next = page.getByRole('button', { name: 'Continue' });
  await next.click();
  await expect(next).toBeHidden({ timeout: 15_000 });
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
  await expect(page.getByRole('heading', { name: 'Register' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
  await page.getByRole('textbox', { name: 'Invite code' }).fill(INVITE_CODE);
  await page.getByRole('button', { name: 'Register' }).click();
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
  let wrongKey: string | null = null;
  let wrongCardReturned = false;

  for (let round = 0; round < 300; round++) {
    const introButton = page.getByRole('button', { name: 'Got it' });
    const answerable = introButton
      .or(page.getByRole('group')) // choice cards
      .or(page.getByLabel('Reading in kana or romaji')) // typed production cards
      .or(page.getByText('Session complete'))
      .first();
    await expect(answerable).toBeVisible();

    if (await page.locator('h1:has-text("Session complete")').isVisible()) break;

    if (await introButton.isVisible()) {
      await introButton.click();
      await expect(introButton).toBeHidden();
      continue;
    }

    const section = page.locator('section[aria-labelledby="question"]');
    await expect(section).toBeVisible({ timeout: 10_000 });

    const key = ((await section.locator('p.mt-4').textContent()) ?? '').trim();
    const isWrongCardRound = wrongKey === null && uniqueKeys.has(key);
    const isComeback = wrongKey !== null && key === wrongKey;
    if (isComeback) wrongCardReturned = true;
    if (isWrongCardRound) wrongKey = key;

    const input = page.locator('#reading');
    if ((await input.count()) > 0) {
      // Production card (desktop): type the reading.
      const expected = readingByPrompt.get(key);
      if (!expected) throw new Error(`Unknown production prompt: ${key}`);
      await input.fill(isWrongCardRound ? 'xxxxx' : expected);
      await page.getByRole('button', { name: 'Check' }).click();
    } else {
      // Recognition or kanji card: pick the meaning from the options.
      const correct = correctLabels(key);
      if (correct.size === 0) throw new Error(`Unknown prompt: ${key}`);
      const buttons = page.locator('[role="group"] button');
      const labels = (await buttons.allTextContents()).map((label) =>
        label.replace(/^[0-9]+ */, '').trim()
      );
      const target = labels.find((label) => {
        const clean = label.trim();
        return isWrongCardRound ? !correct.has(clean) : correct.has(clean);
      });
      if (!target)
        throw new Error(
          `No ${isWrongCardRound ? 'wrong' : 'correct'} option for prompt ${key}: labels=${JSON.stringify(labels)} correct=${JSON.stringify(
            [...correct]
          )}`
        );
      await page.getByRole('button', { name: target, exact: true }).click();
    }
    const continueButton = page.getByRole('button', { name: 'Continue' });
    await expect(continueButton).toBeVisible();
    await continueToNext(page);
  }

  expect(await page.locator('h1:has-text("Session complete")').isVisible()).toBeTruthy();
  expect(wrongCardReturned).toBe(true);

  // --- The session outbox syncs at the end ---
  await expect(page.getByText(/Your reviews are saved\./)).toBeVisible({ timeout: 15_000 });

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
