import {
  computeLevel,
  computeTripReadiness,
  isCardKnown,
  type CardState,
  type Scheduler,
  type ScenarioCardRef,
} from '@hanji/core';
import type { CardDto, ProgressSnapshot, UnitDto } from '@hanji/schemas';

export type UnitProgressItem = {
  id: string;
  slug: string;
  title: string;
  known: number;
  total: number;
  ratio: number;
  percent: number;
};

export type HomeProgressOverview = {
  level: number;
  xp: number | null;
  streak: number | null;
  knownCount: number;
  tripReadiness: {
    ratio: number;
    percent: number;
    known: number;
    total: number;
    hasScenarios: boolean;
  };
  units: UnitProgressItem[];
};

export type BuildHomeProgressInput = {
  now: Date;
  units: readonly UnitDto[];
  cards: readonly CardDto[];
  cardUnitIds: Readonly<Record<string, string>>;
  userCards: readonly CardState[];
  scheduler: Scheduler;
  cachedProgress?: ProgressSnapshot;
};

/**
 * Combines core's known/level/trip-readiness calculations with the cached
 * server `ProgressSnapshot` (when available) for the Home overview.
 */
export function buildHomeProgress(input: BuildHomeProgressInput): HomeProgressOverview {
  const { now, units, cards, cardUnitIds, userCards, scheduler, cachedProgress } = input;

  const knownCardIds = new Set<string>();
  for (const state of userCards) {
    if (isCardKnown(state, now, scheduler)) {
      knownCardIds.add(state.cardId);
    }
  }

  const cardById = new Map<string, CardDto>();
  for (const card of cards) cardById.set(card.id, card);

  let knownWords = 0;
  let knownKanji = 0;
  for (const cardId of knownCardIds) {
    const kind = cardById.get(cardId)?.kind;
    if (kind === 'recognition') knownWords += 1;
    else if (kind === 'kanji') knownKanji += 1;
  }
  const knownEquivalents = knownWords + 0.5 * knownKanji;

  const unitById = new Map<string, UnitDto>();
  const unitCounts = new Map<string, { total: number; known: number }>();
  for (const unit of units) {
    unitById.set(unit.id, unit);
    unitCounts.set(unit.id, { total: 0, known: 0 });
  }

  const scenarioCards: ScenarioCardRef[] = [];
  for (const card of cards) {
    const unitId = cardUnitIds[card.id];
    if (!unitId) continue;

    const bucket = unitCounts.get(unitId);
    if (bucket) {
      bucket.total += 1;
      if (knownCardIds.has(card.id)) bucket.known += 1;
    }

    const unit = unitById.get(unitId);
    if (unit) {
      scenarioCards.push({ cardId: card.id, unitSlug: unit.slug });
    }
  }

  const unitProgress: UnitProgressItem[] = units.map((unit) => {
    const counts = unitCounts.get(unit.id) ?? { total: 0, known: 0 };
    const ratio = counts.total === 0 ? 0 : counts.known / counts.total;
    return {
      id: unit.id,
      slug: unit.slug,
      title: unit.title,
      known: counts.known,
      total: counts.total,
      ratio,
      percent: Math.round(ratio * 100),
    };
  });

  const readiness = computeTripReadiness({ knownCardIds, scenarioCards });
  const tripRatio = cachedProgress ? cachedProgress.tripReadiness : readiness.ratio;
  const localLevel = computeLevel(knownEquivalents).level;

  return {
    level: cachedProgress ? cachedProgress.level : localLevel,
    xp: cachedProgress ? cachedProgress.xp : null,
    streak: cachedProgress ? cachedProgress.streak : null,
    knownCount: cachedProgress ? cachedProgress.knownCount : knownCardIds.size,
    tripReadiness: {
      ratio: tripRatio,
      percent: Math.round(tripRatio * 100),
      known: readiness.known,
      total: readiness.total,
      hasScenarios: readiness.total > 0,
    },
    units: unitProgress,
  };
}
