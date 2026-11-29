import type { ReviewEventIn } from '@hanji/schemas';

/**
 * Holds review events until the server has acknowledged them.
 *
 * Phase 1 keeps this in memory. Phase 2 swaps in a Dexie-backed version with
 * the same shape. Two rules carry over to it:
 * - Easy amends an event that is still in feedback, so a flusher must never
 *   send the event of a card that is still in feedback.
 * - An event that was acknowledged can no longer be amended.
 */
export type Outbox = {
  add(event: ReviewEventIn): void;
  /** Replaces a pending event with the same id (Easy changes its rating). */
  amend(event: ReviewEventIn): void;
  has(id: string): boolean;
  /** Unacknowledged events in the order they were added. */
  pending(limit?: number): ReviewEventIn[];
  markSynced(ids: Iterable<string>): void;
};

export function createOutbox(): Outbox {
  const entries = new Map<string, { event: ReviewEventIn; synced: boolean }>();

  return {
    add(event) {
      if (entries.has(event.id)) throw new Error(`Event ${event.id} is already in the outbox`);
      entries.set(event.id, { event, synced: false });
    },
    amend(event) {
      const entry = entries.get(event.id);
      if (!entry) throw new Error(`Event ${event.id} is not in the outbox`);
      if (entry.synced) throw new Error(`Event ${event.id} was already synced`);
      entry.event = event;
    },
    has: (id) => entries.has(id),
    pending(limit = Infinity) {
      const events: ReviewEventIn[] = [];
      for (const entry of entries.values()) {
        if (entry.synced) continue;
        events.push(entry.event);
        if (events.length >= limit) break;
      }
      return events;
    },
    markSynced(ids) {
      for (const id of ids) {
        const entry = entries.get(id);
        if (entry) entry.synced = true;
      }
    },
  };
}
