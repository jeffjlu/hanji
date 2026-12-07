import { type CardState } from '../fsrs/card-state.js';

export type MergeDecision = 'keep-local' | 'take-server';

export type LocalCardMeta = { lastSeq: number; dirty: boolean };

/**
 * Decides what to do with a server card state that arrives for a card the
 * device may already have changed.
 *
 * - A dirty card with unsent events keeps its local state. The server has not
 *   seen those reviews, so its state would roll them back.
 * - A local row with a newer `lastSeq` than the incoming one keeps its state
 *   (a slow, out-of-order response must not roll a card back).
 * - Otherwise the server wins, including a dirty card whose events the server
 *   has already acknowledged.
 */
export function mergeServerState(
  local: LocalCardMeta | undefined,
  incoming: { lastSeq: number },
  hasPendingEvents: boolean
): MergeDecision {
  if (local === undefined) return 'take-server';
  if (local.dirty && hasPendingEvents) return 'keep-local';
  if (local.lastSeq > incoming.lastSeq) return 'keep-local';
  return 'take-server';
}

export const CARD_STATE_FIELDS = [
  'cardId',
  'state',
  'due',
  'stability',
  'difficulty',
  'reps',
  'lapses',
  'lastReview',
  'correctReps',
  'firstReview',
  'scheduledDays',
  'learningStep',
] as const satisfies readonly (keyof CardState)[];

/** True when two card states agree on every scheduling field. Ignores `lastSeq`. */
export function sameCardState(a: CardState, b: CardState): boolean {
  return CARD_STATE_FIELDS.every((field) => a[field] === b[field]);
}
