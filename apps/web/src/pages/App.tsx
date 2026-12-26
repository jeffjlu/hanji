import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { type HomeSummary } from '@/lib/home-summary';
import { startNote } from '@/lib/home-message';
import { useHomeData } from '@/lib/queries/home';
import { useHomeProgress } from '@/lib/queries/home-progress';
import { useSyncStatus } from '@/lib/sync/use-sync-status';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { StorageNotice } from '@/components/StorageNotice';
import {
  HomeProgress,
  HomeProgressChips,
  HomeProgressChipsSkeleton,
  HomeProgressSkeleton,
} from '@/components/home/HomeProgress';
import { RejectedBanner } from '@/components/sync/RejectedBanner';
import { UnsyncedWarning } from '@/components/sync/UnsyncedWarning';
import { UpdatePrompt } from '@/components/pwa/UpdatePrompt';
import { unlockAudio } from '@/lib/audio/unlock-audio';
import { AppHeader } from '@/components/layout/AppHeader';

const SESSION_PATH = '/app/session';

export default function AppPage() {
  useDocumentTitle('Today | Hanji');
  const home = useHomeData();
  const progress = useHomeProgress();
  const sync = useSyncStatus();
  const isOffline = sync.state === 'offline';

  return (
    <div className="min-h-screen overflow-x-hidden">
      <AppHeader />
      <main className="mx-auto w-full max-w-4xl px-6 pt-8 pb-16 sm:pt-16">
        <StorageNotice />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="flex items-baseline gap-3">
            <span lang="ja" className="text-3xl font-light">
              今日
            </span>
            <span className="text-sm text-muted-foreground">Today</span>
          </h1>
          {home.status === 'pending' || progress.status === 'pending' ? (
            <HomeProgressChipsSkeleton />
          ) : (
            <HomeProgressChips overview={progress.overview} />
          )}
        </div>

        <UnsyncedWarning />
        <RejectedBanner />
        <UpdatePrompt />

        {home.status === 'pending' && (
          <>
            <HomeSkeleton />
            <HomeProgressSkeleton />
          </>
        )}
        {home.status === 'error' && <HomeError message={home.message} onRetry={home.retry} />}
        {home.status === 'success' && (
          <>
            <HomeContent summary={home.summary} />
            {progress.status === 'pending' ? (
              <HomeProgressSkeleton />
            ) : (
              <HomeProgress overview={progress.overview} isOffline={isOffline} />
            )}
          </>
        )}
      </main>
    </div>
  );
}

function HomeContent({ summary }: { summary: HomeSummary }) {
  const navigate = useNavigate();
  const { counts, newPerDay } = summary;
  const message = startNote(summary);
  const introducedPct =
    newPerDay > 0 ? Math.min(100, (counts.introducedToday / newPerDay) * 100) : 0;

  return (
    <Card className="mt-6">
      <CardContent className="p-6">
        <dl className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-0">
          <div className="md:border-r md:pr-6">
            <dt className="text-xs text-muted-foreground">Reviews due</dt>
            <dd className="mt-1 text-3xl leading-none font-medium tabular-nums">{counts.due}</dd>
          </div>
          <div className="flex items-baseline justify-between border-t pt-4 md:flex-col md:justify-start md:border-t-0 md:border-r md:px-6 md:pt-0">
            <dt className="text-xs text-muted-foreground">New cards available</dt>
            <dd className="text-lg font-medium tabular-nums md:mt-1 md:text-xl md:leading-none">
              {counts.newCards}
            </dd>
          </div>
          <div className="flex flex-col border-t pt-4 md:border-t-0 md:pt-0 md:pl-6">
            <div className="flex items-baseline justify-between md:flex-col md:justify-start">
              <dt className="text-xs text-muted-foreground">Introduced today</dt>
              <dd className="text-lg font-medium tabular-nums md:mt-1 md:text-xl md:leading-none">
                {counts.introducedToday}
                <span className="text-muted-foreground"> / {newPerDay}</span>
              </dd>
            </div>
            <div
              aria-hidden="true"
              className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted"
            >
              <div
                className="h-full rounded-full bg-emerald-600/100 transition-[width] duration-300"
                style={{ width: `${introducedPct}%` }}
              />
            </div>
          </div>
        </dl>

        <Button
          size="xl"
          className="mt-6 w-full"
          disabled={!summary.canStart}
          aria-describedby={message ? 'start-note' : undefined}
          onClick={() => {
            unlockAudio(); // must run inside the tap, before navigating
            navigate(SESSION_PATH);
          }}
        >
          Start session
        </Button>

        {message && (
          <p
            id="start-note"
            role="status"
            className="mt-3 text-center text-sm leading-relaxed text-muted-foreground"
          >
            {message}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function HomeSkeleton() {
  const bar = 'rounded-sm bg-muted motion-safe:animate-pulse';
  return (
    <div role="status" aria-busy="true" className="mt-6">
      <span className="sr-only">Loading your study data</span>
      <Card aria-hidden="true">
        <CardContent className="p-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-0">
            <div className="md:border-r md:pr-6">
              <div className={`${bar} h-3 w-20`} />
              <div className={`${bar} mt-2 h-8 w-14`} />
            </div>
            <div className="flex justify-between border-t pt-4 md:flex-col md:justify-start md:border-t-0 md:border-r md:px-6 md:pt-0">
              <div className={`${bar} h-3 w-28`} />
              <div className={`${bar} mt-2 h-5 w-10`} />
            </div>
            <div className="flex flex-col border-t pt-4 md:border-t-0 md:pt-0 md:pl-6">
              <div className={`${bar} h-3 w-24`} />
              <div className={`${bar} mt-2 h-5 w-16`} />
              <div className={`${bar} mt-2 h-1.5 w-full rounded-full`} />
            </div>
          </div>
          <div className={`${bar} mt-6 h-12 w-full`} />
        </CardContent>
      </Card>
    </div>
  );
}

function HomeError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="mt-10 border-t pt-8">
      <p className="text-base">We couldn't load your study data.</p>
      <p className="mt-1 text-sm text-muted-foreground">{message}</p>
      <Button variant="outline" size="xl" className="mt-6" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
