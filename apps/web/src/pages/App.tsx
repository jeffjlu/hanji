import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/Button';
import { type HomeSummary } from '@/lib/home-summary';
import { startNote } from '@/lib/home-message';
import { useCurrentUser } from '@/lib/queries/auth';
import { useHomeData } from '@/lib/queries/home';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { SignOut } from '@/components/auth/SignOut';
import { StorageNotice } from '@/components/StorageNotice';
import { readIdentity } from '@/lib/auth/identity';
import { RejectedBanner } from '@/components/sync/RejectedBanner';
import { SyncStatusChip } from '@/components/sync/SyncStatusChip';
import { UnsyncedWarning } from '@/components/sync/UnsyncedWarning';
import { UpdatePrompt } from '@/components/pwa/UpdatePrompt';
import { unlockAudio } from '@/lib/audio/unlock-audio';

const SESSION_PATH = '/app/session';

export default function AppPage() {
  useDocumentTitle('Today | Hanji');
  const { data: user } = useCurrentUser();
  const email = user?.email ?? readIdentity()?.email;
  const home = useHomeData();

  return (
    <div className="min-h-screen">
      {' '}
      <header className="mx-auto flex w-full max-w-xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 py-4">
        {' '}
        <div className="flex min-w-0 items-center gap-3">
          <span className="text-base font-medium">Hanji</span>
          <SyncStatusChip />{' '}
        </div>
        {email && (
          <span className="hidden max-w-60 truncate text-sm text-muted-foreground sm:block">
            {email}
          </span>
        )}
        <SignOut />
      </header>
      <main className="mx-auto w-full max-w-xl px-6 pt-8 pb-16 sm:pt-16">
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

        {home.status === 'pending' && <HomeSkeleton />}
        {home.status === 'error' && <HomeError message={home.message} onRetry={home.retry} />}
        {home.status === 'success' && <HomeContent summary={home.summary} />}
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
      <dl className="mt-10">
        <div className="border-t py-8">
          <dt className="text-sm text-muted-foreground">Reviews due</dt>
          <dd className="mt-2 text-7xl leading-none font-extralight tabular-nums">{counts.due}</dd>
        </div>
        <div className="flex items-baseline justify-between border-t py-4">
          <dt className="text-sm text-muted-foreground">New cards available</dt>
          <dd className="text-lg tabular-nums">{counts.newCards}</dd>
        </div>
        <div className="flex items-baseline justify-between border-y py-4">
          <dt className="text-sm text-muted-foreground">Introduced today</dt>
          <dd className="text-lg tabular-nums">
            {counts.introducedToday}
            <span className="text-muted-foreground"> / {newPerDay}</span>
          </dd>
        </div>
      </dl>

      <Button
        size="xl"
        className="mt-10 w-full"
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
          className="mt-4 text-sm leading-relaxed text-muted-foreground"
        >
          {message}
        </p>
      )}
    </>
  );
}

function HomeSkeleton() {
  const bar = 'rounded-sm bg-muted motion-safe:animate-pulse';
  return (
    <div role="status" aria-busy="true" className="mt-10">
      <span className="sr-only">Loading your study data</span>
      <div aria-hidden="true" className="border-t py-8">
        <div className={`${bar} h-4 w-24`} />
        <div className={`${bar} mt-3 h-[4.5rem] w-28`} />
      </div>
      <div aria-hidden="true" className="flex justify-between border-t py-4">
        <div className={`${bar} h-5 w-36`} />
        <div className={`${bar} h-5 w-8`} />
      </div>
      <div aria-hidden="true" className="flex justify-between border-y py-4">
        <div className={`${bar} h-5 w-32`} />
        <div className={`${bar} h-5 w-14`} />
      </div>
      <div aria-hidden="true" className={`${bar} mt-10 h-12 w-full`} />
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
