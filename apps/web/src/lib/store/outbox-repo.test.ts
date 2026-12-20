import { describe, expect, it } from 'vitest';
import type { ReviewEventIn, UserCardState } from '@hanji/schemas';
import { openStore, RESPONSE_SAMPLES_KEPT } from '@/lib/store';
import { HanjiDb } from '@/lib/store/db';
import { toCardState } from '@/lib/session/start-session';
import { kanjiCard, userCardState } from '@/test/fixtures';
import { makeEvent } from '@/test/events';

const NOW = new Date('2026-03-08T12:00:00.000Z');
const card = kanjiCard(1);
const stateFor = (o: Partial<UserCardState> = {}) => toCardState(userCardState(card, NOW, o));
const ev = (n: number, o: Partial<ReviewEventIn> = {}) => makeEvent(n, { cardId: card.id, ...o });

async function setup() {
  const userId = crypto.randomUUID();
  const store = await openStore(userId);
  return { userId, store, outbox: store.outbox, raw: new HanjiDb(`hanji-${userId}`) };
}

describe('commit', () => {
  it('stores a draft and marks the card dirty, keeping its server sequence', async () => {
    const { outbox, raw } = await setup();
    await raw.userCards.put({ ...userCardState(card, NOW, { lastSeq: 4 }), dirty: 0 });
    const event = ev(1);

    await outbox.commit(event, stateFor({ reps: 9 }));

    expect(await raw.outbox.toArray()).toEqual([
      expect.objectContaining({
        id: event.id,
        status: 'draft',
        cardId: card.id,
        event,
        createdAt: event.reviewedAt,
      }),
    ]);
    expect(await raw.userCards.get(card.id)).toMatchObject({ reps: 9, lastSeq: 4, dirty: 1 });
  });

  it('gives a card the server has never seen sequence 0', async () => {
    const { outbox, raw } = await setup();
    await outbox.commit(ev(1), stateFor());
    expect((await raw.userCards.get(card.id))?.lastSeq).toBe(0);
  });

  it('amends the same row when called again with the same id (Easy)', async () => {
    const { outbox, raw } = await setup();
    const event = ev(1);
    await outbox.commit(event, stateFor({ reps: 1 }));
    const [first] = await raw.outbox.toArray();

    await outbox.commit({ ...event, rating: 4 }, stateFor({ reps: 2 }));

    const rows = await raw.outbox.toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ n: first!.n, status: 'draft' });
    expect(rows[0]!.event.rating).toBe(4);
    expect((await raw.userCards.get(card.id))?.reps).toBe(2);
  });

  it('refuses to amend an event that was already finalized', async () => {
    const { outbox } = await setup();
    const event = ev(1);
    await outbox.commit(event, stateFor());
    await outbox.finalize(event.id, 'kanji');
    await expect(outbox.commit({ ...event, rating: 4 }, stateFor())).rejects.toThrow(/finalized/);
  });

  it('refuses a card state for another card, writing nothing', async () => {
    const { outbox, raw } = await setup();
    await expect(outbox.commit(ev(1), { ...stateFor(), cardId: kanjiCard(2).id })).rejects.toThrow(
      /does not belong/
    );
    expect(await raw.outbox.count()).toBe(0);
  });

  it('writes the event and the card state together or not at all', async () => {
    const { outbox, raw } = await setup();
    // A function cannot be stored, so the card-state write fails after the event was added.
    const unstorable = { ...stateFor(), junk: () => {} } as never;

    await expect(outbox.commit(ev(1), unstorable)).rejects.toThrow();

    expect(await raw.outbox.count()).toBe(0);
    expect(await raw.userCards.count()).toBe(0);
  });
});

describe('finalize, pending and pendingCount', () => {
  it('never returns a draft from pending(), but counts it', async () => {
    const { outbox } = await setup();
    await outbox.commit(ev(1), stateFor());
    expect(await outbox.pending()).toEqual([]);
    expect(await outbox.pendingCount()).toBe(1);
  });

  it('returns ready events in commit order, even with a draft in the middle', async () => {
    const { outbox } = await setup();
    const [a, b, c] = [ev(1), ev(2), ev(3)];
    for (const e of [a, b, c]) await outbox.commit(e, stateFor());
    await outbox.finalize(c.id, 'kanji');
    await outbox.finalize(a.id, 'kanji');

    expect((await outbox.pending()).map((e) => e.id)).toEqual([a.id, c.id]);
    expect((await outbox.pending(1)).map((e) => e.id)).toEqual([a.id]);
  });

  it('is harmless to finalize twice, and does not count the sample twice', async () => {
    const { outbox } = await setup();
    const event = ev(1, { responseMs: 1234 });
    await outbox.commit(event, stateFor());
    await outbox.finalize(event.id, 'kanji');
    await outbox.finalize(event.id, 'kanji');
    expect(await outbox.responseHistory()).toEqual({ kanji: [1234] });
  });

  it('cannot finalize an unknown event', async () => {
    const { outbox } = await setup();
    await expect(outbox.finalize(ev(1).id, 'kanji')).rejects.toThrow(/not in the outbox/);
  });

  it('keeps the last 50 response times per card kind', async () => {
    const { outbox } = await setup();
    const total = RESPONSE_SAMPLES_KEPT + 3;
    for (let i = 1; i <= total; i++) {
      const event = ev(i, { responseMs: i });
      await outbox.commit(event, stateFor());
      await outbox.finalize(event.id, 'kanji');
    }
    const { kanji } = await outbox.responseHistory();
    expect(kanji).toHaveLength(RESPONSE_SAMPLES_KEPT);
    expect(kanji![0]).toBe(4);
    expect(kanji!.at(-1)).toBe(total);
  });
});

describe('acknowledge', () => {
  it('deletes accepted events and moves rejected ones to the rejected table', async () => {
    const { outbox, raw } = await setup();
    const [ok, bad, left] = [ev(1), ev(2), ev(3)];
    for (const e of [ok, bad, left]) {
      await outbox.commit(e, stateFor());
      await outbox.finalize(e.id, 'kanji');
    }

    await outbox.acknowledge(
      { accepted: [ok.id, 'not-in-outbox'], rejected: [{ id: bad.id, reason: 'future' }] },
      '2026-03-08T12:05:00.000Z'
    );

    expect((await outbox.pending()).map((e) => e.id)).toEqual([left.id]);
    expect(await raw.rejected.toArray()).toEqual([
      { id: bad.id, event: bad, reason: 'future', rejectedAt: '2026-03-08T12:05:00.000Z' },
    ]);
  });
});

describe('recoverDrafts', () => {
  it('promotes a draft left by a page load that is gone, with its card state', async () => {
    const { userId, store, outbox } = await setup();
    const event = ev(1);
    await outbox.commit(event, stateFor({ reps: 7 }));
    store.close(); // the tab is gone mid-feedback

    const reopened = await openStore(userId);

    expect(await reopened.outbox.pending()).toEqual([event]);
    expect((await reopened.readUserCards())[0]).toMatchObject({ cardId: card.id, reps: 7 });
  });

  it('reports how many drafts it promoted', async () => {
    const { outbox } = await setup();
    await outbox.commit(ev(1), stateFor());
    await outbox.commit(ev(2), stateFor());
    expect(await outbox.recoverDrafts()).toBe(2);
    expect(await outbox.recoverDrafts()).toBe(0);
  });
});

describe('oldestPendingAt', () => {
  it('is null when nothing is waiting', async () => {
    const { outbox } = await setup();
    expect(await outbox.oldestPendingAt()).toBeNull();
  });

  it('returns the earliest reviewedAt among drafts and ready events', async () => {
    const { outbox } = await setup();
    const newer = ev(1, { reviewedAt: '2026-03-08T12:00:00.000Z' });
    const older = ev(2, { reviewedAt: '2026-03-07T09:00:00.000Z' });
    await outbox.commit(newer, stateFor());
    await outbox.commit(older, stateFor());
    await outbox.finalize(newer.id, 'kanji');
    expect(await outbox.oldestPendingAt()).toBe('2026-03-07T09:00:00.000Z');
  });
});
