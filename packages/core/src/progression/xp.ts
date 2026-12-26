import { type ReviewEventIn } from '@hanji/schemas';
import { applyReview } from '../fsrs/apply-review.js';
import { type CardState } from '../fsrs/card-state.js';
import { dedupeAndSort } from '../fsrs/replay.js';
import { buildSchedulers } from '../fsrs/scheduler.js';
import { localDay } from '../time/local-day.js';
import { MAX_XP_PER_REVIEW, MS_PER_DAY } from './constants.js';

export type XpLedgerEntry = {
  eventId: string;
  cardId: string;
  reviewedAt: string;
  tz: string;
  localDay: string;
  stabilityBefore: number;
  xp: number;
};

export type XpLedger = {
  totalXp: number;
  weeklyXp: number;
  /** Awarded XP keyed deterministically by review event ID (only paid events). */
  byEventId: Record<string, number>;
  entries: XpLedgerEntry[];
};

export type ComputeXpOptions = {
  /** Reference instant for computing `weeklyXp` (last 7 local days inclusive). */
  now?: Date;
  /** Time zone for computing the 7-day `weeklyXp` window. */
  tz?: string;
};

/**
 * Computes XP for a single due review answered correctly:
 * `min(30, round(5 + 3 * log2(1 + S_before)))`.
 */
export function computeReviewXp(stabilityBefore: number): number {
  const safeStability = Math.max(0, stabilityBefore);
  return Math.min(MAX_XP_PER_REVIEW, Math.round(5 + 3 * Math.log2(1 + safeStability)));
}

/**
 * Replays review events deterministically to build an XP ledger.
 *
 * - Deduplicates by event ID (via `dedupeAndSort`) so replay never double-counts XP.
 * - Awards XP only when a card was already reviewed (`stateBefore !== null`),
 *   was due at `event.reviewedAt` (`reviewedAt >= stateBefore.due`), and was
 *   answered correctly (`event.correct === true`).
 * - Early, repeated, incorrect, or first-time (new) reviews award 0 XP.
 */
export async function computeXpLedger(
  events: readonly ReviewEventIn[],
  options: ComputeXpOptions = {}
): Promise<XpLedger> {
  const sorted = dedupeAndSort(events);
  if (sorted.length === 0) {
    return { totalXp: 0, weeklyXp: 0, byEventId: {}, entries: [] };
  }

  const getScheduler = await buildSchedulers(sorted.map((event) => event.retention));
  const stateByCard = new Map<string, CardState>();
  const byEventId: Record<string, number> = {};
  const entries: XpLedgerEntry[] = [];

  let totalXp = 0;

  for (const event of sorted) {
    const stateBefore = stateByCard.get(event.cardId) ?? null;
    const isDue =
      stateBefore !== null && Date.parse(event.reviewedAt) >= Date.parse(stateBefore.due);

    if (isDue && event.correct) {
      const xp = computeReviewXp(stateBefore.stability);
      byEventId[event.id] = xp;
      totalXp += xp;
      entries.push({
        eventId: event.id,
        cardId: event.cardId,
        reviewedAt: event.reviewedAt,
        tz: event.tz,
        localDay: localDay(new Date(event.reviewedAt), event.tz),
        stabilityBefore: stateBefore.stability,
        xp,
      });
    }

    const nextState = applyReview(stateBefore, event, getScheduler);
    stateByCard.set(event.cardId, nextState);
  }

  let weeklyXp = 0;
  if (options.now && options.tz) {
    const today = localDay(options.now, options.tz);
    const windowStart = shiftCalendarDay(today, -6);
    for (const entry of entries) {
      const entryDay = localDay(new Date(entry.reviewedAt), options.tz);
      if (entryDay >= windowStart && entryDay <= today) {
        weeklyXp += entry.xp;
      }
    }
  } else {
    weeklyXp = totalXp;
  }

  return { totalXp, weeklyXp, byEventId, entries };
}

function shiftCalendarDay(day: string, deltaDays: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const shifted = new Date(Date.UTC(y, m - 1, d) + deltaDays * MS_PER_DAY);
  return shifted.toISOString().slice(0, 10);
}
