import {
  buildSession,
  createSession,
  type CardState,
  type QueueItem,
  type SessionState,
} from '@hanji/core';
import type { CardDto, UserCardState } from '@hanji/schemas';

export type StartSessionInput = {
  now: Date;
  tz: string;
  seed: number;
  cards: readonly CardDto[];
  userCards: readonly UserCardState[];
  newPerDay: number;
  retention?: number;
  responseHistory?: Readonly<Record<string, readonly number[]>>;
};

/** Drops the sync cursor: core's card state has no use for it. */
export function toCardState({ lastSeq: _lastSeq, ...state }: UserCardState): CardState {
  return state;
}

/**
 * Builds the queue with core's session builder and wraps it in a session.
 * The queue is empty when there is nothing to review.
 */
export function startSession(input: StartSessionInput): SessionState {
  const userCards = input.userCards.map(toCardState);
  const built = buildSession({
    now: input.now,
    tz: input.tz,
    seed: input.seed,
    content: [...input.cards],
    userCards,
    newPerDay: input.newPerDay,
    ...(input.retention !== undefined ? { retention: input.retention } : {}),
  });

  const byId = new Map(input.cards.map((card) => [card.id, card]));
  const queue: QueueItem[] = [];
  for (const item of built.queue) {
    const card = byId.get(item.cardId);
    // A due card whose content is missing cannot be shown. Skip it rather than fail the session.
    if (card) queue.push({ card, isNew: item.isNew });
  }

  const introSeenIds = new Set<string>();
  for (const state of userCards) {
    const card = byId.get(state.cardId);
    if (card) introSeenIds.add(card.entry?.id ?? card.kanji?.id ?? card.id);
  }

  return createSession(
    queue,
    new Map(userCards.map((state) => [state.cardId, state])),
    input.responseHistory,
    introSeenIds
  );
}
