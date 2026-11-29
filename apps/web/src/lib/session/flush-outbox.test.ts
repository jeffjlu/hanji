import { describe, expect, it, vi } from 'vitest';
import type { SyncRequest, SyncResponse } from '@hanji/schemas';
import { flushOutbox } from './flush-outbox';
import { createOutbox } from './outbox';
import { makeEvent } from '@/test/events';

const DEVICE_ID = '00000000-0000-4000-8000-000000000800';

const ackAll = (request: SyncRequest): SyncResponse => ({
  accepted: request.events.map((e) => e.id),
  rejected: [],
  cardStates: [],
  serverSeq: 0,
});

function setup(count: number) {
  const outbox = createOutbox();
  const events = Array.from({ length: count }, (_, i) => makeEvent(i));
  events.forEach((e) => outbox.add(e));
  return { outbox, events };
}

describe('flushOutbox', () => {
  it('does nothing when the outbox is empty', async () => {
    const send = vi.fn();
    const { outbox } = setup(0);
    const result = await flushOutbox({
      outbox,
      deviceId: DEVICE_ID,
      getSinceSeq: () => 0,
      send,
      onResponse: vi.fn(),
    });
    expect(send).not.toHaveBeenCalled();
    expect(result.rejected).toEqual([]);
  });

  it('sends batches of at most 500 until the outbox is empty', async () => {
    const { outbox } = setup(1200);
    const send = vi.fn(async (r: SyncRequest) => ackAll(r));

    await flushOutbox({
      outbox,
      deviceId: DEVICE_ID,
      getSinceSeq: () => 0,
      send,
      onResponse: vi.fn(),
    });

    expect(send.mock.calls.map(([r]) => r.events.length)).toEqual([500, 500, 200]);
    expect(outbox.pending()).toEqual([]);
  });

  it('reads sinceSeq before each request and passes every response on', async () => {
    const { outbox } = setup(600);
    let seq = 0;
    const onResponse = vi.fn();
    const send = vi.fn(async (r: SyncRequest) => ({ ...ackAll(r), serverSeq: (seq += 500) }));

    await flushOutbox({
      outbox,
      deviceId: DEVICE_ID,
      getSinceSeq: () => seq,
      send,
      onResponse,
    });

    expect(send.mock.calls.map(([r]) => r.sinceSeq)).toEqual([0, 500]);
    expect(onResponse).toHaveBeenCalledTimes(2);
  });

  it('treats rejected events as answered, and reports them', async () => {
    const { outbox, events } = setup(2);
    const send = vi.fn(async () => ({
      accepted: [events[0]!.id],
      rejected: [{ id: events[1]!.id, reason: 'future' as const }],
      cardStates: [],
      serverSeq: 1,
    }));

    const result = await flushOutbox({
      outbox,
      deviceId: DEVICE_ID,
      getSinceSeq: () => 0,
      send,
      onResponse: vi.fn(),
    });

    expect(outbox.pending()).toEqual([]);
    expect(result.rejected).toEqual([{ id: events[1]!.id, reason: 'future' }]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('keeps unanswered events after a failure, and a retry sends only those', async () => {
    const { outbox, events } = setup(700);
    const failing = vi
      .fn<(r: SyncRequest) => Promise<SyncResponse>>()
      .mockImplementationOnce(async (r) => ackAll(r))
      .mockRejectedValueOnce(new Error('offline'));

    await expect(
      flushOutbox({
        outbox,
        deviceId: DEVICE_ID,
        getSinceSeq: () => 0,
        send: failing,
        onResponse: vi.fn(),
      })
    ).rejects.toThrow('offline');
    expect(outbox.pending()).toHaveLength(200);

    const retry = vi.fn(async (r: SyncRequest) => ackAll(r));
    await flushOutbox({
      outbox,
      deviceId: DEVICE_ID,
      getSinceSeq: () => 0,
      send: retry,
      onResponse: vi.fn(),
    });

    expect(retry).toHaveBeenCalledTimes(1);
    expect(retry.mock.calls[0]![0].events.map((e) => e.id)).toEqual(
      events.slice(500).map((e) => e.id)
    );
    expect(outbox.pending()).toEqual([]);
  });

  it('resends the identical events when the first request fails', async () => {
    const { outbox } = setup(3);
    const requests: SyncRequest[] = [];
    const send = vi.fn(async (r: SyncRequest) => {
      requests.push(r);
      if (requests.length === 1) throw new Error('offline');
      return ackAll(r);
    });
    const deps = {
      outbox,
      deviceId: DEVICE_ID,
      getSinceSeq: () => 0,
      send,
      onResponse: vi.fn(),
    };

    await expect(flushOutbox(deps)).rejects.toThrow('offline');
    await flushOutbox(deps);

    expect(requests[1]!.events).toEqual(requests[0]!.events);
  });

  it('stops instead of looping when the server names none of the events', async () => {
    const { outbox } = setup(2);
    const send = vi.fn(async () => ({ accepted: [], rejected: [], cardStates: [], serverSeq: 0 }));

    await expect(
      flushOutbox({
        outbox,
        deviceId: DEVICE_ID,
        getSinceSeq: () => 0,
        send,
        onResponse: vi.fn(),
      })
    ).rejects.toThrow(/did not acknowledge/);
    expect(send).toHaveBeenCalledTimes(1);
    expect(outbox.pending()).toHaveLength(2);
  });
});
