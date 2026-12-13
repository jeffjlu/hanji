import Dexie from 'dexie';
import type { CardState } from '@hanji/core';
import type { Rejected, ReviewEventIn } from '@hanji/schemas';
import type { HanjiDb } from './db';

/** Response times kept per card kind, for the median the grading rule uses. */
export const RESPONSE_SAMPLES_KEPT = 50;

export type Acknowledgement = { accepted: readonly string[]; rejected: Rejected };

export type Outbox = {
  /**
   * Stores a review as a draft and the card's new state, in one transaction.
   * Called again with the same id (Easy), it amends the draft. A finalized event cannot be amended.
   */
  commit(event: ReviewEventIn, nextState: CardState): Promise<void>;
  /** Marks a draft ready to send, and records its response time for `cardKind`. */
  finalize(id: string, cardKind: string): Promise<void>;
  /** Ready events in the order they were committed. Drafts are never returned. */
  pending(limit?: number): Promise<ReviewEventIn[]>;
  /** Accepted events leave the outbox. Rejected ones move to the `rejected` table. Nothing is dropped. */
  acknowledge(ack: Acknowledgement, at: string): Promise<void>;
  /** Every event the server has not answered for, drafts included. */
  pendingCount(): Promise<number>;
  /** Promotes drafts left by a page load that no longer exists. Returns how many. */
  recoverDrafts(): Promise<number>;
  responseHistory(): Promise<Record<string, number[]>>;
};

export function outboxRepo(db: HanjiDb): Outbox {
  return {
    async commit(event, nextState) {
      if (nextState.cardId !== event.cardId) {
        throw new Error("The card state does not belong to the event's card");
      }
      await db.transaction('rw', db.outbox, db.userCards, async () => {
        const existing = await db.outbox.where('id').equals(event.id).first();
        if (existing) {
          if (existing.status !== 'draft') {
            throw new Error(`Event ${event.id} was already finalized and cannot be amended`);
          }
          await db.outbox.update(existing.n!, { event });
        } else {
          await db.outbox.add({
            id: event.id,
            status: 'draft',
            cardId: event.cardId,
            event,
            createdAt: event.reviewedAt,
          });
        }
        const previous = await db.userCards.get(event.cardId);
        await db.userCards.put({ ...nextState, lastSeq: previous?.lastSeq ?? 0, dirty: 1 });
      });
    },

    async finalize(id, cardKind) {
      await db.transaction('rw', db.outbox, db.responseTimes, async () => {
        const row = await db.outbox.where('id').equals(id).first();
        if (!row) throw new Error(`Event ${id} is not in the outbox`);
        if (row.status === 'ready') return; // harmless twice, and the sample must not count twice
        await db.outbox.update(row.n!, { status: 'ready' });
        const samples = (await db.responseTimes.get(cardKind))?.values ?? [];
        await db.responseTimes.put({
          kind: cardKind,
          values: [...samples, row.event.responseMs].slice(-RESPONSE_SAMPLES_KEPT),
        });
      });
    },

    async pending(limit) {
      let query = db.outbox
        .where('[status+n]')
        .between(['ready', Dexie.minKey], ['ready', Dexie.maxKey]);
      if (limit !== undefined) query = query.limit(limit);
      return (await query.toArray()).map((row) => row.event);
    },

    async acknowledge({ accepted, rejected }, at) {
      const reasons = new Map(rejected.map((r) => [r.id, r.reason]));
      await db.transaction('rw', db.outbox, db.rejected, async () => {
        for (const id of [...accepted, ...reasons.keys()]) {
          const row = await db.outbox.where('id').equals(id).first();
          if (!row) continue;
          const reason = reasons.get(id);
          if (reason) await db.rejected.put({ id, event: row.event, reason, rejectedAt: at });
          await db.outbox.delete(row.n!);
        }
      });
    },

    pendingCount: () => db.outbox.count(),

    recoverDrafts: () => db.outbox.where('status').equals('draft').modify({ status: 'ready' }),

    async responseHistory() {
      const rows = await db.responseTimes.toArray();
      return Object.fromEntries(rows.map((row) => [row.kind, row.values]));
    },
  };
}
