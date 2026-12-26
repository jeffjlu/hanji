import { describe, expect, it } from 'vitest';
import { progressSnapshotSchema, type ReviewEventIn } from '@hanji/schemas';
import { replayCard } from '../fsrs/replay.js';
import { type CardState } from '../fsrs/card-state.js';
import { MS_PER_DAY } from './constants.js';
import { computeProgress, toProgressSnapshot } from './compute-progress.js';

const CARD_ID = '00000000-0000-4000-8000-000000000001';

function makeEvent(id: string, reviewedAt: string, tz = 'UTC'): ReviewEventIn {
  return {
    id,
    cardId: CARD_ID,
    reviewedAt,
    tz,
    retention: 0.9,
    rating: 3,
    responseMs: 2000,
    correct: true,
    hintUsed: false,
  };
}

describe('computeProgress', () => {
  it('produces identical snapshots when duplicate events are replayed', async () => {
    const e1 = makeEvent('01900000-0000-7000-8000-000000000001', '2026-01-01T10:00:00.000Z');
    const s1 = await replayCard([e1]);
    const e2 = makeEvent('01900000-0000-7000-8000-000000000002', s1!.due);
    const cardState = (await replayCard([e1, e2]))!;

    const now = new Date(Date.parse(cardState.lastReview) + 1000);
    const base = await computeProgress({
      events: [e1, e2],
      userCards: [cardState],
      now,
      tz: 'UTC',
      scenarioCards: [{ cardId: CARD_ID, unitSlug: 'transit' }],
    });
    const replayed = await computeProgress({
      events: [e2, e1, e1, e2],
      userCards: [cardState],
      now,
      tz: 'UTC',
      scenarioCards: [{ cardId: CARD_ID, unitSlug: 'transit' }],
    });

    expect(replayed).toEqual(base);

    const snapshot = toProgressSnapshot(base);
    expect(progressSnapshotSchema.parse(snapshot)).toEqual({
      xp: base.xp,
      level: base.level,
      streak: base.streak.current,
      knownCount: base.knownCount,
      tripReadiness: base.tripReadiness.ratio,
    });
  });

  it('drops knownCount and tripReadiness when elapsed time pushes retrievability below threshold', async () => {
    const lastReview = new Date('2026-01-01T00:00:00.000Z');
    const strongCard: CardState = {
      cardId: CARD_ID,
      state: 'Review',
      due: new Date(lastReview.getTime() + 30 * MS_PER_DAY).toISOString(),
      stability: 30,
      difficulty: 5,
      reps: 5,
      lapses: 0,
      lastReview: lastReview.toISOString(),
      correctReps: 5,
      firstReview: new Date(lastReview.getTime() - 90 * MS_PER_DAY).toISOString(),
      scheduledDays: 30,
      learningStep: 0,
    };

    const fresh = await computeProgress({
      events: [],
      userCards: [strongCard],
      now: lastReview,
      tz: 'UTC',
      scenarioCards: [{ cardId: CARD_ID, unitSlug: 'food-and-ordering' }],
    });
    expect(fresh.knownCount).toBe(1);
    expect(fresh.tripReadiness.known).toBe(1);
    expect(fresh.tripReadiness.percent).toBe(100);

    const decayed = await computeProgress({
      events: [],
      userCards: [strongCard],
      now: new Date(lastReview.getTime() + 150 * MS_PER_DAY),
      tz: 'UTC',
      scenarioCards: [{ cardId: CARD_ID, unitSlug: 'food-and-ordering' }],
    });
    expect(decayed.knownCount).toBe(0);
    expect(decayed.tripReadiness.known).toBe(0);
    expect(decayed.tripReadiness.percent).toBe(0);
  });
});
