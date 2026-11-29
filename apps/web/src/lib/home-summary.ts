import { buildSession, type CardState } from '@hanji/core';
import type { CardDto } from '@hanji/schemas';

export type HomeSummary = {
  now: Date;
  newPerDay: number;
  /** Straight from core's session builder. No counting happens in the UI. */
  counts: { due: number; newCards: number; introducedToday: number };
  /** True when a session would contain at least one card. */
  canStart: boolean;
  /** A session can start, but new cards are held back. */
  notice: 'backlog' | 'cap' | null;
  /** Why a session cannot start. Null when it can. */
  emptyReason: 'no-content' | 'cap' | 'caught-up' | null;
  /** The soonest future due time among reviewed cards, if any. */
  nextDue: Date | null;
};

export type HomeSummaryInput = {
  now: Date;
  tz: string;
  content: CardDto[];
  userCards: CardState[];
  newPerDay: number;
};

/**
 * Describes what the learner can do right now. All scheduling rules (cap,
 * backlog guard, production unlocks) come from `buildSession`; this only
 * interprets its result for the Home screen.
 */
export function summarizeHome(input: HomeSummaryInput): HomeSummary {
  const { now, tz, content, userCards, newPerDay } = input;
  // The seed only changes queue order, never the counts, so a fixed one is fine here.
  const session = buildSession({ now, tz, seed: 0, content, userCards, newPerDay });

  const canStart = session.queue.length > 0;

  let emptyReason: HomeSummary['emptyReason'] = null;
  if (!canStart) {
    if (content.length === 0) emptyReason = 'no-content';
    else if (session.blockedReason === 'cap') emptyReason = 'cap';
    else emptyReason = 'caught-up';
  }

  return {
    now,
    newPerDay,
    counts: session.counts,
    canStart,
    notice: canStart ? session.blockedReason : null,
    emptyReason,
    nextDue: nextDueAfter(now, userCards),
  };
}

function nextDueAfter(now: Date, userCards: CardState[]): Date | null {
  const nowMs = now.getTime();
  let soonest: number | null = null;
  for (const card of userCards) {
    if (card.state === 'New') continue;
    const due = Date.parse(card.due);
    if (due > nowMs && (soonest === null || due < soonest)) soonest = due;
  }
  return soonest === null ? null : new Date(soonest);
}
