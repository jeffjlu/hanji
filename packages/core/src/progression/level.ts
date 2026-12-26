import { LEVEL_BASE_EQUIVALENTS, LEVEL_GROWTH_FACTOR, MAX_LEVEL } from './constants.js';

export type LevelSnapshot = {
  level: number;
  knownEquivalents: number;
  currentLevelThreshold: number;
  nextLevelThreshold: number | null;
  progressToNext: number;
};

/**
 * Known-word equivalents required for level `n`: `50 * 1.2^(n - 1)`.
 */
export function levelThreshold(level: number): number {
  if (level < 1) {
    throw new Error(`Expected level >= 1, received ${level}`);
  }
  return LEVEL_BASE_EQUIVALENTS * LEVEL_GROWTH_FACTOR ** (level - 1);
}

/**
 * Maps known-word equivalents to a level in `1..MAX_LEVEL` (30).
 * Falls if items are forgotten; cannot be bought with XP.
 */
export function computeLevel(knownEquivalents: number): LevelSnapshot {
  const safeEquivalents = Math.max(0, knownEquivalents);

  let level = 1;
  for (let n = 2; n <= MAX_LEVEL; n += 1) {
    if (safeEquivalents >= levelThreshold(n)) {
      level = n;
    } else {
      break;
    }
  }

  if (level === MAX_LEVEL) {
    return {
      level,
      knownEquivalents: safeEquivalents,
      currentLevelThreshold: levelThreshold(MAX_LEVEL),
      nextLevelThreshold: null,
      progressToNext: 1,
    };
  }

  const currentLevelThreshold = level === 1 ? 0 : levelThreshold(level);
  const nextLevelThreshold = levelThreshold(level + 1);
  const span = nextLevelThreshold - currentLevelThreshold;
  const progressToNext = Math.min(1, Math.max(0, (safeEquivalents - currentLevelThreshold) / span));

  return {
    level,
    knownEquivalents: safeEquivalents,
    currentLevelThreshold,
    nextLevelThreshold,
    progressToNext,
  };
}
