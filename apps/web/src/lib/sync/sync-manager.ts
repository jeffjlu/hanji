import type { Rejected, SyncRequest, SyncResponse } from '@hanji/schemas';
import { ApiError, NetworkError } from '@/lib/api/errors';
import { flushOutbox } from '@/lib/session/flush-outbox';
import type { Store } from '@/lib/store';
import { repairDirtyCards } from './repair';

export const SYNC_INTERVAL_MS = 60_000;
const BACKOFF_FIRST_MS = 5_000;
const BACKOFF_CAP_MS = 60_000;

/** Delay before the retry that follows the nth failure in a row: 5, 10, 20, 40, 60, 60… seconds. */
export const backoffDelay = (failures: number) =>
  Math.min(BACKOFF_FIRST_MS * 2 ** (failures - 1), BACKOFF_CAP_MS);

export type SyncReason =
  'start' | 'online' | 'interval' | 'visible' | 'retry' | 'session-end' | 'manual';

export type SyncStateName = 'offline' | 'syncing' | 'idle' | 'signed-out' | 'error';

export type SyncStatus = {
  state: SyncStateName;
  /** Events the server has not answered for, drafts included. */
  pending: number;
  rejectedCount: number;
  lastSyncedAt: Date | null;
  message: string | null;
};

export type SyncResult = {
  state: Exclude<SyncStateName, 'syncing'>;
  message: string | null;
  /** Events the server refused during this run. They are in the `rejected` table. */
  rejected: Rejected;
};

/** The part of the Web Locks API the manager needs. */
export type Locks = { request<T>(name: string, run: () => Promise<T>): Promise<T> };

export type SyncManagerOptions = {
  store: Store;
  send: (request: SyncRequest) => Promise<SyncResponse>;
  now?: () => Date;
  onStatus?: (status: SyncStatus) => void;
  /** Defaults to `navigator.locks` where the browser has it. */
  locks?: Locks;
};

export type SyncManager = ReturnType<typeof createSyncManager>;

/** Why automatic triggers are currently ignored. */
type Halt = 'signed-out' | 'rejected-request' | null;

const IGNORED: Record<Exclude<Halt, null>, readonly SyncReason[]> = {
  // 'visible' still runs: the learner may have signed in again in another tab.
  'signed-out': ['interval', 'online', 'retry'],
  // Resending the same bad request cannot help. A new session or a manual retry may.
  'rejected-request': ['interval', 'online', 'retry', 'visible'],
};

const AUTOMATIC: readonly SyncReason[] = ['interval', 'online', 'retry', 'visible'];

function classify(error: unknown): { state: SyncResult['state']; halt: Halt; message: string } {
  const message = error instanceof Error ? error.message : 'Something went wrong.';
  if (error instanceof NetworkError) return { state: 'offline', halt: null, message };
  if (error instanceof ApiError) {
    if (error.status === 401) return { state: 'signed-out', halt: 'signed-out', message };
    if (error.status < 500 && error.status !== 408 && error.status !== 429) {
      return { state: 'error', halt: 'rejected-request', message };
    }
  }
  return { state: 'error', halt: null, message };
}

function browserLocks(): Locks | undefined {
  if (typeof navigator === 'undefined' || !navigator.locks) return undefined;
  return {
    request: async <T>(name: string, run: () => Promise<T>) =>
      (await navigator.locks.request(name, run)) as T,
  };
}

/**
 * Owns every write to the server: one run at a time in this tab, and one at a
 * time across tabs where Web Locks exist. Nothing leaves the outbox unless the
 * server answered for it.
 */
export function createSyncManager(options: SyncManagerOptions) {
  const { store, send, onStatus } = options;
  const now = options.now ?? (() => new Date());
  const locks = options.locks ?? browserLocks();

  const statusListeners = new Set<(status: SyncStatus) => void>();
  const responseListeners = new Set<(response: SyncResponse) => void>();

  let status: SyncStatus = {
    state: typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'idle',
    pending: 0,
    rejectedCount: 0,
    lastSyncedAt: null,
    message: null,
  };
  let lastResult: SyncResult = { state: 'idle', message: null, rejected: [] };
  let halt: Halt = null;
  let failures = 0;
  let stopped = false;
  let running: Promise<SyncResult> | null = null;
  let queued: Promise<SyncResult> | null = null;
  let queuedReason: SyncReason = 'interval';
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let intervalTimer: ReturnType<typeof setInterval> | null = null;

  function publish(change: Partial<SyncStatus>) {
    if (stopped) return;
    status = { ...status, ...change };
    onStatus?.(status);
    for (const listener of statusListeners) listener(status);
  }

  async function readCounts(): Promise<Partial<SyncStatus>> {
    try {
      return {
        pending: await store.outbox.pendingCount(),
        rejectedCount: await store.outbox.rejectedCount(),
      };
    } catch {
      return {}; // keep the last known counts
    }
  }

  function notify(response: SyncResponse) {
    for (const listener of responseListeners) listener(response);
  }

  async function merge(response: SyncResponse) {
    await store.applyServerStates(response);
    notify(response);
  }

  /** One complete pass: recover, flush, repair, and pull if nothing was sent. */
  async function cycle(): Promise<Rejected> {
    await store.outbox.recoverDrafts(); // skips drafts that a live session still owns
    const deviceId = await store.deviceId();
    const sinceSeq = async () => (await store.getMeta('sinceSeq')) ?? 0;
    let flushed = false;

    const { rejected } = await flushOutbox({
      outbox: store.outbox,
      deviceId,
      getSinceSeq: sinceSeq,
      send: (request) => {
        flushed = true;
        return send(request);
      },
      onResponse: merge,
      now,
    });

    const repair = await repairDirtyCards(store, async () => {
      const response = await send({ deviceId, sinceSeq: 0, events: [] });
      notify(response); // repairDirtyCards does the merge itself
      return response;
    });

    // Every response already carried the delta, so only pull when there was none.
    if (!flushed && !repair.pulled) {
      await merge(await send({ deviceId, sinceSeq: await sinceSeq(), events: [] }));
    }
    return rejected;
  }

  function clearRetry() {
    if (retryTimer !== null) clearTimeout(retryTimer);
    retryTimer = null;
  }

  async function execute(): Promise<SyncResult> {
    clearRetry();
    publish({ state: 'syncing', message: null });

    let result: SyncResult;
    try {
      const rejected = locks
        ? await locks.request(`hanji-sync-${store.userId}`, cycle)
        : await cycle();
      failures = 0;
      halt = null;
      result = { state: 'idle', message: null, rejected };
    } catch (error) {
      const failure = classify(error);
      halt = failure.halt;
      if (halt === null) failures += 1;
      result = { state: failure.state, message: failure.message, rejected: [] };
    }

    const counts = await readCounts();
    lastResult = result;
    if (stopped) return result;

    if (result.state !== 'idle' && halt === null) {
      retryTimer = setTimeout(() => {
        retryTimer = null;
        void syncNow('retry');
      }, backoffDelay(failures));
    }
    publish({
      ...counts,
      state: result.state,
      message: result.message,
      ...(result.state === 'idle' ? { lastSyncedAt: now() } : {}),
    });
    return result;
  }

  /**
   * Runs a sync, or joins the one that will follow the run in progress, so
   * anything saved before this call is included. Never rejects.
   */
  function syncNow(reason: SyncReason): Promise<SyncResult> {
    if (stopped || (halt !== null && IGNORED[halt].includes(reason))) {
      return Promise.resolve(lastResult);
    }
    if (!running) {
      running = execute().finally(() => {
        running = null;
      });
      return running;
    }
    // A deliberate request must not be dropped just because an automatic one queued first.
    if (!queued || AUTOMATIC.includes(queuedReason)) queuedReason = reason;
    queued ??= running.then(() => {
      queued = null;
      return syncNow(queuedReason);
    });
    return queued;
  }

  const onOnline = () => void syncNow('online');
  // Read the counts again: reviews saved since the last run are not in `status` yet.
  const onOffline = async () => publish({ ...(await readCounts()), state: 'offline' });
  const onVisible = () => {
    if (document.visibilityState === 'visible') void syncNow('visible');
  };

  async function onInterval() {
    // A pending backoff timer sets the pace while things are failing.
    if (retryTimer !== null || navigator.onLine === false) return;
    try {
      if ((await store.outbox.pendingCount()) > 0) await syncNow('interval');
    } catch {
      /* the store is closing */
    }
  }

  function stop() {
    stopped = true;
    clearRetry();
    if (intervalTimer !== null) clearInterval(intervalTimer);
    intervalTimer = null;
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    document.removeEventListener('visibilitychange', onVisible);
  }

  return {
    syncNow,
    stop,

    /** Attaches the automatic triggers and syncs once. Safe to call again after `stop`. */
    start() {
      stop();
      stopped = false;
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);
      document.addEventListener('visibilitychange', onVisible);
      intervalTimer = setInterval(() => void onInterval(), SYNC_INTERVAL_MS);
      void syncNow('start');
    },

    getStatus: () => status,

    subscribeStatus(listener: (status: SyncStatus) => void): () => void {
      statusListeners.add(listener);
      return () => void statusListeners.delete(listener);
    },

    subscribeResponses(listener: (response: SyncResponse) => void): () => void {
      responseListeners.add(listener);
      return () => void responseListeners.delete(listener);
    },

    async retryRejected(ids: readonly string[]): Promise<SyncResult> {
      await store.outbox.retryRejected(ids);
      publish(await readCounts());
      return syncNow('manual');
    },

    async dismissRejected(ids: readonly string[]): Promise<void> {
      await store.outbox.dismissRejected(ids);
      publish(await readCounts());
    },

    /** The refused events as JSON, for the learner to save. Changes nothing. */
    exportRejected: (): Promise<string> => store.outbox.exportRejected(),
  };
}
