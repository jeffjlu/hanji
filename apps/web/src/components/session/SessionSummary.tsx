import { useNavigate } from 'react-router';
import type { SessionSummary as Summary } from '@hanji/core';
import { Button } from '@/components/ui/Button';
import type { SyncState } from '@/lib/session/use-review-session';

export type SessionSummaryProps = {
  summary: Summary;
  sync: SyncState;
  onRetry: () => void;
};

const percent = (ratio: number) => `${Math.round(ratio * 100)}%`;

export function SessionSummary({ summary, sync, onRetry }: SessionSummaryProps) {
  const navigate = useNavigate();
  return (
    <>
      <h1 className="flex items-baseline gap-3">
        <span lang="ja" className="text-3xl font-light">
          完了
        </span>
        <span className="text-sm text-muted-foreground">Session complete</span>
      </h1>

      <dl className="mt-10 border-y md:grid md:grid-cols-3">
        <div className="py-8 md:border-r md:pr-8">
          <dt className="text-sm text-muted-foreground">Cards reviewed</dt>
          <dd className="mt-2 text-7xl leading-none font-extralight tabular-nums">
            {summary.cardsReviewed}
          </dd>
        </div>
        <div className="flex items-baseline justify-between border-t py-4 md:flex-col md:justify-start md:border-t-0 md:border-r md:px-8 md:py-8">
          <dt className="text-sm text-muted-foreground">Accuracy</dt>
          <dd className="text-lg tabular-nums md:mt-2 md:text-5xl md:leading-none md:font-extralight">
            {percent(summary.accuracy)}
          </dd>
        </div>
        <div className="flex items-baseline justify-between border-t py-4 md:flex-col md:justify-start md:border-t-0 md:py-8 md:pl-8">
          <dt className="text-sm text-muted-foreground">New cards introduced</dt>
          <dd className="text-lg tabular-nums md:mt-2 md:text-5xl md:leading-none md:font-extralight">
            {summary.newCardsIntroduced}
          </dd>
        </div>
      </dl>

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
