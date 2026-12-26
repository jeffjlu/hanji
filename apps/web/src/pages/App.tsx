import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/Button';
import { type HomeSummary } from '@/lib/home-summary';
import { startNote } from '@/lib/home-message';
import { useHomeData } from '@/lib/queries/home';
import { useHomeProgress } from '@/lib/queries/home-progress';
import { useSyncStatus } from '@/lib/sync/use-sync-status';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { StorageNotice } from '@/components/StorageNotice';
import { HomeProgress, HomeProgressSkeleton } from '@/components/home/HomeProgress';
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
        <h1 className="flex items-baseline gap-3">
          <span lang="ja" className="text-3xl font-light">
            今日
          </span>
          <span className="text-sm text-muted-foreground">Today</span>
        </h1>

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

  return (
    <>
      <dl className="mt-10 border-y md:grid md:grid-cols-3">
        <div className="py-8 md:border-r md:pr-8">
          <dt className="text-sm text-muted-foreground">Reviews due</dt>
          <dd className="mt-2 text-7xl leading-none font-extralight tabular-nums">{counts.due}</dd>
        </div>
        <div className="flex items-baseline justify-between border-t py-4 md:flex-col md:justify-start md:border-t-0 md:border-r md:px-8 md:py-8">
          <dt className="text-sm text-muted-foreground">New cards available</dt>
          <dd className="text-lg tabular-nums md:mt-2 md:text-5xl md:leading-none md:font-extralight">
            {counts.newCards}
          </dd>
        </div>
        <div className="flex items-baseline justify-between border-t py-4 md:flex-col md:justify-start md:border-t-0 md:py-8 md:pl-8">
          <dt className="text-sm text-muted-foreground">Introduced today</dt>
          <dd className="text-lg tabular-nums md:mt-2 md:text-5xl md:leading-none md:font-extralight">
            {counts.introducedToday}
            <span className="text-muted-foreground md:text-2xl"> / {newPerDay}</span>
          </dd>
        </div>
      </dl>

      <div className="mt-10 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <Button
          size="xl"
          className="w-full md:w-auto md:min-w-56"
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
            className="text-sm leading-relaxed text-muted-foreground md:text-right"
          >
            {message}
          </p>
        )}
      </div>
    </>
  );
}

function HomeSkeleton() {
  const bar = 'rounded-sm bg-muted motion-safe:animate-pulse';
  return (
    <div role="status" aria-busy="true" className="mt-10">
      <span className="sr-only">Loading your study data</span>
      <div aria-hidden="true" className="border-y md:grid md:grid-cols-3">
        <div className="py-8 md:border-r md:pr-8">
          <div className={`${bar} h-4 w-24`} />
          <div className={`${bar} mt-3 h-[4.5rem] w-28`} />
        </div>
        <div className="flex justify-between border-t py-4 md:flex-col md:justify-start md:border-t-0 md:border-r md:px-8 md:py-8">
          <div className={`${bar} h-5 w-36`} />
          <div className={`${bar} h-5 w-8 md:mt-3 md:h-12 md:w-16`} />
        </div>
        <div className="flex justify-between border-t py-4 md:flex-col md:justify-start md:border-t-0 md:py-8 md:pl-8">
          <div className={`${bar} h-5 w-32`} />
          <div className={`${bar} h-5 w-14 md:mt-3 md:h-12 md:w-24`} />
        </div>
      </div>
      <div aria-hidden="true" className={`${bar} mt-10 h-12 w-full md:w-56`} />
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
