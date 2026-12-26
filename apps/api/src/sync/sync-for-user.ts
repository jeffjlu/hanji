import {
  findCardEvents,
  findStoredEventsByUserId,
  findUserCardStatesByUserId,
  findUserCardStatesSince,
  listCardProgressionRefs,
  upsertUserCard,
  type Executor,
} from '@hanji/db';
import { type ProgressSnapshot, type ReviewEventIn, type UserCardState } from '@hanji/schemas';
import { ingestEvents, type IngestInput, type IngestOutcome } from './ingest.js';
import { computeProgress, replayCard, toProgressSnapshot } from '@hanji/core';
import { toCardState, toReviewEventIn, toUserCardRow, toUserCardState } from './mappers.js';

export type SyncInput = IngestInput & { sinceSeq: number };
export type SyncOutcome = IngestOutcome & {
  cardStates: UserCardState[];
  progress: ProgressSnapshot;
};

/**
 * Picks the timezone from the most recent authoritative review event
 * (ordered by reviewedAt instant, then id). Falls back to UTC when empty.
 */
function latestEventTimeZone(events: readonly ReviewEventIn[]): string {
  if (events.length === 0) return 'UTC';
  let latest = events[0]!;
  let latestMs = Date.parse(latest.reviewedAt);
  for (let i = 1; i < events.length; i += 1) {
    const candidate = events[i]!;
    const candidateMs = Date.parse(candidate.reviewedAt);
    if (candidateMs > latestMs || (candidateMs === latestMs && candidate.id > latest.id)) {
      latest = candidate;
      latestMs = candidateMs;
    }
  }
  return latest.tz;
}

export async function syncForUser(tx: Executor, now: Date, input: SyncInput): Promise<SyncOutcome> {
  const ingest = await ingestEvents(tx, now, input);

  for (const cardId of ingest.affectedCardIds) {
    const dbEvents = await findCardEvents(tx, input.userId, cardId);
    const events: ReviewEventIn[] = dbEvents.map(toReviewEventIn);
    const state = await replayCard(events);
    if (state === null) continue;
    const lastSeq = Math.max(...dbEvents.map((e) => e.userSeq));
    const row = toUserCardRow(input.userId, state, lastSeq);
    await upsertUserCard(tx, row);
  }

  const [dbCardStates, dbAllEvents, dbAllUserCards, cardRefs] = await Promise.all([
    findUserCardStatesSince(tx, input.userId, input.sinceSeq),
    findStoredEventsByUserId(tx, input.userId),
    findUserCardStatesByUserId(tx, input.userId),
    listCardProgressionRefs(tx),
  ]);

  const cardStates = dbCardStates.map(toUserCardState);
  const allEvents = dbAllEvents.map(toReviewEventIn);
  const allUserCards = dbAllUserCards.map(toCardState);
  const cardKinds = new Map(cardRefs.map((ref) => [ref.cardId, ref.kind]));
  const scenarioCards = cardRefs.map((ref) => ({ cardId: ref.cardId, unitSlug: ref.unitSlug }));

  const report = await computeProgress({
    events: allEvents,
    userCards: allUserCards,
    now,
    tz: latestEventTimeZone(allEvents),
    cardKinds,
    scenarioCards,
  });

  return {
    ...ingest,
    cardStates,
    progress: toProgressSnapshot(report),
  };
}
