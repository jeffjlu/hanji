import { describe, expect, it, vi } from 'vitest';
import type { SyncRequest, SyncResponse } from '@hanji/schemas';
import { openStore } from '@/lib/store';
import { HanjiDb } from '@/lib/store/db';
import { makeEvent } from '@/test/events';
import { flushOutbox } from './flush-outbox';

const DEVICE_ID = '00000000-0000-4000-8000-000000000800';

const ackAll = (request: SyncRequest): SyncResponse => ({
  accepted: request.events.map((e) => e.id),
  rejected: [],
  cardStates: [],
  serverSeq: 0,
});

/** An outbox holding `count` ready events. */
async function setup(count: number) {
  const userId = crypto.randomUUID();
  const store = await openStore(userId);
  const raw = new HanjiDb(`hanji-${userId}`);
  const events = Array.from({ length: count }, (_, i) => makeEvent(i));
  await raw.outbox.bulkAdd(
    events.map((event) => ({
      id: event.id,
      status: 'ready' as const,
      cardId: event.cardId,
      event,
      createdAt: event.reviewedAt,
    }))
  );
  return { outbox: store.outbox, raw, events };
}

const deps = (outbox: Awaited<ReturnType<typeof setup>>['outbox'], send: FlushSend, o = {}) => ({
  outbox,
  deviceId: DEVICE_ID,
  getSinceSeq: () => 0,
  send,
  onResponse: vi.fn(),
  ...o,
});
type FlushSend = (r: SyncRequest) => Promise<SyncResponse>;

describe('flushOutbox', () => {
  it('does nothing when the outbox is empty', async () => {
    const { outbox } = await setup(0);
    const send = vi.fn<FlushSend>();
    expect((await flushOutbox(deps(outbox, send))).rejected).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });

  it('sends batches of at most 500 until the outbox is empty', async () => {
    const { outbox } = await setup(1200);
    const send = vi.fn(async (r: SyncRequest) => ackAll(r));
    await flushOutbox(deps(outbox, send));
    expect(send.mock.calls.map(([r]) => r.events.length)).toEqual([500, 500, 200]);
    expect(await outbox.pending()).toEqual([]);
  });

  it('reads sinceSeq before each request and passes every response on', async () => {
    const { outbox } = await setup(600);
    let seq = 0;
    const onResponse = vi.fn();
    const send = vi.fn(async (r: SyncRequest) => ({ ...ackAll(r), serverSeq: (seq += 500) }));
    await flushOutbox(deps(outbox, send, { getSinceSeq: async () => seq, onResponse }));
    expect(send.mock.calls.map(([r]) => r.sinceSeq)).toEqual([0, 500]);
    expect(onResponse).toHaveBeenCalledTimes(2);
  });

  it('moves rejected events to the rejected table, and reports them', async () => {
    const { outbox, raw, events } = await setup(2);
    const send = vi.fn(async () => ({
      accepted: [events[0]!.id],
      rejected: [{ id: events[1]!.id, reason: 'future' as const }],
      cardStates: [],
      serverSeq: 1,
    }));
    const now = () => new Date('2026-03-08T12:05:00.000Z');

    const result = await flushOutbox(deps(outbox, send, { now }));

    expect(await outbox.pending()).toEqual([]);
    expect(result.rejected).toEqual([{ id: events[1]!.id, reason: 'future' }]);
    expect(await raw.rejected.toArray()).toEqual([
      expect.objectContaining({
        id: events[1]!.id,
        reason: 'future',
        rejectedAt: '2026-03-08T12:05:00.000Z',
      }),
    ]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('keeps unanswered events after a failure, and a retry sends only those', async () => {
    const { outbox, events } = await setup(700);
    const failing = vi
      .fn<FlushSend>()
      .mockImplementationOnce(async (r) => ackAll(r))
      .mockRejectedValueOnce(new Error('offline'));

    await expect(flushOutbox(deps(outbox, failing))).rejects.toThrow('offline');
    expect(await outbox.pending()).toHaveLength(200);

    const retry = vi.fn(async (r: SyncRequest) => ackAll(r));
    await flushOutbox(deps(outbox, retry));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(retry.mock.calls[0]![0].events.map((e) => e.id)).toEqual(
      events.slice(500).map((e) => e.id)
    );
    expect(await outbox.pending()).toEqual([]);
  });

  it('stops instead of looping when the server names none of the events', async () => {
    const { outbox } = await setup(2);
    const send = vi.fn(async () => ({ accepted: [], rejected: [], cardStates: [], serverSeq: 0 }));
    await expect(flushOutbox(deps(outbox, send))).rejects.toThrow(/did not acknowledge/);
    expect(send).toHaveBeenCalledTimes(1);
    expect(await outbox.pending()).toHaveLength(2);
  });
});
