import { eq } from 'drizzle-orm';
import { replayCard, type CardState } from '@hanji/core';
import type { ReviewEventIn } from '@hanji/schemas';
import type { Database } from './client.js';
import {
  appUser,
  reviewEvent,
  userCard,
  type NewUserCard,
  type ReviewEvent,
  type UserCard,
} from './schema/index.js';
import { lockUserById } from './queries/users.js';
import { upsertUserCard } from './queries/user-card.js';
import type { Executor } from './queries/executor.js';

export type CardDrift =
  | { kind: 'missing'; userId: string; cardId: string; expected: NewUserCard }
  | { kind: 'orphan'; userId: string; cardId: string; actual: UserCard }
  | {
      kind: 'mismatch';
      userId: string;
      cardId: string;
      fields: string[];
      expected: NewUserCard;
      actual: UserCard;
    };

export type VerifyCardsResult = {
  usersChecked: number;
  cardsChecked: number;
  drifts: CardDrift[];
  rebuilt: boolean;
};

function toReviewEventIn(row: ReviewEvent): ReviewEventIn {
  return {
    id: row.id,
    cardId: row.cardId,
    reviewedAt: row.reviewedAt.toISOString(),
    tz: row.tz,
    retention: row.retention,
    rating: row.rating,
    responseMs: row.responseMs,
    correct: row.correct,
    hintUsed: row.hintUsed,
  };
}

function toNewUserCard(
  userId: string,
  cardId: string,
  state: CardState,
  events: ReviewEvent[]
): NewUserCard {
  let firstReview = events[0]!.reviewedAt;
  let lastReview = events[0]!.reviewedAt;
  let lastSeq = events[0]!.userSeq;
  let correctReps = 0;

  for (const e of events) {
    if (e.reviewedAt.getTime() < firstReview.getTime()) firstReview = e.reviewedAt;
    if (e.reviewedAt.getTime() > lastReview.getTime()) lastReview = e.reviewedAt;
    if (e.userSeq > lastSeq) lastSeq = e.userSeq;
    if (e.correct) correctReps += 1;
  }

  return {
    userId,
    cardId,
    state: state.state,
    due: new Date(state.due),
    stability: state.stability,
    difficulty: state.difficulty,
    reps: state.reps,
    lapses: state.lapses,
    lastReview,
    lastSeq,
    correctReps,
    firstReview,
    scheduledDays: state.scheduledDays,
    learningStep: state.learningStep,
  };
}

function diffCard(expected: NewUserCard, actual: UserCard): string[] {
  const fields: string[] = [];
  const eqFloat = (a: number, b: number) => Math.abs(a - b) <= 1e-9;
  const eqDate = (a: Date, b: Date) => a.getTime() === b.getTime();

  if (expected.state !== actual.state) fields.push('state');
  if (!eqDate(expected.due, actual.due)) fields.push('due');
  if (!eqFloat(expected.stability, actual.stability)) fields.push('stability');
  if (!eqFloat(expected.difficulty, actual.difficulty)) fields.push('difficulty');
  if (expected.reps !== actual.reps) fields.push('reps');
  if (expected.lapses !== actual.lapses) fields.push('lapses');
  if (!eqDate(expected.lastReview, actual.lastReview)) fields.push('lastReview');
  if (expected.lastSeq !== actual.lastSeq) fields.push('lastSeq');
  if (expected.correctReps !== actual.correctReps) fields.push('correctReps');
  if (!eqDate(expected.firstReview, actual.firstReview)) fields.push('firstReview');
  if (expected.scheduledDays !== actual.scheduledDays) fields.push('scheduledDays');
  if (expected.learningStep !== actual.learningStep) fields.push('learningStep');

  return fields;
}

async function computeUserDrifts(
  executor: Executor,
  userId: string
): Promise<{ cardsChecked: number; drifts: CardDrift[]; expectedRows: NewUserCard[] }> {
  const events = await executor.select().from(reviewEvent).where(eq(reviewEvent.userId, userId));

  const storedCards = await executor.select().from(userCard).where(eq(userCard.userId, userId));

  const eventsByCard = new Map<string, ReviewEvent[]>();
  for (const ev of events) {
    const list = eventsByCard.get(ev.cardId) ?? [];
    list.push(ev);
    eventsByCard.set(ev.cardId, list);
  }

  const storedByCard = new Map<string, UserCard>();
  for (const row of storedCards) {
    storedByCard.set(row.cardId, row);
  }

  const drifts: CardDrift[] = [];
  const expectedRows: NewUserCard[] = [];

  for (const [cardId, cardEvents] of eventsByCard) {
    const state = await replayCard(cardEvents.map(toReviewEventIn));
    if (!state) continue;

    const expected = toNewUserCard(userId, cardId, state, cardEvents);
    expectedRows.push(expected);

    const actual = storedByCard.get(cardId);
    if (!actual) {
      drifts.push({ kind: 'missing', userId, cardId, expected });
    } else {
      const fields = diffCard(expected, actual);
      if (fields.length > 0) {
        drifts.push({ kind: 'mismatch', userId, cardId, fields, expected, actual });
      }
    }
  }

  for (const [cardId, actual] of storedByCard) {
    if (!eventsByCard.has(cardId)) {
      drifts.push({ kind: 'orphan', userId, cardId, actual });
    }
  }

  return { cardsChecked: expectedRows.length, drifts, expectedRows };
}

export async function verifyCards(
  db: Database,
  options: { rebuild?: boolean } = {}
): Promise<VerifyCardsResult> {
  const users = await db.select({ id: appUser.id }).from(appUser);
  const allDrifts: CardDrift[] = [];
  let cardsChecked = 0;

  for (const { id: userId } of users) {
    if (options.rebuild) {
      await db.transaction(async (tx) => {
        // Take the same per-user row lock used by /sync so concurrent writes cannot race.
        await lockUserById(tx, userId);
        const { cardsChecked: count, drifts, expectedRows } = await computeUserDrifts(tx, userId);
        cardsChecked += count;
        allDrifts.push(...drifts);

        // Never update review_event; only rebuild user_card from it.
        await tx.delete(userCard).where(eq(userCard.userId, userId));
        for (const row of expectedRows) {
          await upsertUserCard(tx, row);
        }
      });
    } else {
      const { cardsChecked: count, drifts } = await computeUserDrifts(db, userId);
      cardsChecked += count;
      allDrifts.push(...drifts);
    }
  }

  return {
    usersChecked: users.length,
    cardsChecked,
    drifts: allDrifts,
    rebuilt: Boolean(options.rebuild),
  };
}
