import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncRequest, SyncResponse } from '@hanji/schemas';
import { ApiError, NetworkError } from '@/lib/api/errors';
import { openStore, type Store } from '@/lib/store';
import { makeEvent } from '@/test/events';
import {
  backoffDelay,
  createSyncManager,
  SYNC_INTERVAL_MS,
  type Locks,
  type SyncManager,
  type SyncManagerOptions,
  type SyncStatus,
} from './sync-manager';

const ackAll = (request: SyncRequest): SyncResponse => ({
  accepted: request.events.map((event) => event.id),
  rejected: [],
  cardStates: [],
  serverSeq: request.events.length,
});

const refuseAll = (request: SyncRequest): SyncResponse => ({
  accepted: [],
  rejected: request.events.map((event) => ({ id: event.id, reason: 'future' as const })),
  cardStates: [],
  serverSeq: 0,
});

const fakeSend = (answer: (request: SyncRequest) => SyncResponse = ackAll) =>
  vi.fn(async (request: SyncRequest) => answer(request));

const cardState = (cardId: string) => ({
  cardId,
  state: 'Review' as const,
  due: '2026-03-10T12:00:00.000Z',
  stability: 2,
  difficulty: 5,
  reps: 1,
  lapses: 0,
  lastReview: '2026-03-08T12:00:00.000Z',
  correctReps: 1,
  firstReview: '2026-03-08T12:00:00.000Z',
  scheduledDays: 2,
  learningStep: 0,
});

async function addDraft(store: Store, n: number) {
  const event = makeEvent(n);
  await store.outbox.commit(event, cardState(event.cardId));
  return event;
}

async function addReady(store: Store, n: number) {
  const event = await addDraft(store, n);
  await store.outbox.finalize(event.id, 'kanji');
  return event;
}

let managers: SyncManager[] = [];
function manage(options: SyncManagerOptions) {
  const manager = createSyncManager(options);
  managers.push(manager);
  return manager;
}

/** Resolves with the status that ends the next run. Call before triggering it. */
const settled = (manager: SyncManager) =>
  new Promise<SyncStatus>((resolve) => {
    const off = manager.subscribeStatus((status) => {
      if (status.state === 'syncing') return;
      off();
      resolve(status);
    });
  });

let store: Store;
beforeEach(async () => {
  // setImmediate stays real, because fake-indexeddb runs on it.
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
  });
  store = await openStore(crypto.randomUUID());
});
afterEach(() => {
  managers.forEach((manager) => manager.stop());
  managers = [];
  store.close();
  vi.useRealTimers();
});

describe('backoff', () => {
  it('doubles from 5 seconds and stops at 60', () => {
    expect([1, 2, 3, 4, 5, 6].map(backoffDelay)).toEqual([
      5_000, 10_000, 20_000, 40_000, 60_000, 60_000,
    ]);
  });

  it('retries on that schedule, and starts over after a success', async () => {
    let down = true;
    const send = fakeSend((request) => {
      if (down) throw new ApiError(503, 'unavailable', {});
      return ackAll(request);
    });
    const manager = manage({ store, send });

    await manager.syncNow('manual');
    for (const delay of [5_000, 10_000, 20_000, 40_000, 60_000, 60_000]) {
      const calls = send.mock.calls.length;
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(send).toHaveBeenCalledTimes(calls);
      const run = settled(manager);
      await vi.advanceTimersByTimeAsync(1);
      await run;
      expect(send).toHaveBeenCalledTimes(calls + 1);
    }

    down = false;
    await manager.syncNow('manual');
    down = true;
    await manager.syncNow('manual');
    const calls = send.mock.calls.length;
    const run = settled(manager);
    await vi.advanceTimersByTimeAsync(5_000);
    await run;
    expect(send).toHaveBeenCalledTimes(calls + 1);
  });
});

describe('failures', () => {
  it('reports a network error as offline and keeps the events', async () => {
    await addReady(store, 1);
    const send = fakeSend(() => {
      throw new NetworkError();
    });

    const result = await manage({ store, send }).syncNow('manual');

    expect(result.state).toBe('offline');
    expect(await store.outbox.pendingCount()).toBe(1);
  });

  it('stops retrying on 401, and sends everything after sign-in', async () => {
    await addReady(store, 1);
    let signedIn = false;
    const send = fakeSend((request) => {
      if (!signedIn) throw new ApiError(401, 'Sign in again', {});
      return ackAll(request);
    });
    const manager = manage({ store, send });

    expect((await manager.syncNow('manual')).state).toBe('signed-out');
    await manager.syncNow('online');
    await manager.syncNow('interval');
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(send).toHaveBeenCalledTimes(1);
    expect(await store.outbox.pendingCount()).toBe(1);

    signedIn = true;
    await manage({ store, send }).syncNow('start'); // signing in mounts a new manager
    expect(await store.outbox.pendingCount()).toBe(0);
  });

  it.each([400, 413])('stops on %i until asked again', async (status) => {
    const send = fakeSend(() => {
      throw new ApiError(status, 'Bad request', {});
    });
    const manager = manage({ store, send });

    expect(await manager.syncNow('manual')).toMatchObject({
      state: 'error',
      message: 'Bad request',
    });
    await manager.syncNow('visible');
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(send).toHaveBeenCalledTimes(1);

    await manager.syncNow('manual');
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('resends only unanswered events after a mid-batch failure', async () => {
    for (let n = 1; n <= 501; n++) await addReady(store, n);
    const stored: string[] = [];
    let requests = 0;
    const send = fakeSend((request) => {
      if (++requests === 2) throw new NetworkError();
      stored.push(...request.events.map((event) => event.id));
      return ackAll(request);
    });
    const manager = manage({ store, send });

    await manager.syncNow('manual');
    expect(await store.outbox.pendingCount()).toBe(1);
    await manager.syncNow('manual');

    // calls[2] is the resend. A repair pull, with no events, may follow it.
    expect(send.mock.calls[2]![0].events).toHaveLength(1);
    expect(await store.outbox.pendingCount()).toBe(0);
    expect(stored).toHaveLength(501);
    expect(new Set(stored).size).toBe(501);
  }, 30_000);
});

describe('triggers', () => {
  it('flushes when the connection returns, with no manual call', async () => {
    let online = false;
    const send = fakeSend((request) => {
      if (!online) throw new NetworkError();
      return ackAll(request);
    });
    const manager = manage({ store, send });
    const first = settled(manager);
    manager.start();
    await first;
    await addReady(store, 1);

    online = true;
    const run = settled(manager);
    window.dispatchEvent(new Event('online'));
    await run;

    expect(await store.outbox.pendingCount()).toBe(0);
  });

  it('syncs every 60 seconds only while the outbox has events', async () => {
    const send = fakeSend();
    const manager = manage({ store, send });
    const first = settled(manager);
    manager.start();
    await first;

    await vi.advanceTimersByTimeAsync(SYNC_INTERVAL_MS);
    expect(send).toHaveBeenCalledTimes(1);

    await addReady(store, 1);
    const run = settled(manager);
    await vi.advanceTimersByTimeAsync(SYNC_INTERVAL_MS);
    await run;
    expect(await store.outbox.pendingCount()).toBe(0);
  });

  it('pulls from the stored cursor when the tab becomes visible', async () => {
    await store.setMeta('sinceSeq', 7);
    const send = fakeSend();
    const manager = manage({ store, send });
    const first = settled(manager);
    manager.start();
    await first;

    const run = settled(manager);
    document.dispatchEvent(new Event('visibilitychange'));
    await run;

    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1]![0]).toMatchObject({ sinceSeq: 7, events: [] });
  });

  it('publishes the current unsent count when the browser goes offline', async () => {
    const manager = manage({ store, send: fakeSend() });
    const first = settled(manager);
    manager.start();
    await first;
    await addDraft(store, 1);

    const offline = settled(manager);
    window.dispatchEvent(new Event('offline'));

    expect(await offline).toMatchObject({ state: 'offline', pending: 1 });
  });
});

describe('drafts', () => {
  it('leaves a draft alone while a session holds it, then sends it', async () => {
    const release = store.outbox.holdDrafts();
    await addDraft(store, 1);
    const manager = manage({ store, send: fakeSend() });

    await manager.syncNow('manual');
    expect(await store.outbox.pendingCount()).toBe(1);

    release();
    await manager.syncNow('manual');
    expect(await store.outbox.pendingCount()).toBe(0);
  });
});

describe('two tabs', () => {
  it('has only one request in flight at a time', async () => {
    // jsdom has no Web Locks, so this queue stands in for them.
    let tail: Promise<unknown> = Promise.resolve();
    const locks: Locks = {
      request: <T>(_name: string, run: () => Promise<T>) => {
        const result = tail.then(run);
        tail = result.catch(() => {});
        return result;
      },
    };
    let inFlight = 0;
    let peak = 0;
    const send = vi.fn(async (request: SyncRequest) => {
      peak = Math.max(peak, ++inFlight);
      await new Promise<void>((resolve) => setImmediate(resolve));
      inFlight--;
      return ackAll(request);
    });
    await addReady(store, 1);

    await Promise.all([1, 2].map(() => manage({ store, send, locks }).syncNow('manual')));

    expect(send.mock.calls.length).toBeGreaterThan(1);
    expect(peak).toBe(1);
  });
});

describe('rejected events', () => {
  it('keeps them with a reason, exports them, and accepts them on retry', async () => {
    const event = await addReady(store, 1);
    let allowed = false;
    const send = fakeSend((request) => (allowed ? ackAll(request) : refuseAll(request)));
    const manager = manage({ store, send });

    const result = await manager.syncNow('manual');
    expect(result.rejected).toEqual([{ id: event.id, reason: 'future' }]);
    expect(manager.getStatus()).toMatchObject({ pending: 0, rejectedCount: 1 });
    expect(JSON.parse(await manager.exportRejected())).toEqual([
      { ...event, reason: 'future', rejectedAt: new Date().toISOString() },
    ]);
    expect(await store.outbox.rejectedCount()).toBe(1); // exporting removes nothing

    allowed = true;
    await manager.retryRejected([event.id]);
    expect(manager.getStatus()).toMatchObject({ pending: 0, rejectedCount: 0 });
  });

  it('deletes them on dismiss', async () => {
    const event = await addReady(store, 1);
    const manager = manage({ store, send: fakeSend(refuseAll) });
    await manager.syncNow('manual');

    await manager.dismissRejected([event.id]);

    expect(manager.getStatus().rejectedCount).toBe(0);
    expect(await manager.exportRejected()).toBe('[]');
  });
});
