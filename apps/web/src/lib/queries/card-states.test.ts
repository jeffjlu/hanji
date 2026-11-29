import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import type { SyncResponse } from '@hanji/schemas';
import {
  applySyncResponse,
  cardStatesQueryKey,
  mergeSyncResponse,
  toCardStateCache,
  type CardStateCache,
} from './card-states';
import { kanjiCard, userCardState } from '@/test/fixtures';

const NOW = new Date('2026-03-08T12:00:00.000Z');
const [a, b, c] = [kanjiCard(1), kanjiCard(2), kanjiCard(3)];

const response = (cardStates: SyncResponse['cardStates'], serverSeq: number): SyncResponse => ({
  accepted: [],
  rejected: [],
  cardStates,
  serverSeq,
});

const start: CardStateCache = toCardStateCache(
  response([userCardState(a!, NOW, { lastSeq: 1 }), userCardState(b!, NOW, { lastSeq: 2 })], 2)
);

describe('toCardStateCache', () => {
  it('indexes states by card id and keeps the cursor', () => {
    expect(Object.keys(start.byCardId).sort()).toEqual([a!.id, b!.id].sort());
    expect(start.serverSeq).toBe(2);
  });
});

describe('mergeSyncResponse', () => {
  it('does nothing without a cache, so a delta is never mistaken for a full pull', () => {
    const delta = response([userCardState(c!, NOW, { lastSeq: 3 })], 3);
    expect(mergeSyncResponse(undefined, delta)).toBeUndefined();
  });

  it('adds new cards, overwrites changed ones and keeps the rest', () => {
    const changedA = userCardState(a!, NOW, { lastSeq: 4, reps: 9 });
    const newC = userCardState(c!, NOW, { lastSeq: 3 });
    const merged = mergeSyncResponse(start, response([changedA, newC], 4))!;

    expect(merged.byCardId[a!.id]).toEqual(changedA);
    expect(merged.byCardId[c!.id]).toEqual(newC);
    expect(merged.byCardId[b!.id]).toEqual(start.byCardId[b!.id]);
    expect(merged.serverSeq).toBe(4);
  });

  it('ignores a stale state for a card the cache already has at a later sequence', () => {
    const stale = userCardState(b!, NOW, { lastSeq: 1, reps: 0 });
    const merged = mergeSyncResponse(start, response([stale], 1))!;
    expect(merged.byCardId[b!.id]).toEqual(start.byCardId[b!.id]);
  });

  it('never moves the cursor backwards', () => {
    expect(mergeSyncResponse(start, response([], 1))!.serverSeq).toBe(2);
  });

  it('does not mutate the previous cache', () => {
    const snapshot = structuredClone(start);
    mergeSyncResponse(start, response([userCardState(c!, NOW, { lastSeq: 3 })], 3));
    expect(start).toEqual(snapshot);
  });
});

describe('applySyncResponse', () => {
  it('merges into the cached query data', () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(cardStatesQueryKey, start);

    applySyncResponse(queryClient, response([userCardState(c!, NOW, { lastSeq: 3 })], 3));

    const cached = queryClient.getQueryData<CardStateCache>(cardStatesQueryKey);
    expect(Object.keys(cached!.byCardId)).toHaveLength(3);
    expect(cached!.serverSeq).toBe(3);
  });

  it('leaves the cache empty when no full pull has happened', () => {
    const queryClient = new QueryClient();
    applySyncResponse(queryClient, response([userCardState(c!, NOW, { lastSeq: 3 })], 3));
    expect(queryClient.getQueryData(cardStatesQueryKey)).toBeUndefined();
  });
});
