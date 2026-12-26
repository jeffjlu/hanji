import { describe, expect, it } from 'vitest';
import { type ReviewEventIn } from '@hanji/schemas';
import { replayCard } from '../fsrs/replay.js';
import { computeReviewXp, computeXpLedger, NEW_CARD_XP } from './xp.js';

const CARD_A = '00000000-0000-4000-8000-000000000001';
const CARD_B = '00000000-0000-4000-8000-000000000002';

function eventId(n: number): string {
  return `01900000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
}

function makeEvent(
  overrides: Partial<ReviewEventIn> & { id: string; cardId: string; reviewedAt: string }
): ReviewEventIn {
  return {
    tz: 'UTC',
    retention: 0.9,
    rating: 3,
    responseMs: 2500,
    correct: true,
    hintUsed: false,
    ...overrides,
  };
}

describe('computeReviewXp', () => {
  it('matches hand-computed formula min(30, round(5 + 3 * log2(1 + S_before)))', () => {
    // S = 0 -> 5 + 3 * log2(1) = 5
    expect(computeReviewXp(0)).toBe(5);
    // S = 1 -> 5 + 3 * log2(2) = 8
    expect(computeReviewXp(1)).toBe(8);
    // S = 3 -> 5 + 3 * log2(4) = 11
    expect(computeReviewXp(3)).toBe(11);
    // S = 7 -> 5 + 3 * log2(8) = 14
    expect(computeReviewXp(7)).toBe(14);
    // S = 31 -> 5 + 3 * log2(32) = 20
    expect(computeReviewXp(31)).toBe(20);
    // S = 500 -> 5 + 3 * log2(501) ~= 31.9 -> capped at 30
    expect(computeReviewXp(500)).toBe(30);
    // Negative stability clamps to 0
    expect(computeReviewXp(-5)).toBe(5);
  });
});

describe('computeXpLedger', () => {
  it('returns an empty ledger for no events', async () => {
    const ledger = await computeXpLedger([]);
    expect(ledger).toEqual({ totalXp: 0, weeklyXp: 0, byEventId: {}, entries: [] });
  });

  it('awards XP for due and first-time correct reviews and ignores early/incorrect reviews', async () => {
    const first = makeEvent({
      id: eventId(1),
      cardId: CARD_A,
      reviewedAt: '2026-01-01T10:00:00.000Z',
      rating: 3,
      correct: true,
    });
    const afterFirst = await replayCard([first]);
    expect(afterFirst).not.toBeNull();

    // Early review: 1 minute after first review, before due
    const early = makeEvent({
      id: eventId(2),
      cardId: CARD_A,
      reviewedAt: '2026-01-01T10:01:00.000Z',
      rating: 3,
      correct: true,
    });
    const afterEarly = await replayCard([first, early]);
    expect(afterEarly).not.toBeNull();

    // Due review answered incorrectly (Again): 0 XP
    const dueWrong = makeEvent({
      id: eventId(3),
      cardId: CARD_A,
      reviewedAt: afterEarly!.due,
      rating: 1,
      correct: false,
    });
    const afterWrong = await replayCard([first, early, dueWrong]);
    expect(afterWrong).not.toBeNull();

    // Due review answered correctly: awards XP using stability before this review
    const dueCorrect = makeEvent({
      id: eventId(4),
      cardId: CARD_A,
      reviewedAt: afterWrong!.due,
      rating: 3,
      correct: true,
    });
    const expectedXp = computeReviewXp(afterWrong!.stability);

    const ledger = await computeXpLedger([first, early, dueWrong, dueCorrect]);
    expect(ledger.totalXp).toBe(NEW_CARD_XP + expectedXp);
    expect(ledger.byEventId).toEqual({
      [first.id]: NEW_CARD_XP,
      [dueCorrect.id]: expectedXp,
    });
    expect(ledger.entries).toHaveLength(2);
    expect(ledger.entries[0]!.eventId).toBe(first.id);
    expect(ledger.entries[0]!.xp).toBe(NEW_CARD_XP);
    expect(ledger.entries[1]!.eventId).toBe(dueCorrect.id);
    expect(ledger.entries[1]!.xp).toBe(expectedXp);
  });

  it('never double-counts XP when identical events are replayed or shuffled', async () => {
    const first = makeEvent({
      id: eventId(10),
      cardId: CARD_B,
      reviewedAt: '2026-02-01T08:00:00.000Z',
      rating: 4,
      correct: true,
    });
    const afterFirst = await replayCard([first]);
    const second = makeEvent({
      id: eventId(11),
      cardId: CARD_B,
      reviewedAt: afterFirst!.due,
      rating: 3,
      correct: true,
    });

    const once = await computeXpLedger([first, second]);
    const replayed = await computeXpLedger([second, first, first, second, second]);

    expect(replayed).toEqual(once);
    expect(replayed.totalXp).toBe(NEW_CARD_XP + computeReviewXp(afterFirst!.stability));
  });

  it('computes weeklyXp over the last 7 local days inclusive', async () => {
    const e1 = makeEvent({
      id: eventId(20),
      cardId: CARD_A,
      reviewedAt: '2026-03-01T12:00:00.000Z',
    });
    const s1 = await replayCard([e1]);
    // Due review 10 days before reference date -> outside 7-day window
    const oldDue = makeEvent({
      id: eventId(21),
      cardId: CARD_A,
      reviewedAt: new Date(
        Math.max(Date.parse(s1!.due), Date.parse('2026-03-02T12:00:00.000Z'))
      ).toISOString(),
    });
    const s2 = await replayCard([e1, oldDue]);

    const e3 = makeEvent({
      id: eventId(22),
      cardId: CARD_B,
      reviewedAt: '2026-03-10T12:00:00.000Z',
    });
    const s3 = await replayCard([e3]);
    // Due review within 7-day window
    const recentDueAt = new Date(Date.parse(s3!.due));
    const recentDue = makeEvent({
      id: eventId(23),
      cardId: CARD_B,
      reviewedAt: recentDueAt.toISOString(),
    });

    const now = new Date(recentDueAt.getTime() + 60_000);
    const ledger = await computeXpLedger([e1, oldDue, e3, recentDue], { now, tz: 'UTC' });

    const oldXp = computeReviewXp(s1!.stability);
    const recentXp = computeReviewXp(s3!.stability);
    expect(ledger.totalXp).toBe(NEW_CARD_XP * 2 + oldXp + recentXp);
    // If oldDue is more than 6 days before recentDueAt, weeklyXp excludes oldXp
    if (Date.parse(oldDue.reviewedAt) < now.getTime() - 7 * 86_400_000) {
      expect(ledger.weeklyXp).toBe(NEW_CARD_XP + recentXp);
    } else {
      expect(ledger.weeklyXp).toBe(NEW_CARD_XP * 2 + oldXp + recentXp);
    }
    expect(s2).not.toBeNull();
  });
});
