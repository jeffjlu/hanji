import { useNavigate } from 'react-router';
import { STREAK_MIN_REVIEWS_PER_DAY, type SessionSummary as Summary } from '@hanji/core';
import { Button } from '@/components/ui/Button';
import type { SyncState } from '@/lib/session/use-review-session';

export type SessionSummaryProps = {
  summary: Summary;
  sessionXp: number;
  streak: number | null;
  remainingDue: number;
  nextDue: Date | null;
  isOffline: boolean;
  sync: SyncState;
  onRetry: () => void;
  onKeepReviewing?: () => void;
};

const percent = (ratio: number) => `${Math.round(ratio * 100)}%`;

function formatStreak(streak: number | null, cardsReviewed: number): string {
  if (streak !== null && streak > 0) {
    return `${streak}-${streak === 1 ? 'day' : 'days'} streak`;
  }
  const remaining = Math.max(0, STREAK_MIN_REVIEWS_PER_DAY - cardsReviewed);
  if (remaining === 0) {
    return 'Streak goal reached today';
  }
  return `${remaining} more ${remaining === 1 ? 'card' : 'cards'} today to start a streak`;
}

function formatNextDue(remainingDue: number, nextDue: Date | null): string {
  if (remainingDue > 0) {
    return `${remainingDue} ${remainingDue === 1 ? 'card' : 'cards'} still due`;
  }
  if (!nextDue) return 'All caught up for now';
  const now = new Date();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const dueDay = new Date(nextDue.getFullYear(), nextDue.getMonth(), nextDue.getDate());
  if (dueDay.getTime() === tomorrow.getTime()) return 'Next review tomorrow';
  if (dueDay.getTime() <= now.getTime()) return 'More reviews later today';
  return `Next review ${dueDay.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

export function SessionSummary({
  summary,
  sessionXp,
  streak,
  remainingDue,
  nextDue,
  isOffline,
  sync,
  onRetry,
  onKeepReviewing,
}: SessionSummaryProps) {
  const navigate = useNavigate();
  const isEmpty = summary.cardsReviewed === 0;
  const hasMore = remainingDue > 0 && Boolean(onKeepReviewing);

  return (
    <>
      <h1 className="flex items-baseline gap-3">
        <span lang="ja" className="text-3xl font-normal">
          {isEmpty ? '中断' : '完了'}
        </span>
        <span className="text-sm text-muted-foreground">
          {isEmpty ? 'No cards reviewed' : 'Session complete'}
        </span>
      </h1>

      <dl className="mt-8 grid grid-cols-2 overflow-hidden rounded-xl border sm:grid-cols-4">
        <div className="border-r border-b p-4 sm:border-b-0 sm:p-5">
          <dt className="text-xs text-muted-foreground">Cards reviewed</dt>
          <dd className="mt-1.5 text-2xl leading-none font-light tabular-nums">
            {summary.cardsReviewed}
          </dd>
        </div>

        <div className="border-b p-4 sm:border-r sm:border-b-0 sm:p-5">
          <dt className="text-xs text-muted-foreground">XP earned</dt>
          <dd className="mt-1.5 text-2xl leading-none font-light tabular-nums">
            {isEmpty ? '—' : `+${sessionXp}`}
          </dd>
        </div>

        <div className="border-r p-4 sm:p-5">
          <dt className="text-xs text-muted-foreground">Accuracy</dt>
          <dd className="mt-1.5 text-2xl leading-none font-light tabular-nums">
            {isEmpty ? '—' : percent(summary.accuracy)}
          </dd>
        </div>

        <div className="p-4 sm:p-5">
          <dt className="text-xs text-muted-foreground">New cards</dt>
          <dd className="mt-1.5 text-2xl leading-none font-light tabular-nums">
            {summary.newCardsIntroduced}
          </dd>
        </div>
      </dl>

      <div className="mt-6 space-y-1 text-sm tabular-nums">
        <p className="font-medium text-foreground">{formatNextDue(remainingDue, nextDue)}</p>
        <p className="text-muted-foreground">{formatStreak(streak, summary.cardsReviewed)}</p>
      </div>

      <SyncNote sync={sync} isOffline={isOffline} isEmpty={isEmpty} onRetry={onRetry} />

      <div className="mt-10 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        {hasMore ? (
          <>
            <Button
              size="xl"
              className="min-h-12 w-full md:w-auto md:min-w-48"
              onClick={onKeepReviewing}
            >
              {isEmpty ? 'Resume session' : 'Keep reviewing'}
            </Button>
            <Button
              variant="outline"
              size="xl"
              className="min-h-12 w-full md:w-auto md:min-w-48"
              onClick={() => navigate('/app')}
            >
              Back to Today
            </Button>
          </>
        ) : (
          <Button
            size="xl"
            className="min-h-12 w-full md:w-auto md:min-w-56"
            onClick={() => navigate('/app')}
          >
            Back to Today
          </Button>
        )}
      </div>
    </>
  );
}

function SyncNote({
  sync,
  isOffline,
  isEmpty,
  onRetry,
}: {
  sync: SyncState;
  isOffline: boolean;
  isEmpty: boolean;
  onRetry: () => void;
}) {
  if (isEmpty) return null;

  if (sync.status === 'failed') {
    return (
      <div role="alert" className="mt-6">
        <p className="text-base">We couldn't save your reviews.</p>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          {sync.message} Your reviews stay on this device and will be sent on a later sync.
        </p>
        <Button variant="outline" size="xl" className="mt-4 min-h-12" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  }

  if (isOffline) {
    return (
      <p role="status" className="mt-6 text-sm leading-relaxed text-muted-foreground">
        Saved on this device. Will sync when you're online.
      </p>
    );
  }

  if (sync.status === 'synced' && sync.rejected > 0) {
    return (
      <p role="status" className="mt-6 text-sm leading-relaxed text-muted-foreground">
        Saved, except {sync.rejected} {sync.rejected === 1 ? 'review' : 'reviews'} the server turned
        down. If your device clock is wrong, fix it and they will not be repeated.
      </p>
    );
  }

  if (sync.status === 'syncing') {
    return (
      <p role="status" className="mt-6 text-sm leading-relaxed text-muted-foreground">
        Saving your reviews…
      </p>
    );
  }

  return null;
}
