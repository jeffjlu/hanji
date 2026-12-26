import { describe, expect, it } from 'vitest';
import { buildReviewForecast } from './forecast.js';

const NOW = new Date('2026-12-26T12:00:00.000Z');

describe('buildReviewForecast', () => {
  it('returns 30 zeroed days starting with Today for empty input', () => {
    const result = buildReviewForecast([], NOW);

    expect(result).toHaveLength(30);
    expect(result[0]).toEqual({ dayOffset: 0, label: 'Today', count: 0 });
    expect(result.every((day) => day.count === 0)).toBe(true);
  });

  it('ignores New cards and invalid due dates', () => {
    const result = buildReviewForecast(
      [
        { state: 'New', due: '2026-12-26T12:00:00.000Z' },
        { state: 'Review', due: 'not-a-date' },
      ],
      NOW
    );

    expect(result.reduce((sum, day) => sum + day.count, 0)).toBe(0);
  });

  it('clamps overdue cards into Today and excludes cards due 30 or more days out', () => {
    const result = buildReviewForecast(
      [
        { state: 'Review', due: '2026-12-20T12:00:00.000Z' },
        { state: 'Review', due: '2026-12-26T08:00:00.000Z' },
        { state: 'Learning', due: '2026-12-31T12:00:00.000Z' },
        { state: 'Review', due: '2027-01-24T12:00:00.000Z' },
        { state: 'Review', due: '2027-01-25T12:00:00.000Z' },
      ],
      NOW
    );

    expect(result[0]?.count).toBe(2);
    expect(result[5]?.count).toBe(1);
    expect(result[29]?.count).toBe(1);
    expect(result.reduce((sum, day) => sum + day.count, 0)).toBe(4);
  });
});
