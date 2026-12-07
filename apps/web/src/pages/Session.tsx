import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  buildSchedulers,
  DEFAULT_NEW_PER_DAY,
  DEFAULT_RETENTION,
  type SessionDeps,
  type SessionState,
} from '@hanji/core';
import { ReviewCard } from '@/components/session/ReviewCard';
import { SessionSummary } from '@/components/session/SessionSummary';
import { Button } from '@/components/ui/Button';
import { sync } from '@/lib/api/client';
import { getDeviceId } from '@/lib/device';
import { startNote } from '@/lib/home-message';
import { summarizeHome } from '@/lib/home-summary';
import {
  applySyncResponse,
  cardStatesQueryKey,
  useCardStates,
  type CardStateCache,
} from '@/lib/queries/card-states';
import { useContent, type ContentMap } from '@/lib/queries/content';
import { buildChoicePools, choicesFor } from '@/lib/session/choices';
import { startSession, toCardState } from '@/lib/session/start-session';
import { useReviewSession } from '@/lib/session/use-review-session';
import { uuidv7 } from '@/lib/session/uuid7';
import { useCoarsePointer } from '@/lib/useCoarsePointer';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { useStore } from '@/lib/store/store-context';

const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export default function SessionPage() {
  useDocumentTitle('Session | Hanji');
  const content = useContent();
  const cardStates = useCardStates();
  const schedulers = useQuery({
    queryKey: ['schedulers', DEFAULT_RETENTION],
    queryFn: () => buildSchedulers([DEFAULT_RETENTION]),
    staleTime: Infinity,
  });
  const store = useStore();
  const history = useQuery({
    queryKey: ['responseHistory', store.userId],
    queryFn: () => store.outbox.responseHistory(),
    staleTime: 0,
    gcTime: 0, // always read fresh: a stale median would grade against old data
    retry: false,
  });

  if (content.data && cardStates.data && schedulers.data && !history.isPending) {
    return (
      <SessionLoaded
        content={content.data}
        cardStates={cardStates.data}
        getScheduler={schedulers.data}
        responseHistory={history.data ?? {}}
      />
    );
  }

  const failed = [content, cardStates, schedulers].find((query) => query.isError);
  if (failed) {
    return (
      <Shell>
        <div role="alert" className="mt-10 border-t pt-8">
          <p className="text-base">We couldn't load your session.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {failed.error instanceof Error ? failed.error.message : 'Something went wrong.'}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button
              variant="outline"
              size="xl"
              className="min-h-12"
              onClick={() => {
                if (content.isError) void content.refetch();
                if (cardStates.isError) void cardStates.refetch();
                if (schedulers.isError) void schedulers.refetch();
              }}
            >
              Try again
            </Button>
            <BackLink variant="ghost" />
          </div>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <div role="status" aria-busy="true" className="mt-10">
        <span className="sr-only">Loading your session</span>
        <div aria-hidden="true" className="border-t py-8">
          <div className={`${bar} h-4 w-40`} />
          <div className={`${bar} mt-4 h-14 w-48`} />
        </div>
        {[0, 1, 2, 3].map((n) => (
          <div key={n} aria-hidden="true" className={`${bar} mt-3 h-14 w-full`} />
        ))}
      </div>
    </Shell>
  );
}

const bar = 'rounded-sm bg-muted motion-safe:animate-pulse';

/** Takes its inputs once. Background refetches never rebuild a session in progress. */
function SessionLoaded({
  content,
  cardStates,
  getScheduler,
  responseHistory,
}: {
  content: ContentMap;
  cardStates: CardStateCache;
  getScheduler: SessionDeps['getScheduler'];
  responseHistory: Readonly<Record<string, readonly number[]>>;
}) {
  const [start] = useState(() => {
    const now = new Date();
    const tz = deviceTimeZone();
    const userCards = Object.values(cardStates.byCardId);
    const seed = Math.floor(Math.random() * 2 ** 31);
    const session = startSession({
      now,
      tz,
      seed,
      cards: content.cards,
      userCards,
      newPerDay: DEFAULT_NEW_PER_DAY,
      responseHistory,
    });
    const empty =
      session.queue.length === 0
        ? startNote(
            summarizeHome({
              now,
              tz,
              content: content.cards,
              userCards: userCards.map(toCardState),
              newPerDay: DEFAULT_NEW_PER_DAY,
            })
          )
        : null;
    return { session, tz, seed, empty };
  });

  if (start.session.queue.length === 0) {
    return (
      <Shell>
        <h1 className="text-3xl font-light">Nothing to review</h1>
        <div className="mt-10 border-t pt-8">
          <p role="status" className="text-base leading-relaxed text-muted-foreground">
            {start.empty ?? "You're all caught up."}
          </p>
          <BackLink className="mt-8 w-full" />
        </div>
      </Shell>
    );
  }

  return (
    <ActiveSession
      initial={start.session}
      tz={start.tz}
      seed={start.seed}
      content={content}
      getScheduler={getScheduler}
    />
  );
}

function ActiveSession({
  initial,
  tz,
  seed,
  content,
  getScheduler,
}: {
  initial: SessionState;
  tz: string;
  seed: number;
  content: ContentMap;
  getScheduler: SessionDeps['getScheduler'];
}) {
  const queryClient = useQueryClient();
  const coarse = useCoarsePointer();
  const pools = useMemo(() => buildChoicePools(content.cards), [content.cards]);
  const deps = useMemo<SessionDeps>(
    () => ({
      now: () => new Date(),
      newEventId: () => uuidv7(),
      retention: DEFAULT_RETENTION,
      tz,
      getScheduler,
    }),
    [tz, getScheduler]
  );
  const { outbox } = useStore();

  const review = useReviewSession({
    initial,
    deps,
    outbox,
    deviceId: getDeviceId(),
    send: sync,
    getSinceSeq: () => queryClient.getQueryData<CardStateCache>(cardStatesQueryKey)?.serverSeq ?? 0,
    onResponse: (response) => applySyncResponse(queryClient, response),
  });

  const { session } = review;
  const runner = session.runner;
  const presented = session.stats.presented;
  const card = runner?.card;
  // Fixed per presentation, so a re-render never reshuffles the options on screen.
  const choices = useMemo(
    () => (card ? choicesFor(card, pools, seed + presented, coarse) : null),
    [card, pools, seed, presented, coarse]
  );

  if (review.done) {
    return (
      <Shell>
        <SessionSummary summary={review.summary} sync={review.sync} onRetry={review.retrySync} />
      </Shell>
    );
  }

  const live = runner && (runner.state === 'answering' || runner.state === 'feedback');

  return (
    <Shell
      header={
        <>
          <Button variant="ghost" className="min-h-11 px-3" onClick={review.endEarly}>
            End session
          </Button>
          <span className="text-sm text-muted-foreground tabular-nums">
            {session.queue.length} left
          </span>
        </>
      }
    >
      {live && (
        <ReviewCard
          key={presented}
          card={runner.card}
          runner={runner}
          choices={choices}
          onAnswer={(correct) => review.act({ type: 'submit', correct })}
          onHint={() => review.act({ type: 'hint' })}
          onEasy={() => review.act({ type: 'easy' })}
          onContinue={() => review.act({ type: 'continue' })}
        />
      )}
      {review.saveError && (
        <div role="alert" className="mt-6 border-t pt-6">
          <p className="text-base">We couldn't save this review on this device.</p>
          <p className="mt-1 text-sm text-muted-foreground">{review.saveError}</p>
          <Button
            variant="outline"
            size="xl"
            className="mt-4 min-h-12"
            onClick={review.retrySave}
          >
            Try again
          </Button>
        </div>
      )}
    </Shell>
  );
}

function BackLink({
  className,
  variant = 'default',
}: {
  className?: string;
  variant?: 'default' | 'ghost';
}) {
  const navigate = useNavigate();
  return (
    <Button
      variant={variant}
      size="xl"
      className={`min-h-12 ${className ?? ''}`}
      onClick={() => navigate('/app')}
    >
      Back to Today
    </Button>
  );
}

/** Same frame as Home: a slim header, then one centred column. */
function Shell({ header, children }: { header?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex w-full max-w-xl items-center justify-between gap-4 px-6 py-4">
        {header ?? (
          <>
            <span className="text-base font-medium">Hanji</span>
          </>
        )}
      </header>
      <main className="mx-auto w-full max-w-xl px-6 pt-4 pb-16 sm:pt-8">{children}</main>
    </div>
  );
}
