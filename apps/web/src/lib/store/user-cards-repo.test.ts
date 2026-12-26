import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CardDto, UserCardState } from '@hanji/schemas';
import { openStore } from '@/lib/store';
import { HanjiDb } from '@/lib/store/db';
import { kanjiCard, userCardState } from '@/test/fixtures';
import { makeEvent } from '@/test/events';

const NOW = new Date('2026-03-08T12:00:00.000Z');
const [a, b, c] = [kanjiCard(1), kanjiCard(2), kanjiCard(3)];

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

/** A store, plus a second handle on the same database to arrange learner data. */
async function setup() {
  const userId = crypto.randomUUID();
  const store = await openStore(userId);
  const raw = new HanjiDb(`hanji-${userId}`);
  return {
    store,
    putLocal: (card: CardDto, overrides: Partial<UserCardState> = {}, dirty: 0 | 1 = 0) =>
      raw.userCards.put({ ...userCardState(card, NOW, overrides), dirty }),
    addPending: (card: CardDto, n: number) =>
      raw.outbox.add({
        id: makeEvent(n).id,
        status: 'ready',
        cardId: card.id,
        event: makeEvent(n, { cardId: card.id }),
        createdAt: NOW.toISOString(),
      }),
    rowsById: async () =>
      Object.fromEntries((await store.readUserCards()).map((s) => [s.cardId, s])),
  };
}

describe('applyServerStates', () => {
  it('accepts every state on a device with no local changes', async () => {
    const { store, rowsById } = await setup();
    const states = [userCardState(a, NOW, { lastSeq: 1 }), userCardState(b, NOW, { lastSeq: 2 })];

    const result = await store.applyServerStates({ cardStates: states, serverSeq: 2 });

    expect(result).toMatchObject({ applied: 2, kept: 0, dropped: [], divergent: [], sinceSeq: 2 });
    expect(Object.keys(await rowsById()).sort()).toEqual([a.id, b.id].sort());
  });

  it('adds new cards, overwrites clean ones and leaves the rest', async () => {
    const { store, putLocal, rowsById } = await setup();
    await putLocal(a, { lastSeq: 1 });
    await putLocal(b, { lastSeq: 2 });
    const changedA = userCardState(a, NOW, { lastSeq: 4, reps: 9 });
    const newC = userCardState(c, NOW, { lastSeq: 3 });

    const result = await store.applyServerStates({ cardStates: [changedA, newC], serverSeq: 4 });

    expect(result).toMatchObject({ applied: 2, kept: 0 });
    const rows = await rowsById();
    expect(rows[a.id]).toEqual(changedA);
    expect(rows[c.id]).toEqual(newC);
    expect(rows[b.id]).toEqual(userCardState(b, NOW, { lastSeq: 2 }));
    expect(await store.getMeta('sinceSeq')).toBe(4);
  });

  it('keeps the local state of a dirty card that still has unsent events', async () => {
    const { store, putLocal, addPending, rowsById } = await setup();
    await putLocal(a, { lastSeq: 1, reps: 5 }, 1);
    await addPending(a, 1);
    const incoming = userCardState(a, NOW, { lastSeq: 9, reps: 1 });

    const result = await store.applyServerStates({ cardStates: [incoming], serverSeq: 9 });

    expect(result).toMatchObject({ applied: 0, kept: 1, divergent: [] });
    expect((await rowsById())[a.id]).toMatchObject({ reps: 5, lastSeq: 1 });
    expect(await store.getMeta('sinceSeq')).toBe(9); // the cursor still moves
  });

  it('takes the server state once the events are acknowledged, and clears dirty', async () => {
    const { store, putLocal, rowsById } = await setup();
    await putLocal(a, { lastSeq: 1, reps: 5 }, 1);
    const incoming = userCardState(a, NOW, { lastSeq: 9, reps: 5 }); // same state, newer sequence

    const result = await store.applyServerStates({ cardStates: [incoming], serverSeq: 9 });

    expect(result).toMatchObject({ applied: 1, kept: 0, divergent: [] });
    expect((await rowsById())[a.id]).toEqual(incoming);
    expect(await store.dirtyCardsWithoutPending()).toEqual([]);
    expect(await store.getMeta('divergences')).toBe(0);
  });

  it('counts a disagreement, warns, and lets the server win', async () => {
    const { store, putLocal, rowsById } = await setup();
    await putLocal(a, { lastSeq: 1, stability: 5 }, 1);
    const incoming = userCardState(a, NOW, { lastSeq: 9, stability: 6 });

    const result = await store.applyServerStates({ cardStates: [incoming], serverSeq: 9 });

    expect(result.divergent).toEqual([a.id]);
    expect((await rowsById())[a.id]).toEqual(incoming);
    expect(await store.getMeta('divergences')).toBe(1);
    expect(console.warn).toHaveBeenCalled();
  });

  it('ignores a stale state for a card the device has at a later sequence', async () => {
    const { store, putLocal, rowsById } = await setup();
    await putLocal(a, { lastSeq: 5, reps: 8 });
    await store.setMeta('sinceSeq', 5);

    const result = await store.applyServerStates({
      cardStates: [userCardState(a, NOW, { lastSeq: 2, reps: 1 })],
      serverSeq: 2,
    });

    expect(result).toMatchObject({ applied: 0, kept: 1, sinceSeq: 5 });
    expect((await rowsById())[a.id]).toMatchObject({ reps: 8, lastSeq: 5 });
    expect(await store.getMeta('sinceSeq')).toBe(5); // never backwards
  });

  it('does not rewrite a row that is already identical', async () => {
    const { store, putLocal } = await setup();
    await putLocal(a, { lastSeq: 3 });
    const result = await store.applyServerStates({
      cardStates: [userCardState(a, NOW, { lastSeq: 3 })],
      serverSeq: 3,
    });
    expect(result.applied).toBe(0);
  });

  it('persists the server progress snapshot in meta when provided', async () => {
    const { store } = await setup();
    const progress = {
      xp: 250,
      level: 4,
      streak: 7,
      knownCount: 55,
      tripReadiness: 0.48,
    };

    await store.applyServerStates({ cardStates: [], serverSeq: 3, progress });

    expect(await store.getMeta('progress')).toEqual(progress);
    expect(await store.getMeta('sinceSeq')).toBe(3);

    // A later response without progress keeps the previously stored snapshot.
    await store.applyServerStates({ cardStates: [], serverSeq: 4 });
    expect(await store.getMeta('progress')).toEqual(progress);
    expect(await store.getMeta('sinceSeq')).toBe(4);
  });

  it('leaves states and cursor unchanged when a failure happens mid-merge', async () => {
    const { store } = await setup();
    const bad = { ...userCardState(c, NOW, { lastSeq: 3 }), cardId: undefined as never };

    await expect(
      store.applyServerStates({
        cardStates: [userCardState(a, NOW, { lastSeq: 3 }), bad],
        serverSeq: 3,
      })
    ).rejects.toThrow();

    expect(await store.readUserCards()).toEqual([]);
    expect(await store.getMeta('sinceSeq')).toBe(0);
  });

  describe('full pull', () => {
    it('drops dirty cards the server never accepted, but not pending or clean ones', async () => {
      const { store, putLocal, addPending, rowsById } = await setup();
      await putLocal(a, { lastSeq: 0 }, 1); // dirty, nothing pending, unknown to the server
      await putLocal(b, { lastSeq: 0 }, 1); // dirty, unsent events
      await addPending(b, 1);
      await putLocal(c, { lastSeq: 2 }); // clean

      const result = await store.applyServerStates(
        { cardStates: [], serverSeq: 2 },
        { fullPull: true }
      );

      expect(result.dropped).toEqual([a.id]);
      expect(Object.keys(await rowsById()).sort()).toEqual([b.id, c.id].sort());
    });

    it('never drops anything on an ordinary delta', async () => {
      const { store, putLocal } = await setup();
      await putLocal(a, { lastSeq: 0 }, 1);
      const result = await store.applyServerStates({ cardStates: [], serverSeq: 2 });
      expect(result.dropped).toEqual([]);
      expect(await store.readUserCards()).toHaveLength(1);
    });
  });
});

describe('dirtyCardsWithoutPending', () => {
  it('lists dirty cards with no events in the outbox', async () => {
    const { store, putLocal, addPending } = await setup();
    await putLocal(a, {}, 1);
    await putLocal(b, {}, 1);
    await addPending(b, 1);
    await putLocal(c, {}, 0);
    expect(await store.dirtyCardsWithoutPending()).toEqual([a.id]);
  });
});

describe('readUserCards', () => {
  it('returns card states without the local dirty flag', async () => {
    const { store, putLocal } = await setup();
    await putLocal(a, { lastSeq: 2 }, 1);
    expect(await store.readUserCards()).toEqual([userCardState(a, NOW, { lastSeq: 2 })]);
  });
});
