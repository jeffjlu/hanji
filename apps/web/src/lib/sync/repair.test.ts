import { describe, expect, it, vi } from 'vitest';
import type { SyncResponse } from '@hanji/schemas';
import { openStore } from '@/lib/store';
import { HanjiDb } from '@/lib/store/db';
import { kanjiCard, userCardState } from '@/test/fixtures';
import { repairDirtyCards } from './repair';

const NOW = new Date('2026-03-08T12:00:00.000Z');
const card = kanjiCard(1);

async function setup(dirty: 0 | 1) {
  const userId = crypto.randomUUID();
  const store = await openStore(userId);
  await new HanjiDb(`hanji-${userId}`).userCards.put({
    ...userCardState(card, NOW, { lastSeq: 0, reps: 5 }),
    dirty,
  });
  return store;
}

const pullOf = (cardStates: SyncResponse['cardStates']) =>
  vi.fn(async (): Promise<SyncResponse> => ({
    accepted: [],
    rejected: [],
    cardStates,
    serverSeq: 7,
  }));

describe('repairDirtyCards', () => {
  it('does not pull when nothing is waiting for a server state', async () => {
    const store = await setup(0);
    const pull = pullOf([]);
    expect(await repairDirtyCards(store, pull)).toEqual({ pulled: false, merge: null });
    expect(pull).not.toHaveBeenCalled();
  });

  it('pulls once and takes the server state for a dirty card with nothing pending', async () => {
    const store = await setup(1);
    const incoming = userCardState(card, NOW, { lastSeq: 7, reps: 6 });

    const { pulled, merge } = await repairDirtyCards(store, pullOf([incoming]));

    expect(pulled).toBe(true);
    expect(merge?.applied).toBe(1);
    expect(await store.readUserCards()).toEqual([incoming]);
    expect(await store.dirtyCardsWithoutPending()).toEqual([]);
  });

  it('drops a card the server has no record of', async () => {
    const store = await setup(1);
    const { merge } = await repairDirtyCards(store, pullOf([]));
    expect(merge?.dropped).toEqual([card.id]);
    expect(await store.readUserCards()).toEqual([]);
  });

  it('leaves everything as it was when the pull fails', async () => {
    const store = await setup(1);
    await expect(
      repairDirtyCards(store, vi.fn().mockRejectedValue(new Error('offline')))
    ).rejects.toThrow('offline');
    expect(await store.dirtyCardsWithoutPending()).toEqual([card.id]);
  });
});
