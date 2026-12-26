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

const MOCK_PROGRESS_OVERVIEW = {
  level: 4,
  xp: 620,
  streak: 7,
  knownCount: 318,
  tripReadiness: {
    ratio: 318 / 840,
    hasScenarios: true,
    known: 318,
    total: 840,
    percent: 38,
  },
  units: [
    {
      id: '1',
      slug: 'basics-and-greetings',
      title: 'Basics and greetings',
      known: 82,
      total: 97,
      percent: 85,
      ratio: 82 / 97,
    },
    {
      id: '2',
      slug: 'directions',
      title: 'Directions',
      known: 54,
      total: 105,
      percent: 51,
      ratio: 54 / 105,
    },
    {
      id: '3',
      slug: 'food-and-ordering',
      title: 'Food and ordering',
      known: 90,
      total: 90,
      percent: 100,
      ratio: 1,
    },
    {
      id: '4',
      slug: 'health-and-emergencies',
      title: 'Health and emergencies',
      known: 12,
      total: 114,
      percent: 11,
      ratio: 12 / 114,
    },
    {
      id: '5',
      slug: 'lodging',
      title: 'Lodging',
      known: 35,
      total: 88,
      percent: 40,
      ratio: 35 / 88,
    },
    {
      id: '6',
      slug: 'numbers-prices-time',
      title: 'Numbers, prices and time',
      known: 45,
      total: 115,
      percent: 39,
      ratio: 45 / 115,
    },
    {
      id: '7',
      slug: 'shopping-and-money',
      title: 'Shopping and money',
      known: 0,
      total: 112,
      percent: 0,
      ratio: 0,
    },
    { id: '8', slug: 'transit', title: 'Transit', known: 0, total: 119, percent: 0, ratio: 0 },
  ],
};

export default function AppPage() {
  useDocumentTitle('Today | Hanji');
  const home = useHomeData();
  const progress = useHomeProgress();
  const sync = useSyncStatus();
  const isOffline = sync.state === 'offline';

  return (
    <div className="min-h-screen overflow-x-hidden">
      <AppHeader />
      <main className="mx-auto w-full max-w-4xl px-6 pt-4 pb-16 sm:pt-8">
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
            <HomeProgressChips overview={MOCK_PROGRESS_OVERVIEW} />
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
              <HomeProgress overview={MOCK_PROGRESS_OVERVIEW} isOffline={isOffline} />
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
  const newLeft = Math.max(0, newPerDay - counts.introducedToday);

  return (
    <Card className="mt-6">
      <CardContent className="p-6">
        <dl className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-0">
          <div className="md:border-r md:pr-6">
            <dt className="text-sm text-muted-foreground">Reviews due</dt>
            <dd className="mt-1 text-2xl leading-none font-medium tabular-nums">{counts.due}</dd>
          </div>
          <div className="flex flex-col border-t pt-4 md:border-t-0 md:pt-0 md:pl-6">
            <div className="flex items-baseline justify-between md:flex-col md:justify-start">
              <dt className="text-sm text-muted-foreground">New today</dt>
              <dd className="mt-1 text-2xl leading-none font-medium tabular-nums">
                {newLeft}
                <span className="text-base font-normal text-muted-foreground">
                  {' '}
                  left of {newPerDay}
                </span>
              </dd>
            </div>
            <div className="mt-2.5 flex items-center gap-2.5">
              <div
                role="progressbar"
                aria-label="Daily new cards introduced"
                aria-valuenow={Math.round(introducedPct)}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-700"
              >
                <div
                  className="h-full rounded-full bg-emerald-700 transition-[width] duration-300 dark:bg-emerald-400"
                  style={{ width: `${introducedPct}%` }}
                />
              </div>
              <span className="shrink-0 text-xs leading-none text-muted-foreground tabular-nums">
                {counts.introducedToday} done
              </span>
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
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-0">
            <div className="md:border-r md:pr-6">
              <div className={`${bar} h-4 w-24`} />
              <div className={`${bar} mt-2 h-6 w-14`} />
            </div>
            <div className="flex flex-col border-t pt-4 md:border-t-0 md:pt-0 md:pl-6">
              <div className={`${bar} h-4 w-24`} />
              <div className={`${bar} mt-2 h-6 w-28`} />
              <div className={`${bar} mt-2.5 h-1.5 w-full rounded-full`} />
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
