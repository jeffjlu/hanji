import { describe, expect, it } from 'vitest';
import { type CardState } from '../fsrs/card-state.js';
import { MS_PER_DAY } from './constants.js';
import { computeKnownCounts, type ProgressionCardKind } from './known.js';

const BASE_TIME = new Date('2026-06-01T00:00:00.000Z');

function makeCard(overrides: Partial<CardState> & { cardId: string }): CardState {
  return {
    state: 'Review',
    due: new Date(BASE_TIME.getTime() + 30 * MS_PER_DAY).toISOString(),
    stability: 30,
    difficulty: 5,
    reps: 4,
    lapses: 0,
    lastReview: BASE_TIME.toISOString(),
    correctReps: 4,
    firstReview: new Date(BASE_TIME.getTime() - 60 * MS_PER_DAY).toISOString(),
    scheduledDays: 30,
    learningStep: 0,
    ...overrides,
  };
}

describe('computeKnownCounts', () => {
  it('counts Review cards with stability >= 21 and retrievability >= 0.8', async () => {
    const cards: CardState[] = [
      // Known word recognition card (S=30, elapsed=0 -> R=1.0)
      makeCard({ cardId: 'word-1', stability: 30 }),
      // Known kanji card (S=21, elapsed=0 -> R=1.0)
      makeCard({ cardId: 'kanji-1', stability: 21 }),
      // Too low stability (S=20.9)
      makeCard({ cardId: 'low-s', stability: 20.9 }),
      // Still Learning
      makeCard({ cardId: 'learning', state: 'Learning', stability: 40 }),
      // Relearning
      makeCard({ cardId: 'relearning', state: 'Relearning', stability: 40 }),
      // New
      makeCard({ cardId: 'new-card', state: 'New', stability: 0 }),
    ];

    const kinds = new Map<string, ProgressionCardKind>([
      ['word-1', 'recognition'],
      ['kanji-1', 'kanji'],
      ['low-s', 'recognition'],
      ['learning', 'recognition'],
      ['relearning', 'recognition'],
      ['new-card', 'recognition'],
    ]);

    const result = await computeKnownCounts(cards, BASE_TIME, { cardKinds: kinds });
    expect(result.knownCount).toBe(2);
    expect(result.knownWords).toBe(1);
    expect(result.knownKanji).toBe(1);
    expect(result.knownEquivalents).toBe(1.5);
    expect(result.knownCardIds).toEqual(['kanji-1', 'word-1']);
  });

  it('drops knownCount as elapsed time pushes retrievability below 0.8', async () => {
    // With FSRS-6 forgetting curve, at elapsed = S, R = 0.90.
    // At elapsed = 3 * S, R ~= 0.809 (still known).
    // At elapsed = 4 * S, R < 0.80 (no longer known).
    const card = makeCard({
      cardId: 'decay-card',
      stability: 30,
      lastReview: BASE_TIME.toISOString(),
    });

    const atReview = await computeKnownCounts([card], BASE_TIME);
    expect(atReview.knownCount).toBe(1);

    const atStability = await computeKnownCounts(
      [card],
      new Date(BASE_TIME.getTime() + 30 * MS_PER_DAY)
    );
    expect(atStability.knownCount).toBe(1);

    const atThreeX = await computeKnownCounts(
      [card],
      new Date(BASE_TIME.getTime() + 90 * MS_PER_DAY)
    );
    expect(atThreeX.knownCount).toBe(1);

    const atFourX = await computeKnownCounts(
      [card],
      new Date(BASE_TIME.getTime() + 120 * MS_PER_DAY)
    );
    expect(atFourX.knownCount).toBe(0);
  });

  it('falls back to knownCount for knownEquivalents when cardKinds is omitted', async () => {
    const cards = [makeCard({ cardId: 'a' }), makeCard({ cardId: 'b' })];
    const result = await computeKnownCounts(cards, BASE_TIME);
    expect(result.knownCount).toBe(2);
    expect(result.knownEquivalents).toBe(2);
    expect(result.knownWords).toBe(0);
    expect(result.knownKanji).toBe(0);
  });
});
