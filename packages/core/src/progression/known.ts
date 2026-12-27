import { type CARD_KINDS } from '@hanji/schemas';
import { type CardState } from '../fsrs/card-state.js';
import { createScheduler, type Scheduler } from '../fsrs/scheduler.js';
import { DEFAULT_RETENTION } from '../constants.js';
import { KNOWN_MIN_RETRIEVABILITY, KNOWN_MIN_STABILITY_DAYS, MS_PER_DAY } from './constants.js';

export type ProgressionCardKind = (typeof CARD_KINDS)[number];

export type KnownThresholds = {
  minStabilityDays?: number;
  minRetrievability?: number;
};

export type KnownCounts = {
  knownCount: number;
  knownCardIds: string[];
  knownWords: number;
  knownKanji: number;
  knownEquivalents: number;
};

/**
 * Returns the FSRS retrievability of `card` at instant `now` (in `[0, 1]`).
 * New cards or cards with non-positive stability return `0`.
 */
export function cardRetrievability(card: CardState, now: Date, scheduler: Scheduler): number {
  if (card.state === 'New' || card.stability <= 0) return 0;
  const elapsedDays = Math.max(0, (now.getTime() - Date.parse(card.lastReview)) / MS_PER_DAY);
  return scheduler.model.forgettingCurve(
    { stability: card.stability, difficulty: card.difficulty },
    elapsedDays
  );
}

/**
 * Returns true when `card` is in the `Review` state, has stability at least
 * `minStabilityDays` (default 21), and has current retrievability at `now`
 * at least `minRetrievability` (default 0.8).
 */
export function isCardKnown(
  card: CardState,
  now: Date,
  scheduler: Scheduler,
  thresholds: KnownThresholds = {}
): boolean {
  const minStabilityDays = thresholds.minStabilityDays ?? KNOWN_MIN_STABILITY_DAYS;
  const minRetrievability = thresholds.minRetrievability ?? KNOWN_MIN_RETRIEVABILITY;
  if (card.state !== 'Review') return false;
  if (card.stability < minStabilityDays) return false;
  return cardRetrievability(card, now, scheduler) >= minRetrievability;
}

export type ComputeKnownOptions = KnownThresholds & {
  /** Optional map of cardId -> card kind for word vs. kanji equivalence scoring. */
  cardKinds?: ReadonlyMap<string, ProgressionCardKind>;
  /** FSRS retention parameter used to obtain the forgetting-curve scheduler. */
  retention?: number;
};

/**
 * Computes known cards, known words, known kanji, and known-word equivalents
 * (`knownWords + 0.5 * knownKanji`) at instant `now`.
 *
 * When `cardKinds` is omitted, `knownEquivalents` falls back to `knownCount`.
 */
export async function computeKnownCounts(
  userCards: readonly CardState[],
  now: Date,
  options: ComputeKnownOptions = {}
): Promise<KnownCounts> {
  const scheduler = await createScheduler(options.retention ?? DEFAULT_RETENTION);
  const knownCardIds: string[] = [];
  let knownWords = 0;
  let knownKanji = 0;

  for (const card of userCards) {
    if (!isCardKnown(card, now, scheduler, options)) continue;
    knownCardIds.push(card.cardId);

    const kind = options.cardKinds?.get(card.cardId);
    if (kind === 'recognition') {
      knownWords += 1;
    } else if (kind === 'kanji') {
      knownKanji += 1;
    }
  }

  knownCardIds.sort();

  const knownCount = knownCardIds.length;
  const knownEquivalents = options.cardKinds ? knownWords + 0.5 * knownKanji : knownCount;

  return {
    knownCount,
    knownCardIds,
    knownWords,
    knownKanji,
    knownEquivalents,
  };
}
