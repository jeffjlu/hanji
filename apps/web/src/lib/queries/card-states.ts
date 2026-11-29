import { useQuery, type QueryClient } from '@tanstack/react-query';
import type { SyncResponse, UserCardState } from '@hanji/schemas';
import { sync } from '@/lib/api/client';
import { getDeviceId } from '@/lib/device';

export const cardStatesQueryKey = ['cardStates'] as const;

/** Server-authoritative card states, plus the cursor to pass as `sinceSeq` next time. */
export type CardStateCache = {
  serverSeq: number;
  byCardId: Record<string, UserCardState>;
};

export function toCardStateCache(response: SyncResponse): CardStateCache {
  return {
    serverSeq: response.serverSeq,
    byCardId: Object.fromEntries(response.cardStates.map((state) => [state.cardId, state])),
  };
}

/**
 * Folds a later sync response into the cache.
 *
 * - With no cache there is nothing to merge into. A delta alone would look
 *   like a complete set, so the cache stays empty until a full pull fills it.
 * - Server states overwrite local ones, unless the cached one is newer
 *   (a slow, out-of-order response must not roll a card back).
 * - The cursor never moves backwards.
 */
export function mergeSyncResponse(
  previous: CardStateCache | undefined,
  response: SyncResponse
): CardStateCache | undefined {
  if (previous === undefined) return undefined;

  const byCardId = { ...previous.byCardId };
  for (const incoming of response.cardStates) {
    const existing = byCardId[incoming.cardId];
    if (existing !== undefined && existing.lastSeq > incoming.lastSeq) continue;
    byCardId[incoming.cardId] = incoming;
  }

  return { serverSeq: Math.max(previous.serverSeq, response.serverSeq), byCardId };
}

/** Call after any sync (for example at the end of a session) to update the cache. */
export function applySyncResponse(queryClient: QueryClient, response: SyncResponse): void {
  queryClient.setQueryData<CardStateCache>(cardStatesQueryKey, (previous) =>
    mergeSyncResponse(previous, response)
  );
}

/** The full pull: `sinceSeq: 0` and no events returns every card state. */
export async function pullCardStates(): Promise<CardStateCache> {
  const response = await sync({ deviceId: getDeviceId(), sinceSeq: 0, events: [] });
  return toCardStateCache(response);
}

export function useCardStates() {
  return useQuery({ queryKey: cardStatesQueryKey, queryFn: pullCardStates });
}
