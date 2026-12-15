import {
  MAX_EVENTS_PER_REQUEST,
  type Rejected,
  type SyncRequest,
  type SyncResponse,
} from '@hanji/schemas';
import type { Outbox } from '@/lib/store';

export type FlushDeps = {
  outbox: Pick<Outbox, 'pending' | 'acknowledge'>;
  deviceId: string;
  /** Read before every request, so each one continues from the previous response. */
  getSinceSeq: () => number | Promise<number>;
  send: (request: SyncRequest) => Promise<SyncResponse>;
  /** Called with every response, after its events have left the outbox. */
  onResponse: (response: SyncResponse) => void | Promise<void>;
  now?: () => Date;
};

/**
 * Sends ready events in batches of at most 500 until none are left.
 *
 * An event leaves the outbox only once the server answers for it: accepted
 * events (including duplicates it already holds) are deleted, rejected ones
 * move to the `rejected` table with their reason. If a request fails,
 * everything not yet answered stays pending, and calling this again resends
 * exactly those events: the server drops duplicate ids.
 *
 * The batch is acknowledged before `onResponse`, so a merge sees those events
 * as no longer pending and can take the server's state for their cards. If the
 * merge then fails, the cards stay dirty and the repair pull settles them.
 *
 * @returns The events the server rejected, so the caller can tell the learner.
 * @throws If a request fails, or if the server answers without naming any event of a batch.
 */
export async function flushOutbox(deps: FlushDeps): Promise<{ rejected: Rejected }> {
  const now = deps.now ?? (() => new Date());
  const rejected: Rejected = [];

  for (;;) {
    const events = await deps.outbox.pending(MAX_EVENTS_PER_REQUEST);
    if (events.length === 0) return { rejected };

    const response = await deps.send({
      deviceId: deps.deviceId,
      sinceSeq: await deps.getSinceSeq(),
      events,
    });

    const answered = new Set([...response.accepted, ...response.rejected.map((r) => r.id)]);
    if (!events.some((event) => answered.has(event.id))) {
      throw new Error('The server did not acknowledge any of the reviews.');
    }

    await deps.outbox.acknowledge(
      { accepted: response.accepted, rejected: response.rejected },
      now().toISOString()
    );
    rejected.push(...response.rejected);
    await deps.onResponse(response);
  }
}
