import { describe, expect, it } from 'vitest';
import { type ReviewEventIn } from '@hanji/schemas';
import { computeStreak } from './streak.js';

function makeBatch(
  dayIsoStart: string,
  count: number,
  tz: string,
  idOffset: number
): ReviewEventIn[] {
  const startMs = Date.parse(dayIsoStart);
  return Array.from({ length: count }, (_, i) => ({
    id: `01900000-0000-7000-8000-${(idOffset + i).toString(16).padStart(12, '0')}`,
    cardId: `00000000-0000-4000-8000-${(1 + i).toString(16).padStart(12, '0')}`,
    reviewedAt: new Date(startMs + i * 1000).toISOString(),
    tz,
    retention: 0.9,
    rating: 3,
    responseMs: 1500,
    correct: true,
    hintUsed: false,
  }));
}

describe('computeStreak', () => {
  it('requires at least 10 deduplicated reviews for a streak day', () => {
    // 9 unique events duplicated to 18 total -> still only 9 reviews, not a streak day
    const nine = makeBatch('2026-05-01T12:00:00.000Z', 9, 'UTC', 1);
    const result = computeStreak([...nine, ...nine], new Date('2026-05-01T18:00:00.000Z'), 'UTC');
    expect(result.current).toBe(0);
    expect(result.longest).toBe(0);
    expect(result.todayReviews).toBe(9);
  });

  it('keeps current streak alive through yesterday when today is incomplete', () => {
    const day1 = makeBatch('2026-05-01T12:00:00.000Z', 10, 'UTC', 100);
    const day2 = makeBatch('2026-05-02T12:00:00.000Z', 10, 'UTC', 200);
    const day3Partial = makeBatch('2026-05-03T08:00:00.000Z', 4, 'UTC', 300);

    const result = computeStreak(
      [...day1, ...day2, ...day3Partial],
      new Date('2026-05-03T09:00:00.000Z'),
      'UTC'
    );
    expect(result.current).toBe(2);
    expect(result.longest).toBe(2);
    expect(result.todayReviews).toBe(4);
    expect(result.lastStreakDay).toBe('2026-05-02');
  });

  it('resets current streak after a missed day while preserving longest', () => {
    const day1 = makeBatch('2026-05-01T12:00:00.000Z', 10, 'UTC', 100);
    const day2 = makeBatch('2026-05-02T12:00:00.000Z', 10, 'UTC', 200);
    const day3 = makeBatch('2026-05-03T12:00:00.000Z', 10, 'UTC', 300);
    // Missed 2026-05-04
    const day5 = makeBatch('2026-05-05T12:00:00.000Z', 10, 'UTC', 500);

    const result = computeStreak(
      [...day1, ...day2, ...day3, ...day5],
      new Date('2026-05-05T18:00:00.000Z'),
      'UTC'
    );
    expect(result.current).toBe(1);
    expect(result.longest).toBe(3);
  });

  it('preserves streak continuity across a time-zone change using each event tz', () => {
    // 2026-05-01 01:00 JST = 2026-04-30 16:00Z -> local day in Asia/Tokyo is 2026-05-01
    const inTokyo = makeBatch('2026-04-30T16:00:00.000Z', 10, 'Asia/Tokyo', 1000);
    // User flies east to Los Angeles (PDT, UTC-7).
    // 2026-05-02 22:00 PDT = 2026-05-03 05:00Z -> local day in America/Los_Angeles is 2026-05-02
    // (In UTC this would look like 2026-04-30 and 2026-05-03, a 2-day gap!)
    const inLosAngeles = makeBatch('2026-05-03T05:00:00.000Z', 10, 'America/Los_Angeles', 2000);

    const result = computeStreak(
      [...inTokyo, ...inLosAngeles],
      new Date('2026-05-03T06:00:00.000Z'),
      'America/Los_Angeles'
    );
    expect(result.streakDays).toEqual(['2026-05-01', '2026-05-02']);
    expect(result.current).toBe(2);
    expect(result.longest).toBe(2);
  });
});
