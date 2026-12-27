import { expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

export const EXPECTED_CARDS = 20;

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

function promptKey(card: SeedCard): string | null {
  if (card.kind === 'production' && card.entry) {
    const entry = entryOf(card.entry);
    return entry ? entry.gloss.join(', ') : null;
  }
  if ((card.kind === 'recognition' || card.kind === 'listening') && card.entry) {
    const entry = entryOf(card.entry);
    return entry ? entry.script : null;
  }
  if (card.kind === 'kanji' && card.kanji) return card.kanji;
  return null;
}

function shortLabel(label: string, maxSenses = 3): string {
  const parts = label
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length <= maxSenses) return label;
  return `${parts.slice(0, maxSenses).join(', ')}…`;
}

function correctLabels(key: string): Set<string> {
  const labels = new Set<string>();
  for (const entry of seed.entries) {
    if (entry.script === key) labels.add(shortLabel(entry.gloss.join(', ')));
  }
  for (const kanji of seed.kanji) {
    if (kanji.glyph === key) labels.add(shortLabel(kanji.gloss.join(', ')));
  }
  return labels;
}

const readingByPrompt = new Map(seed.entries.map((e) => [e.gloss.join(', '), e.reading]));

const keyCounts = new Map<string, number>();
for (const card of seed.cards) {
  const key = promptKey(card);
  if (key) keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1);
}
const uniqueKeys = new Set(
  [...keyCounts.entries()].filter(([, count]) => count === 1).map(([key]) => key)
);

export const EXPECTED_SESSION_CARDS = Math.min(
  EXPECTED_CARDS,
  seed.cards.filter((c) => c.kind === 'recognition' || c.kind === 'kanji').length
);

export async function driveSession(
  page: Page,
  options: { answerOneWrong?: boolean; maxCards?: number } = {}
): Promise<{ answered: number; wrongCardReturned: boolean }> {
  const { answerOneWrong = false, maxCards = Infinity } = options;
  let wrongKey: string | null = null;
  let wrongCardReturned = false;
  let answered = 0;

  for (let round = 0; round < 300; round++) {
    const introButton = page.getByRole('button', { name: /Got it/ });
    const questionSection = page.locator('section[aria-labelledby="question"]');
    const summaryHeading = page.getByRole('heading', { name: 'Session complete' });
    const answerable = introButton.or(questionSection).or(summaryHeading).first();
    await expect(answerable).toBeVisible();

    if (await summaryHeading.isVisible()) break;

    if (await introButton.isVisible()) {
      await introButton.click();
      await expect(introButton).toBeHidden();
      continue;
    }

    const section = questionSection;
    await expect(section).toBeVisible({ timeout: 5_000 });

    const input = page.locator('#reading');
    const promptEl = section.locator('p.mt-4');
    const hasPromptText = (await promptEl.count()) > 0;
    const key = hasPromptText ? ((await promptEl.textContent()) ?? '').trim() : '';
    const isWrongCardRound =
      hasPromptText && answerOneWrong && wrongKey === null && uniqueKeys.has(key);
    const isComeback = hasPromptText && wrongKey !== null && key === wrongKey;
    if (isComeback) wrongCardReturned = true;
    if (isWrongCardRound) wrongKey = key;

    if ((await input.count()) > 0) {
      const expected = readingByPrompt.get(key);
      if (!expected) throw new Error(`Unknown production prompt: ${key}`);
      await input.fill(isWrongCardRound ? 'xxxxx' : expected);
      await page.getByRole('button', { name: 'Check' }).click();
    } else if (!hasPromptText) {
      const buttons = page.locator('[role="group"] button');
      const labels = (await buttons.allTextContents()).map((l) =>
        l.replace(/^[0-9]+ */, '').trim()
      );
      const target = labels[0];
      if (!target) throw new Error('No options available for listening card');
      await page.getByRole('button', { name: target, exact: true }).click();
    } else {
      const correct = correctLabels(key);
      if (correct.size === 0) throw new Error(`Unknown prompt: ${key}`);
      const buttons = page.locator('[role="group"] button');
      const labels = (await buttons.allTextContents()).map((l) =>
        l.replace(/^[0-9]+ */, '').trim()
      );
      const target = labels.find((l) => (isWrongCardRound ? !correct.has(l) : correct.has(l)));
      if (!target) {
        throw new Error(`No ${isWrongCardRound ? 'wrong' : 'correct'} option for prompt ${key}`);
      }
      await page.getByRole('button', { name: target, exact: true }).click();
    }

    answered += 1;
    const continueButton = page.getByRole('button', { name: 'Continue' });
    await expect(continueButton).toBeVisible();
    await continueButton.click();
    await expect(continueButton).toBeHidden();

    if (answered >= maxCards) break;
  }

  return { answered, wrongCardReturned };
}
