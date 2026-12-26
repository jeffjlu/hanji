import { describe, expect, it } from 'vitest';
import { TRAVEL_SCENARIO_SLUGS } from './constants.js';
import { computeTripReadiness, type KnownHistoryPoint } from './trip-readiness.js';

describe('computeTripReadiness', () => {
  it('computes readiness strictly over the eight travel-scenario units', () => {
    const scenarioCards = [
      { cardId: 'c1', unitSlug: 'basics-and-greetings' },
      { cardId: 'c2', unitSlug: 'basics-and-greetings' },
      { cardId: 'c3', unitSlug: 'transit' },
      { cardId: 'c4', unitSlug: 'food-and-ordering' },
      // Non-travel unit should be ignored
      { cardId: 'h1', unitSlug: 'hiragana-basics' },
    ];
    const knownCardIds = new Set(['c1', 'c3', 'h1']);

    const readiness = computeTripReadiness({ knownCardIds, scenarioCards });
    expect(readiness.known).toBe(2);
    expect(readiness.total).toBe(4);
    expect(readiness.ratio).toBeCloseTo(0.5, 10);
    expect(readiness.percent).toBe(50);
    expect(readiness.byUnit).toHaveLength(TRAVEL_SCENARIO_SLUGS.length);
    expect(readiness.byUnit.find((u) => u.unitSlug === 'basics-and-greetings')).toEqual({
      unitSlug: 'basics-and-greetings',
      known: 1,
      total: 2,
      ratio: 0.5,
    });
    expect(readiness.byUnit.find((u) => u.unitSlug === 'transit')).toEqual({
      unitSlug: 'transit',
      known: 1,
      total: 1,
      ratio: 1,
    });
    expect(readiness.projectedDate).toBeNull();
  });

  it('hides projectedDate until 14 days of history exist and computes it at 14+ days', () => {
    const scenarioCards = Array.from({ length: 100 }, (_, i) => ({
      cardId: `c${i}`,
      unitSlug: 'transit',
    }));
    const knownCardIds = new Set(Array.from({ length: 54 }, (_, i) => `c${i}`));

    const thirteenDays: KnownHistoryPoint[] = [
      { day: '2026-05-01', knownCount: 28 },
      { day: '2026-05-13', knownCount: 54 },
    ];
    expect(
      computeTripReadiness({ knownCardIds, scenarioCards, knownHistory: thirteenDays })
        .projectedDate
    ).toBeNull();

    // 14-day window (2026-05-01 to 2026-05-14): span = 13 days, gain = 26 -> pace = 2/day
    // Target 80% of 100 = 80; remaining = 80 - 54 = 26 -> 13 days after 2026-05-14 = 2026-05-27
    const fourteenDays: KnownHistoryPoint[] = [
      { day: '2026-05-01', knownCount: 28 },
      { day: '2026-05-14', knownCount: 54 },
    ];
    expect(
      computeTripReadiness({ knownCardIds, scenarioCards, knownHistory: fourteenDays })
        .projectedDate
    ).toBe('2026-05-27');
  });

  it('returns null projectedDate when pace is non-positive or target is already met', () => {
    const scenarioCards = [
      { cardId: 'c1', unitSlug: 'lodging' },
      { cardId: 'c2', unitSlug: 'lodging' },
    ];
    const history: KnownHistoryPoint[] = [
      { day: '2026-05-01', knownCount: 1 },
      { day: '2026-05-15', knownCount: 1 },
    ];

    expect(
      computeTripReadiness({
        knownCardIds: new Set(['c1']),
        scenarioCards,
        knownHistory: history,
      }).projectedDate
    ).toBeNull();

    expect(
      computeTripReadiness({
        knownCardIds: new Set(['c1', 'c2']),
        scenarioCards,
        knownHistory: [
          { day: '2026-05-01', knownCount: 0 },
          { day: '2026-05-15', knownCount: 2 },
        ],
      }).projectedDate
    ).toBeNull();
  });
});
