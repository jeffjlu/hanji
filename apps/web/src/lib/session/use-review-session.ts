import { useCallback, useEffect, useRef, useState } from 'react';
import {
  advance,
  draftEvent,
  summarize,
  type SessionAction,
  type SessionDeps,
  type SessionState,
  type SessionSummary,
} from '@hanji/core';
import type { SyncRequest, SyncResponse } from '@hanji/schemas';
import { flushOutbox } from './flush-outbox';
import { createOutbox } from './outbox';

export type SyncState =
  | { status: 'idle' }
  | { status: 'syncing' }
  | { status: 'synced'; rejected: number }
  | { status: 'failed'; message: string };

export type ReviewSessionOptions = {
  initial: SessionState;
  deps: SessionDeps;
  deviceId: string;
  send: (request: SyncRequest) => Promise<SyncResponse>;
  getSinceSeq: () => number;
  /** Called with every sync response, so card states reach the cache. */
  onResponse: (response: SyncResponse) => void;
};

export type ReviewSession = {
  session: SessionState;
  /** True once the last card is done or the learner ended the session. */
  done: boolean;
  summary: SessionSummary;
  sync: SyncState;
  /** Reviews written but not yet acknowledged by the server. */
  pending: number;
  act: (action: SessionAction) => void;
  endEarly: () => void;
  retrySync: () => void;
};

/**
 * Drives a review session: runs core's session state machine, keeps every
 * review event in an in-memory outbox, and syncs once the session is over.
 *
 * Actions are applied in the event handler, not in a reducer, because the
 * clock and the event-id generator are not pure and React may call reducers
 * twice. The outbox follows the state machine:
 * - entering feedback adds the card's event (exactly one per card shown),
 * - Easy amends that event instead of adding a second one,
 * - nothing is sent until the session is over, so a card still in feedback is never flushed.
 */
export function useReviewSession(options: ReviewSessionOptions): ReviewSession {
  const latest = useRef(options);
  latest.current = options;

  const [outbox] = useState(createOutbox);
  const [session, setSession] = useState(() =>
    advance(options.initial, { type: 'begin' }, options.deps)
  );
  const current = useRef(session);
  const [ended, setEnded] = useState(false);
  const [sync, setSync] = useState<SyncState>({ status: 'idle' });
  const [pending, setPending] = useState(0);
  const flushing = useRef(false);

  const runSync = useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    setSync({ status: 'syncing' });
    try {
      const { deviceId, send, getSinceSeq, onResponse } = latest.current;
      const { rejected } = await flushOutbox({ outbox, deviceId, send, getSinceSeq, onResponse });
      setSync({ status: 'synced', rejected: rejected.length });
    } catch (error) {
      setSync({
        status: 'failed',
        message: error instanceof Error ? error.message : 'Something went wrong.',
      });
    } finally {
      flushing.current = false;
      setPending(outbox.pending().length);
    }
  }, [outbox]);

  const act = useCallback(
    (action: SessionAction) => {
      const previous = current.current;
      const next = advance(previous, action, latest.current.deps);
      if (next === previous) return;

      current.current = next;
      setSession(next);

      const before = draftEvent(previous);
      const draft = draftEvent(next);
      if (draft && !before) outbox.add(draft);
      else if (draft && before && draft !== before) outbox.amend(draft);
      setPending(outbox.pending().length);

      if (next.status === 'finished') void runSync();
    },
    [outbox, runSync]
  );

  const endEarly = useCallback(() => {
    // A card in feedback already has its event: let it settle first.
    if (current.current.runner?.state === 'feedback') act({ type: 'continue' });
    setEnded(true);
    void runSync();
  }, [act, runSync]);

  // Reviews that have not reached the server would be lost on reload or close.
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
    done: ended || session.status === 'finished',
    summary: summarize(session),
    sync,
    pending,
    act,
    endEarly,
    retrySync: () => void runSync(),
  };
}
