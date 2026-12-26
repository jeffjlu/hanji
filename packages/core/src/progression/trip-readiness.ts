import {
  DEFAULT_TRIP_TARGET_RATIO,
  MS_PER_DAY,
  TRAVEL_SCENARIO_SLUGS,
  TRIP_PROJECTION_MIN_DAYS,
} from './constants.js';

export type ScenarioCardRef = {
  cardId: string;
  unitSlug: string;
};

export type KnownHistoryPoint = {
  day: string;
  knownCount: number;
};

export type UnitReadiness = {
  unitSlug: string;
  known: number;
  total: number;
  ratio: number;
};

export type TripReadinessSnapshot = {
  known: number;
  total: number;
  ratio: number;
  percent: number;
  byUnit: UnitReadiness[];
  projectedDate: string | null;
};

export type ComputeTripReadinessInput = {
  knownCardIds: ReadonlySet<string>;
  scenarioCards: readonly ScenarioCardRef[];
  scenarioSlugs?: readonly string[];
  knownHistory?: readonly KnownHistoryPoint[];
  targetRatio?: number;
};

function parseCalendarDayUtc(day: string): number {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
}

function shiftCalendarDay(day: string, deltaDays: number): string {
  return new Date(parseCalendarDayUtc(day) + deltaDays * MS_PER_DAY).toISOString().slice(0, 10);
}

/**
 * Computes readiness across the curated travel scenarios (defaulting to the
 * eight travel-scenario unit slugs from `seed.json`).
 *
 * Projects a date to reach `targetRatio` (default 0.8 = 80%) using the pace
 * over the last 14 days of known-card gain. Returns `null` when fewer than
 * 14 days of history exist, when the pace is non-positive, or when the
 * target has already been reached.
 */
export function computeTripReadiness(input: ComputeTripReadinessInput): TripReadinessSnapshot {
  const slugs = input.scenarioSlugs ?? TRAVEL_SCENARIO_SLUGS;
  const slugSet = new Set(slugs);
  const bySlug = new Map<string, Set<string>>();

  for (const slug of slugs) {
    bySlug.set(slug, new Set());
  }

  const seenCards = new Set<string>();
  let total = 0;
  let known = 0;

  for (const ref of input.scenarioCards) {
    if (!slugSet.has(ref.unitSlug)) continue;
    const unitSet = bySlug.get(ref.unitSlug)!;
    unitSet.add(ref.cardId);

    if (!seenCards.has(ref.cardId)) {
      seenCards.add(ref.cardId);
      total += 1;
      if (input.knownCardIds.has(ref.cardId)) {
        known += 1;
      }
    }
  }

  const byUnit: UnitReadiness[] = slugs.map((unitSlug) => {
    const unitSet = bySlug.get(unitSlug)!;
    const unitTotal = unitSet.size;
    let unitKnown = 0;
    for (const cardId of unitSet) {
      if (input.knownCardIds.has(cardId)) unitKnown += 1;
    }
    return {
      unitSlug,
      known: unitKnown,
      total: unitTotal,
      ratio: unitTotal === 0 ? 0 : unitKnown / unitTotal,
    };
  });

  const ratio = total === 0 ? 0 : known / total;
  const percent = Math.round(ratio * 100);
  const targetRatio = input.targetRatio ?? DEFAULT_TRIP_TARGET_RATIO;

  const projectedDate = computeProjectedDate(known, total, targetRatio, input.knownHistory ?? []);

  return {
    known,
    total,
    ratio,
    percent,
    byUnit,
    projectedDate,
  };
}

function computeProjectedDate(
  known: number,
  total: number,
  targetRatio: number,
  history: readonly KnownHistoryPoint[]
): string | null {
  if (total === 0) return null;
  const targetCount = Math.ceil(total * targetRatio);
  if (known >= targetCount) return null;
  if (history.length < 2) return null;

  const sorted = [...history].sort((a, b) => a.day.localeCompare(b.day));
  const first = sorted[0]!;
  const latest = sorted[sorted.length - 1]!;
  const totalSpanDays = Math.round(
    (parseCalendarDayUtc(latest.day) - parseCalendarDayUtc(first.day)) / MS_PER_DAY
  );
  if (totalSpanDays < TRIP_PROJECTION_MIN_DAYS - 1) return null;

  const windowStartDay = shiftCalendarDay(latest.day, -(TRIP_PROJECTION_MIN_DAYS - 1));
  const baseline =
    sorted.find((point) => point.day >= windowStartDay) ?? sorted[sorted.length - 1]!;
  const spanDays = Math.round(
    (parseCalendarDayUtc(latest.day) - parseCalendarDayUtc(baseline.day)) / MS_PER_DAY
  );
  if (spanDays <= 0) return null;

  const gain = latest.knownCount - baseline.knownCount;
  if (gain <= 0) return null;

  const pacePerDay = gain / spanDays;
  const remaining = targetCount - known;
  const daysNeeded = Math.ceil(remaining / pacePerDay);
  return shiftCalendarDay(latest.day, daysNeeded);
}
