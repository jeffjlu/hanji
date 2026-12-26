import { useNavigate } from 'react-router';
import type { SessionSummary as Summary } from '@hanji/core';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/Card';
import type { SyncState } from '@/lib/session/use-review-session';

export type SessionSummaryProps = {
  summary: Summary;
  sessionXp: number;
  streak: number | null;
  sync: SyncState;
  onRetry: () => void;
};

const percent = (ratio: number) => `${Math.round(ratio * 100)}%`;

const formatStreak = (streak: number | null) => {
  if (streak === null) return '—';
  return `${streak} ${streak === 1 ? 'day' : 'days'}`;
};

export function SessionSummary({ summary, sessionXp, streak, sync, onRetry }: SessionSummaryProps) {
  const navigate = useNavigate();
  return (
    <>
      <h1 className="flex items-baseline gap-3">
        <span lang="ja" className="text-3xl font-light">
          完了
        </span>
        <span className="text-sm text-muted-foreground">Session complete</span>
      </h1>

      <Card className="mt-8">
        <CardHeader>
          <CardDescription>Cards reviewed</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-6xl leading-none font-extralight tabular-nums sm:text-7xl">
            {summary.cardsReviewed}
          </p>
        </CardContent>
      </Card>

      <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card size="sm" className="min-w-0">
          <CardHeader>
            <dt className="text-sm text-muted-foreground">XP earned</dt>
          </CardHeader>
          <CardContent>
            <dd className="text-3xl leading-none font-extralight tabular-nums">+{sessionXp}</dd>
          </CardContent>
        </Card>

        <Card size="sm" className="min-w-0">
          <CardHeader>
            <dt className="text-sm text-muted-foreground">Accuracy</dt>
          </CardHeader>
          <CardContent>
            <dd className="text-3xl leading-none font-extralight tabular-nums">
              {percent(summary.accuracy)}
            </dd>
          </CardContent>
        </Card>

        <Card size="sm" className="min-w-0">
          <CardHeader>
            <dt className="text-sm text-muted-foreground">Streak</dt>
          </CardHeader>
          <CardContent>
            <dd className="text-3xl leading-none font-extralight tabular-nums">
              {formatStreak(streak)}
            </dd>
          </CardContent>
        </Card>
      </dl>

      <p className="mt-4 text-sm text-muted-foreground tabular-nums">
        New cards introduced: {summary.newCardsIntroduced}
      </p>

      <SyncNote sync={sync} onRetry={onRetry} />

      <Button
        size="xl"
        className="mt-10 min-h-12 w-full md:w-auto md:min-w-56"
        onClick={() => navigate('/app')}
      >
        Back to Today
      </Button>
    </>
  );
}

function SyncNote({ sync, onRetry }: { sync: SyncState; onRetry: () => void }) {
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

  const text =
    sync.status === 'synced'
      ? sync.rejected > 0
        ? `Saved, except ${sync.rejected} ${sync.rejected === 1 ? 'review' : 'reviews'} the server turned down. If your device clock is wrong, fix it and they will not be repeated.`
        : 'Your reviews are saved.'
      : 'Saving your reviews…';

  return (
    <p role="status" className="mt-6 text-sm leading-relaxed text-muted-foreground">
      {text}
    </p>
  );
}
