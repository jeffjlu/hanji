import {
  applyReview,
  computeReviewXp,
  dedupeAndSort,
  type CardState,
  type Scheduler,
} from '@hanji/core';
import type { ReviewEventIn } from '@hanji/schemas';

/**
 * Computes XP earned by the finalized events of a single session, matching
 * core's `computeXpLedger` rules: only due, previously reviewed cards answered
 * correctly earn `computeReviewXp(stateBefore.stability)`.
 */
export function computeSessionXp(
  initialCardStates: ReadonlyMap<string, CardState>,
  events: readonly ReviewEventIn[],
  getScheduler: (retention: number) => Scheduler
): number {
  const sorted = dedupeAndSort(events);
  if (sorted.length === 0) return 0;

  const stateByCard = new Map(initialCardStates);
  let totalXp = 0;

  for (const event of sorted) {
    const stateBefore = stateByCard.get(event.cardId) ?? null;
    const isDue =
      stateBefore !== null && Date.parse(event.reviewedAt) >= Date.parse(stateBefore.due);

    if (isDue && event.correct) {
      totalXp += computeReviewXp(stateBefore.stability);
    }

    stateByCard.set(event.cardId, applyReview(stateBefore, event, getScheduler));
  }

  return totalXp;
}
