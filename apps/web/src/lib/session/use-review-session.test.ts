import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { buildSchedulers, createSession, type SessionDeps } from '@hanji/core';
import type { SyncRequest, SyncResponse } from '@hanji/schemas';
import { openStore } from '@/lib/store';
import { kanjiCards } from '@/test/fixtures';
import { uuidv7 } from './uuid7';
import { useReviewSession } from './use-review-session';

async function setup() {
  const store = await openStore(crypto.randomUUID());
  const deps: SessionDeps = {
    now: () => new Date(),
    newEventId: () => uuidv7(),
    retention: 0.9,
    tz: 'UTC',
    getScheduler: await buildSchedulers([0.9]),
  };
  const send = vi.fn(async (r: SyncRequest): Promise<SyncResponse> => ({
    accepted: r.events.map((e) => e.id),
    rejected: [],
    cardStates: [],
    serverSeq: r.events.length,
  }));
  const initial = createSession(
    kanjiCards(2).map((card) => ({ card, isNew: true })),
    new Map()
  );
  const { result } = renderHook(() =>
    useReviewSession({
      initial,
      deps,
      outbox: store.outbox,
      deviceId: crypto.randomUUID(),
      send,
      getSinceSeq: () => 0,
      onResponse: vi.fn(),
    })
  );
  const state = () => result.current.session.runner?.state;
  return { store, result, send, state };
}

describe('useReviewSession', () => {
  it('stores a draft before showing feedback, and a ready event after Continue', async () => {
    const { store, result, state } = await setup();

    act(() => result.current.act({ type: 'submit', correct: true }));
    await waitFor(() => expect(state()).toBe('feedback'));
    expect(await store.outbox.pending()).toEqual([]); // still a draft
    expect(result.current.pending).toBe(1);

    act(() => result.current.act({ type: 'continue' }));
    await waitFor(() => expect(result.current.session.stats.presented).toBe(1));
    expect(await store.outbox.pending()).toHaveLength(1);
  });

  it('amends the draft on Easy instead of adding a second event', async () => {
    const { store, result, state } = await setup();
    act(() => result.current.act({ type: 'submit', correct: true }));
    await waitFor(() => expect(state()).toBe('feedback'));

    act(() => result.current.act({ type: 'easy' }));
    await waitFor(() =>
      expect(result.current.session.runner).toMatchObject({ event: { rating: 4 } })
    );
    act(() => result.current.act({ type: 'continue' }));
    await waitFor(() => expect(result.current.session.stats.presented).toBe(1));

    const events = await store.outbox.pending();
    expect(events).toHaveLength(1);
    expect(events[0]!.rating).toBe(4);
  });

  it('ignores a double tap while a write is in flight', async () => {
    const { store, result, state } = await setup();
    act(() => {
      result.current.act({ type: 'submit', correct: true });
      result.current.act({ type: 'submit', correct: false });
    });
    await waitFor(() => expect(state()).toBe('feedback'));
    expect(await store.outbox.pendingCount()).toBe(1);

    act(() => {
      result.current.act({ type: 'continue' });
      result.current.act({ type: 'continue' });
    });
    await waitFor(() => expect(result.current.session.stats.presented).toBe(1));
    expect(await store.outbox.pendingCount()).toBe(1);
  });

  it('does not advance when the write fails, and Try again stores it', async () => {
    const { store, result, state } = await setup();
    vi.spyOn(store.outbox, 'commit').mockRejectedValueOnce(new Error('disk full'));

    act(() => result.current.act({ type: 'submit', correct: true }));
    await waitFor(() => expect(result.current.saveError).toBe('disk full'));
    expect(state()).toBe('answering');
    expect(await store.outbox.pendingCount()).toBe(0);

    act(() => result.current.retrySave());
    await waitFor(() => expect(state()).toBe('feedback'));
    expect(result.current.saveError).toBeNull();
    expect(await store.outbox.pendingCount()).toBe(1);
  });

  it('ending early in feedback finalizes the draft and sends it', async () => {
    const { result, send, state } = await setup();
    act(() => result.current.act({ type: 'submit', correct: true }));
    await waitFor(() => expect(state()).toBe('feedback'));

    act(() => result.current.endEarly());

    await waitFor(() => expect(result.current.done).toBe(true));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(send.mock.calls[0]![0].events).toHaveLength(1);
  });

  it('ending early right after an answer waits for the write, so the review is saved and sent', async () => {
    const { store, result, send } = await setup();
    const realCommit = store.outbox.commit;
    let release!: () => void;
    vi.spyOn(store.outbox, 'commit').mockImplementation(async (event, state) => {
      await new Promise<void>((resolve) => (release = resolve));
      return realCommit(event, state);
    });

    act(() => result.current.act({ type: 'submit', correct: true }));
    act(() => result.current.endEarly()); // tapped while the write is still pending
    release();

    await waitFor(() => expect(result.current.done).toBe(true));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect(send.mock.calls[0]![0].events).toHaveLength(1);
    expect(result.current.summary.cardsReviewed).toBe(1);
  });
});
