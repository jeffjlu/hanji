import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import {
  buildSchedulers,
  DEFAULT_NEW_PER_DAY,
  DEFAULT_RETENTION,
  type SessionDeps,
  type SessionState,
} from '@hanji/core';
import { ReviewCard } from '@/components/session/ReviewCard';
import { SessionSummary } from '@/components/session/SessionSummary';
import { InlineHint } from '@/components/session/InlineHint';
import { Button } from '@/components/ui/button';
import { useSyncManager } from '@/lib/sync/sync-context';
import { startNote } from '@/lib/home-message';
import { summarizeHome } from '@/lib/home-summary';
import { type ContentMap } from '@/lib/queries/content';
import { buildChoicePools, choicesFor } from '@/lib/session/choices';
import { computeSessionXp } from '@/lib/session/session-xp';
import { startSession, toCardState } from '@/lib/session/start-session';
import { useReviewSession } from '@/lib/session/use-review-session';
import { uuidv7 } from '@/lib/session/uuid7';
import { useCoarsePointer } from '@/lib/useCoarsePointer';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { useStore } from '@/lib/store/store-context';
import type { UserCardState } from '@hanji/schemas';
import { StorageNotice } from '@/components/StorageNotice';
import { useCurrentUser } from '@/lib/queries/auth';
import { useCachedProgress } from '@/lib/queries/progress';
import { useStudyData } from '@/lib/queries/study-data';
import { useOptionalSyncStatus } from '@/lib/sync/use-sync-status';
import { SyncStatusChip } from '@/components/sync/SyncStatusChip';
import { requestPersistenceOnce } from '@/lib/storage/request-persistence';
import { CardIntro } from '@/components/session/CardIntro';
import { AudioButton } from '@/components/session/AudioButton';
import { unlockAudio } from '@/lib/audio/unlock-audio';
import { PageShell } from '@/components/layout/PageShell';

const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export default function SessionPage() {
  useDocumentTitle('Session | Hanji');
  const [sessionKey, setSessionKey] = useState(0);
  const study = useStudyData();
  const { data: user } = useCurrentUser();
  const retention = user?.settings?.retention ?? DEFAULT_RETENTION;
  const newPerDay = user?.settings?.newPerDay ?? DEFAULT_NEW_PER_DAY;
  const schedulers = useQuery({
    queryKey: ['schedulers', retention],
    queryFn: () => buildSchedulers([retention]),
    staleTime: Infinity,
    networkMode: 'always',
  });
  const store = useStore();
  const history = useQuery({
    queryKey: ['responseHistory', store.userId],
    queryFn: () => store.outbox.responseHistory(),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    networkMode: 'always',
  });

  if (study.status === 'ready' && schedulers.data && !history.isPending) {
    return (
      <SessionLoaded
        key={sessionKey}
        content={study.content}
        userCards={study.userCards}
        getScheduler={schedulers.data}
        responseHistory={history.data ?? {}}
        retention={retention}
        newPerDay={newPerDay}
        onRestart={() => {
          void history.refetch();
          setSessionKey((k) => k + 1);
        }}
      />
    );
  }

  if (study.status === 'error' || schedulers.isError) {
    return (
      <Shell>
        <div role="alert" className="mt-10 border-t pt-8">
          <p className="text-base">We couldn't load your session.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {study.status === 'error'
              ? study.message
              : (schedulers.error?.message ?? 'Something went wrong.')}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button
              variant="outline"
              size="xl"
              className="min-h-12"
              onClick={() => {
                if (study.status === 'error') study.retry();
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

function SessionLoaded({
  content,
  userCards,
  getScheduler,
  responseHistory,
  retention,
  newPerDay,
  onRestart,
}: {
  content: ContentMap;
  userCards: UserCardState[];
  getScheduler: SessionDeps['getScheduler'];
  responseHistory: Readonly<Record<string, readonly number[]>>;
  retention: number;
  newPerDay: number;
  onRestart: () => void;
}) {
  const [start] = useState(() => {
    const now = new Date();
    const tz = deviceTimeZone();
    const seed = Math.floor(Math.random() * 2 ** 31);
    const session = startSession({
      now,
      tz,
      seed,
      cards: content.cards,
      userCards,
      newPerDay,
      retention,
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
              newPerDay,
            })
          )
        : null;
    return { session, tz, seed, retention, empty };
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
      retention={start.retention}
      onRestart={onRestart}
    />
  );
}

function ActiveSession({
  initial,
  tz,
  seed,
  content,
  getScheduler,
  retention,
  onRestart,
}: {
  initial: SessionState;
  tz: string;
  seed: number;
  content: ContentMap;
  getScheduler: SessionDeps['getScheduler'];
  retention: number;
  onRestart: () => void;
}) {
  const manager = useSyncManager();
  const coarse = useCoarsePointer();
  const pools = useMemo(() => buildChoicePools(content.cards), [content.cards]);
  const deps = useMemo<SessionDeps>(
    () => ({
      now: () => new Date(),
      newEventId: () => uuidv7(),
      retention,
      tz,
      getScheduler,
    }),
    [retention, tz, getScheduler]
  );
  const store = useStore();
  const { outbox } = store;
  const cachedProgress = useCachedProgress();
  const syncStatus = useOptionalSyncStatus();
  const isOffline = syncStatus?.state === 'offline';

  const review = useReviewSession({
    initial,
    deps,
    outbox,
    sync: manager.syncNow,
    subscribeStatus: manager.subscribeStatus,
  });

  const sessionXp = useMemo(() => {
    if (!review.done) return 0;
    return computeSessionXp(initial.cardStates, review.summary.events, getScheduler);
  }, [review.done, review.summary.events, initial.cardStates, getScheduler]);

  useEffect(() => {
    if (review.done && review.summary.cardsReviewed > 0) void requestPersistenceOnce(store);
  }, [review.done, review.summary.cardsReviewed, store]);

  useEffect(() => {
    const onFirstGesture = () => unlockAudio();
    window.addEventListener('pointerdown', onFirstGesture, { once: true });
    window.addEventListener('keydown', onFirstGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
  }, []);

  const { session } = review;
  const runner = session.runner;
  const presented = session.stats.presented;
  const card = runner?.card;
  const choices = useMemo(
    () => (card ? choicesFor(card, pools, seed + presented, coarse) : null),
    [card, pools, seed, presented, coarse]
  );

  if (review.done) {
    const nowMs = Date.now();
    const cardStatesArray = [...session.cardStates.values()];
    const remainingDue =
      session.queue.length > 0
        ? session.queue.length
        : cardStatesArray.filter((c) => c.state !== 'New' && Date.parse(c.due) <= nowMs).length;
    const nextDueMs = cardStatesArray.reduce<number | null>((soonest, c) => {
      if (c.state === 'New') return soonest;
      const due = Date.parse(c.due);
      if (due > nowMs && (soonest === null || due < soonest)) return due;
      return soonest;
    }, null);
    return (
      <PageShell
        showStorageNotice
        title={
          <span className="flex items-baseline gap-3">
            <span lang="ja" className="font-normal">
              {review.summary.cardsReviewed === 0 ? '中断' : '完了'}
            </span>
            <span className="text-sm text-muted-foreground">
              {review.summary.cardsReviewed === 0 ? 'No cards reviewed' : 'Session complete'}
            </span>
          </span>
        }
      >
        <SessionSummary
          summary={review.summary}
          sessionXp={sessionXp}
          streak={cachedProgress.progress?.streak ?? null}
          remainingDue={remainingDue}
          nextDue={nextDueMs === null ? null : new Date(nextDueMs)}
          isOffline={isOffline}
          sync={review.sync}
          onRetry={review.retrySync}
          onKeepReviewing={onRestart}
        />
      </PageShell>
    );
  }

  const live =
    runner &&
    (runner.state === 'intro' || runner.state === 'answering' || runner.state === 'feedback');
  const totalInRun = Math.max(initial.queue.length, 1);
  const progress = Math.min(1, Math.max(0, (totalInRun - session.queue.length) / totalInRun));

  return (
    <Shell
      progress={progress}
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
      {live &&
        (runner.state === 'intro' ? (
          <>
            <InlineHint
              userId={store.userId}
              hintKey="intro"
              text="Brand-new cards open with a preview first. Read it, then tap Got it to start the quiz."
            />
            <CardIntro
              key={presented}
              card={runner.card}
              onContinue={() => review.act({ type: 'acknowledge_intro' })}
            />
          </>
        ) : (
          <>
            {runner.state === 'answering' && (
              <InlineHint
                userId={store.userId}
                hintKey={choices ? 'answering-choice' : 'answering-typed'}
                text={
                  choices
                    ? 'Using a hint caps your rating at Hard.'
                    : 'Kana or romaji are both accepted. Using a hint caps your rating at Hard.'
                }
              />
            )}
            <ReviewCard
              key={presented}
              card={runner.card}
              runner={runner}
              choices={choices}
              onAnswer={(correct) => review.act({ type: 'submit', correct })}
              onHint={() => review.act({ type: 'hint' })}
              onEasy={() => review.act({ type: 'easy' })}
              onContinue={() => review.act({ type: 'continue' })}
              audioControl={
                runner.card.entry &&
                (runner.card.kind === 'listening' ||
                  (runner.card.kind !== 'production' && runner.card.entry.pos !== 'kana') ||
                  runner.state === 'feedback') ? (
                  <AudioButton
                    entry={runner.card.entry}
                    autoPlay={runner.card.kind === 'listening' && runner.state === 'answering'}
                  />
                ) : undefined
              }
            />
            {runner.state === 'feedback' && !runner.event.correct && (
              <div className="mt-4">
                <InlineHint
                  userId={store.userId}
                  hintKey="feedback"
                  text="Saved. Missed cards come back sooner."
                />
              </div>
            )}
          </>
        ))}
      {review.saveError && (
        <div role="alert" className="mt-6 border-t pt-6">
          <p className="text-base">We couldn't save this review on this device.</p>
          <p className="mt-1 text-sm text-muted-foreground">{review.saveError}</p>
          <Button variant="outline" size="xl" className="mt-4 min-h-12" onClick={review.retrySave}>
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

function Shell({
  header,
  progress,
  children,
}: {
  header?: ReactNode;
  progress?: number;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 py-4">
        <div className="flex min-w-0 items-center gap-3">
          {header ?? (
            <Link
              to="/"
              className="rounded-sm text-base font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              Hanji
            </Link>
          )}
        </div>
        <SyncStatusChip />
      </header>
      {typeof progress === 'number' && (
        <div className="mx-auto w-full max-w-3xl px-6">
          <div
            role="progressbar"
            aria-label="Session progress"
            aria-valuenow={Math.round(progress * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-0.5 w-full overflow-hidden rounded-full bg-border"
          >
            <div
              className="h-full bg-foreground transition-[width] duration-300"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
        </div>
      )}
      <main className="mx-auto w-full max-w-3xl px-6 pt-3 pb-10 sm:pt-5">
        <StorageNotice />
        {children}
      </main>
    </div>
  );
}
