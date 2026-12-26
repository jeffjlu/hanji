import { type ProgressSnapshot, type ReviewEventIn } from '@hanji/schemas';
import { type CardState } from '../fsrs/card-state.js';
import { computeKnownCounts, type ProgressionCardKind } from './known.js';
import { computeLevel, type LevelSnapshot } from './level.js';
import { computeStreak, type StreakSnapshot } from './streak.js';
import {
  computeTripReadiness,
  type KnownHistoryPoint,
  type ScenarioCardRef,
  type TripReadinessSnapshot,
} from './trip-readiness.js';
import { computeXpLedger, type XpLedger } from './xp.js';

export type ProgressReport = {
  xp: number;
  weeklyXp: number;
  level: number;
  levelDetail: LevelSnapshot;
  streak: StreakSnapshot;
  knownCount: number;
  knownWords: number;
  knownKanji: number;
  tripReadiness: TripReadinessSnapshot;
  xpLedger: XpLedger;
};

/**
 * Projects a detailed `ProgressReport` onto the compact `ProgressSnapshot`
 * wire DTO defined in `@hanji/schemas`.
 */
export function toProgressSnapshot(report: ProgressReport): ProgressSnapshot {
  return {
    xp: report.xp,
    level: report.level,
    streak: report.streak.current,
    knownCount: report.knownCount,
    tripReadiness: report.tripReadiness.ratio,
  };
}

export type ComputeProgressInput = {
  events: readonly ReviewEventIn[];
  userCards: readonly CardState[];
  now: Date;
  tz: string;
  cardKinds?: ReadonlyMap<string, ProgressionCardKind>;
  scenarioCards?: readonly ScenarioCardRef[];
  scenarioSlugs?: readonly string[];
  knownHistory?: readonly KnownHistoryPoint[];
  minStabilityDays?: number;
  minRetrievability?: number;
  minReviewsPerDay?: number;
  retention?: number;
  targetRatio?: number;
};

/**
 * Computes the complete, deterministic, replay-safe learner progression report.
 */
export async function computeProgress(input: ComputeProgressInput): Promise<ProgressReport> {
  const [xpLedger, known] = await Promise.all([
    computeXpLedger(input.events, { now: input.now, tz: input.tz }),
    computeKnownCounts(input.userCards, input.now, {
      cardKinds: input.cardKinds,
      minStabilityDays: input.minStabilityDays,
      minRetrievability: input.minRetrievability,
      retention: input.retention,
    }),
  ]);

  const levelDetail = computeLevel(known.knownEquivalents);
  const streak = computeStreak(input.events, input.now, input.tz, input.minReviewsPerDay);
  const tripReadiness = computeTripReadiness({
    knownCardIds: new Set(known.knownCardIds),
    scenarioCards: input.scenarioCards ?? [],
    scenarioSlugs: input.scenarioSlugs,
    knownHistory: input.knownHistory,
    targetRatio: input.targetRatio,
  });

  return {
    xp: xpLedger.totalXp,
    weeklyXp: xpLedger.weeklyXp,
    level: levelDetail.level,
    levelDetail,
    streak,
    knownCount: known.knownCount,
    knownWords: known.knownWords,
    knownKanji: known.knownKanji,
    tripReadiness,
    xpLedger,
  };
}
