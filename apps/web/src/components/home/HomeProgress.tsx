import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import type { HomeProgressOverview } from '@/lib/home-progress';

type HomeProgressProps = {
  overview: HomeProgressOverview;
  isOffline: boolean;
};

const formatStreak = (streak: number | null) => {
  if (streak === null) return '—';
  return `${streak} ${streak === 1 ? 'day' : 'days'}`;
};

export function HomeProgress({ overview, isOffline }: HomeProgressProps) {
  const { level, xp, streak, tripReadiness, units } = overview;

  return (
    <section aria-labelledby="progress-heading" className="mt-12">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="progress-heading" className="text-lg font-medium">
          Progress
        </h2>
        {isOffline && (
          <p role="status" className="text-xs text-muted-foreground">
            Offline — showing saved progress.
          </p>
        )}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <Card size="sm" className="min-w-0">
          <CardHeader>
            <CardDescription>Level</CardDescription>
          </CardHeader>
          <CardContent className="min-w-0">
            <p className="text-2xl leading-none font-extralight tabular-nums sm:text-3xl">
              <span className="text-base text-muted-foreground">Lv. </span>
              {level}
            </p>
            {xp !== null && (
              <p className="mt-2 truncate text-xs text-muted-foreground tabular-nums">{xp} XP</p>
            )}
          </CardContent>
        </Card>

        <Card size="sm" className="min-w-0">
          <CardHeader>
            <CardDescription>Streak</CardDescription>
          </CardHeader>
          <CardContent className="min-w-0">
            <p className="text-2xl leading-none font-extralight tabular-nums sm:text-3xl">
              {formatStreak(streak)}
            </p>
            {streak === null && (
              <p className="mt-2 truncate text-xs text-muted-foreground">Syncs when online</p>
            )}
          </CardContent>
        </Card>

        <Card size="sm" className="col-span-2 min-w-0 sm:col-span-1">
          <CardHeader>
            <CardDescription>Trip readiness</CardDescription>
          </CardHeader>
          <CardContent className="min-w-0">
            <p className="text-2xl leading-none font-extralight tabular-nums sm:text-3xl">
              {tripReadiness.hasScenarios ? `${tripReadiness.percent}%` : '—'}
            </p>
            <div
              role="progressbar"
              aria-label="Trip readiness"
              aria-valuenow={tripReadiness.percent}
              aria-valuemin={0}
              aria-valuemax={100}
              className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted"
            >
              <div
                className="h-full rounded-full bg-foreground transition-[width] duration-300"
                style={{ width: `${tripReadiness.percent}%` }}
              />
            </div>
            <p className="mt-2 truncate text-xs text-muted-foreground tabular-nums">
              {tripReadiness.hasScenarios
                ? `${tripReadiness.known} / ${tripReadiness.total} known`
                : 'No scenario cards yet'}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4 min-w-0">
        <CardHeader>
          <CardTitle>Unit progress</CardTitle>
          <CardDescription>Cards mastered per unit</CardDescription>
        </CardHeader>
        <CardContent className="min-w-0">
          {units.length === 0 ? (
            <p className="text-sm text-muted-foreground">No units available yet.</p>
          ) : (
            <ul className="space-y-4">
              {units.map((unit) => (
                <li key={unit.id} className="min-w-0">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 break-words font-medium">{unit.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {unit.known} / {unit.total} ({unit.percent}%)
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`${unit.title} progress`}
                    aria-valuenow={unit.percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-muted"
                  >
                    <div
                      className="h-full rounded-full bg-foreground transition-[width] duration-300"
                      style={{ width: `${unit.percent}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

export function HomeProgressSkeleton() {
  const bar = 'rounded-sm bg-muted motion-safe:animate-pulse';
  return (
    <div role="status" aria-busy="true" className="mt-12">
      <span className="sr-only">Loading your progress</span>
      <div aria-hidden="true" className={`${bar} h-5 w-24`} />
      <div aria-hidden="true" className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <Card size="sm" className="min-w-0">
          <CardHeader>
            <div className={`${bar} h-4 w-12`} />
          </CardHeader>
          <CardContent>
            <div className={`${bar} h-7 w-16`} />
          </CardContent>
        </Card>
        <Card size="sm" className="min-w-0">
          <CardHeader>
            <div className={`${bar} h-4 w-14`} />
          </CardHeader>
          <CardContent>
            <div className={`${bar} h-7 w-20`} />
          </CardContent>
        </Card>
        <Card size="sm" className="col-span-2 min-w-0 sm:col-span-1">
          <CardHeader>
            <div className={`${bar} h-4 w-24`} />
          </CardHeader>
          <CardContent>
            <div className={`${bar} h-7 w-14`} />
            <div className={`${bar} mt-3 h-2 w-full rounded-full`} />
          </CardContent>
        </Card>
      </div>
      <Card aria-hidden="true" className="mt-4 min-w-0">
        <CardHeader>
          <div className={`${bar} h-5 w-28`} />
          <div className={`${bar} h-4 w-40`} />
        </CardHeader>
        <CardContent className="space-y-4">
          {[0, 1, 2].map((index) => (
            <div key={index}>
              <div className="flex justify-between gap-3">
                <div className={`${bar} h-4 w-32`} />
                <div className={`${bar} h-4 w-16`} />
              </div>
              <div className={`${bar} mt-1.5 h-2 w-full rounded-full`} />
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
