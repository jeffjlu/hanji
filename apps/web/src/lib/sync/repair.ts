import type { SyncResponse } from '@hanji/schemas';
import type { MergeResult, Store } from '@/lib/store';

/**
 * After a flush, a dirty card with nothing pending is waiting for the server's
 * state, which may not have come back in the delta (a duplicate the server
 * already held advances no cursor). One full pull settles all of them.
 * `pullAll` is `sync({ deviceId, sinceSeq: 0, events: [] })`; P2-05 supplies it.
 */
export async function repairDirtyCards(
  store: Store,
  pullAll: () => Promise<SyncResponse>
): Promise<{ pulled: boolean; merge: MergeResult | null }> {
  if ((await store.dirtyCardsWithoutPending()).length === 0) return { pulled: false, merge: null };
  const response = await pullAll();
  const merge = await store.applyServerStates(response, { fullPull: true });
  return { pulled: true, merge };
}
