import { useNavigate } from 'react-router';
import { MAX_OVERDUE_CARDS } from '@hanji/core';
import { Button } from '@/components/ui/Button';
import { type HomeSummary } from '@/lib/home-summary';
import { useCurrentUser, useLogout } from '@/lib/queries/auth';
import { useHomeData } from '@/lib/queries/home';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

const SESSION_PATH = '/app/session';

export default function AppPage() {
  useDocumentTitle('Today | Hanji');
  const { data: user } = useCurrentUser();
  const logout = useLogout();
  const home = useHomeData();

  async function handleLogout() {
    try {
      await logout.mutateAsync();
    } catch (error) {
      console.error(error);
    }
  }

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex w-full max-w-xl items-center justify-between gap-4 px-6 py-4">
        <span className="text-base font-medium">Hanji</span>
        <div className="flex min-w-0 items-center gap-2">
          {user && (
            <span className="hidden truncate text-sm text-muted-foreground sm:block">
              {user.email}
            </span>
          )}
          <Button
            variant="ghost"
            className="min-h-11 px-3"
            onClick={handleLogout}
            disabled={logout.isPending}
          >
            Sign out
          </Button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-xl px-6 pt-8 pb-16 sm:pt-16">
        <h1 className="flex items-baseline gap-3">
          <span lang="ja" className="text-3xl font-light">
            今日
          </span>
          <span className="text-sm text-muted-foreground">Today</span>
        </h1>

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
  const message = statusMessage(summary);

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
        onClick={() => navigate(SESSION_PATH)}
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

/** One plain sentence on why the session looks the way it does. Null when nothing needs saying. */
function statusMessage(summary: HomeSummary): string | null {
  if (summary.canStart) {
    if (summary.notice === 'backlog') {
      return `More than ${MAX_OVERDUE_CARDS} reviews are overdue, so new cards are paused until you catch up.`;
    }
    if (summary.notice === 'cap') {
      return `You've reached today's limit of ${summary.newPerDay} new cards. This session has reviews only.`;
    }
    return null;
  }

  switch (summary.emptyReason) {
    case 'no-content':
      return 'No lessons are loaded yet. Run pnpm db:seed to load the starter set.';
    case 'cap':
      return `You've reached today's limit of ${summary.newPerDay} new cards and nothing is due. Come back tomorrow.`;
    default:
      return summary.nextDue
        ? `Nothing is due right now. Your next review is ${formatWhen(summary.nextDue, summary.now)}.`
        : "You're all caught up. There are no new cards left to learn.";
  }
}

function formatWhen(date: Date, now: Date): string {
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (date.toDateString() === now.toDateString()) return `today at ${time}`;
  const day = date.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  return `${day} at ${time}`;
}
