import {
  MAX_EVENTS_PER_REQUEST,
  type Rejected,
  type SyncRequest,
  type SyncResponse,
} from '@hanji/schemas';
import type { Outbox } from './outbox';

export type FlushDeps = {
  outbox: Outbox;
  deviceId: string;
  /** Read before every request, so each one continues from the previous response. */
  getSinceSeq: () => number;
  send: (request: SyncRequest) => Promise<SyncResponse>;
  /** Called with every response, so card states reach the cache as they arrive. */
  onResponse: (response: SyncResponse) => void;
};

/**
 * Sends pending events in batches of at most 500 until none are left.
 *
 * An event leaves the outbox only once the server answers for it, either
 * accepted (including duplicates it already holds) or rejected with a reason.
 * If a request fails, everything not yet answered stays pending, and calling
 * this again resends exactly those events: the server drops duplicate ids.
 *
 * @returns The events the server rejected, so the caller can tell the learner.
 * @throws If a request fails, or if the server answers without naming any event of a batch.
 */
export async function flushOutbox(deps: FlushDeps): Promise<{ rejected: Rejected }> {
  const rejected: Rejected = [];

  for (;;) {
    const events = deps.outbox.pending(MAX_EVENTS_PER_REQUEST);
    if (events.length === 0) return { rejected };

    const response = await deps.send({
      deviceId: deps.deviceId,
      sinceSeq: deps.getSinceSeq(),
      events,
    });
    deps.onResponse(response);

    const answered = new Set([...response.accepted, ...response.rejected.map((r) => r.id)]);
    if (!events.some((event) => answered.has(event.id))) {
      throw new Error('The server did not acknowledge any of the reviews.');
    }

    deps.outbox.markSynced(answered);
    rejected.push(...response.rejected);
  }
}
