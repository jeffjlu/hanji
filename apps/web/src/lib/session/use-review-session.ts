import { useCallback, useEffect, useRef, useState } from 'react';
import {
  advance,
  summarize,
  type SessionAction,
  type SessionDeps,
  type SessionState,
  type SessionSummary,
} from '@hanji/core';
import type { Outbox } from '@/lib/store';
import type { SyncReason, SyncResult, SyncStatus } from '@/lib/sync/sync-manager';

export type SyncState =
  | { status: 'idle' }
  | { status: 'syncing' }
  | { status: 'synced'; rejected: number }
  | { status: 'failed'; message: string };

export type ReviewSessionOptions = {
  initial: SessionState;
  deps: SessionDeps;
  outbox: Outbox;
  /** The sync manager's `syncNow`. Never rejects. */
  sync: (reason: SyncReason) => Promise<SyncResult>;
  /** So a background sync that succeeds later also updates the summary. */
  subscribeStatus: (listener: (status: SyncStatus) => void) => () => void;
};

export type ReviewSession = {
  session: SessionState;
  /** True once the last card is done or the learner ended the session. */
  done: boolean;
  summary: SessionSummary;
  sync: SyncState;
  /** Reviews the server has not answered for yet, drafts included. */
  pending: number;
  /** Why the last review could not be stored on this device. The card has not advanced. */
  saveError: string | null;
  act: (action: SessionAction) => void;
  endEarly: () => void;
  retrySave: () => void;
  retrySync: () => void;
};

const feedbackOf = (session: SessionState) =>
  session.runner?.state === 'feedback' ? session.runner : null;

/**
 * Drives a review session: runs core's session state machine, stores every
 * review in the durable outbox, and asks for a sync once the session is over.
 *
 * Actions are applied in an event handler, not a reducer, because the clock and
 * the event-id generator are not pure. A review is written before the card moves
 * on, so the learner never sees feedback for an answer that was not saved:
 * - entering feedback commits the event as a draft, with the card's new state,
 * - Easy amends that draft instead of adding a second event,
 * - Continue (or End session) finalizes it, and only then can it be sent.
 * While a write is in flight, further taps are ignored, so a double tap cannot
 * become a second review. A failed write leaves the card where it was.
 */
export function useReviewSession(options: ReviewSessionOptions): ReviewSession {
  const latest = useRef(options);
  latest.current = options;

  const [session, setSession] = useState(() =>
    advance(options.initial, { type: 'begin' }, options.deps)
  );
  const current = useRef(session);
  const [ended, setEnded] = useState(false);
  const [sync, setSync] = useState<SyncState>({ status: 'idle' });
  const [pending, setPending] = useState(0);
  const [saveFailure, setSaveFailure] = useState<{
    message: string;
    action: SessionAction;
  } | null>(null);
  const syncing = useRef(false);
  const syncFailed = useRef(false);
  const writeInFlight = useRef(false);
  const done = ended || session.status === 'finished';

  // While the session runs, its draft must not be promoted and sent by a sync.
  useEffect(() => (done ? undefined : latest.current.outbox.holdDrafts()), [done]);

  // Reviews left unsent by an earlier session count too.
  useEffect(() => {
    let cancelled = false;
    latest.current.outbox.pendingCount().then(
      (count) => {
        if (!cancelled) setPending(count);
      },
      () => {}
    );
    return () => {
      cancelled = true;
    };
  }, []);

  /** Reports this session's refused reviews only, whichever run sent them. */
  const settle = useCallback(async () => {
    const mine = new Set(current.current.events.map((event) => event.id));
    const refused = await latest.current.outbox.listRejected();
    syncFailed.current = false;
    setSync({ status: 'synced', rejected: refused.filter((row) => mine.has(row.id)).length });
  }, []);

  const runSync = useCallback(
    async (reason: SyncReason) => {
      if (syncing.current) return;
      syncing.current = true;
      setSync({ status: 'syncing' });
      try {
        const result = await latest.current.sync(reason);
        if (result.state === 'idle') {
          await settle();
        } else {
          syncFailed.current = true;
          setSync({ status: 'failed', message: result.message ?? 'Something went wrong.' });
        }
        setPending(await latest.current.outbox.pendingCount());
      } catch (error) {
        syncFailed.current = true;
        setSync({
          status: 'failed',
          message: error instanceof Error ? error.message : 'Something went wrong.',
        });
      } finally {
        syncing.current = false;
      }
    },
    [settle]
  );

  useEffect(
    () =>
      latest.current.subscribeStatus((status) => {
        if (status.state === 'syncing') return;
        setPending(status.pending);
        if (syncFailed.current && status.state === 'idle' && status.pending === 0) {
          void settle().catch(() => {});
        }
      }),
    [settle]
  );

  /** Returns false when the review could not be stored. */
  const apply = useCallback(
    async (action: SessionAction): Promise<boolean> => {
      const previous = current.current;
      const next = advance(previous, action, latest.current.deps);
      if (next === previous) return true;

      const { outbox } = latest.current;
      const before = feedbackOf(previous);
      const after = feedbackOf(next);
      const write =
        after && (!before || after.event !== before.event)
          ? () => outbox.commit(after.event, after.next)
          : before && !after
            ? () => outbox.finalize(before.event.id, before.card.kind)
            : null; // a hint changes nothing worth storing

      let count: number | undefined;
      if (write) {
        writeInFlight.current = true;
        try {
          await write();
          count = await outbox.pendingCount();
        } catch (error) {
          setSaveFailure({
            message: error instanceof Error ? error.message : 'Storage failed.',
            action,
          });
          return false;
        } finally {
          writeInFlight.current = false;
        }
      }

      current.current = next;
      setSession(next);
      if (count !== undefined) setPending(count);
      setSaveFailure(null);
      if (next.status === 'finished') void runSync('session-end');
      return true;
    },
    [runSync]
  );

  const lastWrite = useRef<Promise<boolean> | null>(null);

  const act = useCallback(
    (action: SessionAction) => {
      if (writeInFlight.current) return;
      const p = apply(action);
      // apply sets the flag synchronously when it starts a write, and not for a hint
      if (writeInFlight.current) lastWrite.current = p;
    },
    [apply]
  );

  const endEarly = useCallback(() => {
    void (async () => {
      await lastWrite.current; // an answer tapped just before: let its write settle
      // A card in feedback already has a draft: finalize it before ending.
      if (feedbackOf(current.current) && !(await apply({ type: 'continue' }))) return;
      setEnded(true);
      void runSync('session-end');
    })();
  }, [apply, runSync]);

  const retrySave = useCallback(() => {
    if (!saveFailure) return;
    setSaveFailure(null);
    act(saveFailure.action);
  }, [saveFailure, act]);

  // Reviews that have not reached the server: warn before the tab closes.
  useEffect(() => {
    if (pending === 0) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pending]);

  return {
    session,
    done,
    summary: summarize(session),
    sync,
    pending,
    saveError: saveFailure?.message ?? null,
    act,
    endEarly,
    retrySave,
    retrySync: () => void runSync('manual'),
  };
}
