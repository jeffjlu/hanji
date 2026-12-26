import { mergeServerState, sameCardState } from '@hanji/core';
import type { ProgressSnapshot, UserCardState } from '@hanji/schemas';
import type { HanjiDb, UserCardRow } from './db';

export type ServerStates = {
  cardStates: UserCardState[];
  serverSeq: number;
  progress?: ProgressSnapshot;
};

export type MergeResult = {
  /** Rows written (new, or changed by the server). Identical rows are not rewritten. */
  applied: number;
  /** Cards that kept their local state. */
  kept: number;
  /** Full pull only: dirty cards with nothing pending that the server has no record of. Deleted. */
  dropped: string[];
  /** Dirty cards where the server state differed from the local one. The server won. */
  divergent: string[];
  /** The cursor after the merge. */
  sinceSeq: number;
};

const toState = ({ dirty: _dirty, ...state }: UserCardRow): UserCardState => state;

export function userCardsRepo(db: HanjiDb) {
  return {
    /** Every card state, without the local `dirty` flag. */
    async readUserCards(): Promise<UserCardState[]> {
      return (await db.userCards.toArray()).map(toState);
    },

    /** Undefined until a server response has been merged: "no cards" is not yet known. */
    async readSyncedUserCards(): Promise<UserCardState[] | undefined> {
      return db.transaction('r', db.userCards, db.meta, async () => {
        if ((await db.meta.get('sinceSeq')) === undefined) return undefined;
        return (await db.userCards.toArray()).map(toState);
      });
    },

    /** Dirty cards whose events have all been acknowledged: they wait for the server's state. */
    async dirtyCardsWithoutPending(): Promise<string[]> {
      return db.transaction('r', db.userCards, db.outbox, async () => {
        const pending = new Set((await db.outbox.orderBy('cardId').uniqueKeys()) as string[]);
        const dirty = (await db.userCards.where('dirty').equals(1).primaryKeys()) as string[];
        return dirty.filter((id) => !pending.has(id));
      });
    },

    /**
     * Merges a sync response into the local card states and advances the cursor,
     * in one transaction: states and cursor commit together or not at all.
     * "Pending" is read inside the transaction, so a review committed a moment
     * ago is never overwritten.
     *
     * With `fullPull` (sinceSeq 0, no events) the response is the server's complete
     * picture, so a dirty card with nothing pending that is missing from it is a
     * card the server never accepted. Its local state is deleted and the card is
     * New again.
     */
    async applyServerStates(
      { cardStates, serverSeq, progress }: ServerStates,
      { fullPull = false }: { fullPull?: boolean } = {}
    ): Promise<MergeResult> {
      const result = await db.transaction('rw', db.userCards, db.outbox, db.meta, async () => {
        const pending = new Set((await db.outbox.orderBy('cardId').uniqueKeys()) as string[]);
        const out: MergeResult = { applied: 0, kept: 0, dropped: [], divergent: [], sinceSeq: 0 };
        const seen = new Set<string>();

        for (const incoming of cardStates) {
          seen.add(incoming.cardId);
          const local = await db.userCards.get(incoming.cardId);
          const decision = mergeServerState(
            local && { lastSeq: local.lastSeq, dirty: local.dirty === 1 },
            incoming,
            pending.has(incoming.cardId)
          );
          if (decision === 'keep-local') {
            out.kept += 1;
            continue;
          }
          const identical =
            local !== undefined &&
            local.dirty === 0 &&
            local.lastSeq === incoming.lastSeq &&
            sameCardState(local, incoming);
          if (identical) continue; // avoid waking live queries for nothing

          if (local?.dirty === 1 && !sameCardState(local, incoming))
            out.divergent.push(incoming.cardId);
          await db.userCards.put({ ...incoming, dirty: 0 as const });
          out.applied += 1;
        }

        if (fullPull) {
          for (const id of (await db.userCards
            .where('dirty')
            .equals(1)
            .primaryKeys()) as string[]) {
            if (seen.has(id) || pending.has(id)) continue;
            await db.userCards.delete(id);
            out.dropped.push(id);
          }
        }

        const current = ((await db.meta.get('sinceSeq'))?.value as number | undefined) ?? 0;
        out.sinceSeq = Math.max(current, serverSeq);
        await db.meta.put({ key: 'sinceSeq', value: out.sinceSeq });

        if (out.divergent.length > 0) {
          const total = ((await db.meta.get('divergences'))?.value as number | undefined) ?? 0;
          await db.meta.put({ key: 'divergences', value: total + out.divergent.length });
        }

        if (progress !== undefined) {
          await db.meta.put({ key: 'progress', value: progress });
        }
        return out;
      });

      if (import.meta.env.DEV && result.divergent.length > 0) {
        console.warn('Server card state differed from the local one for', result.divergent);
      }
      return result;
    },
  };
}
