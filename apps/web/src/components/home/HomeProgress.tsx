import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import type { HomeProgressOverview } from '@/lib/home-progress';

type HomeProgressProps = {
  overview: HomeProgressOverview;
  isOffline: boolean;
};

const formatStreakChip = (streak: number | null) => {
  if (streak === null) return '—';
  return `${streak}d streak`;
};

export function HomeProgressChips({ overview }: Pick<HomeProgressProps, 'overview'>) {
  const { level, xp, streak } = overview;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium tabular-nums">
        Lv. {level}
        {xp !== null && <span className="text-muted-foreground"> · {xp} XP</span>}
      </span>
      <span
        className="inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium tabular-nums"
        title={streak === null ? 'Syncs when online' : undefined}
      >
        {formatStreakChip(streak)}
      </span>
    </div>
  );
}

export function HomeProgressChipsSkeleton() {
  const bar = 'rounded-full bg-muted motion-safe:animate-pulse';
  return (
    <div aria-hidden="true" className="flex items-center gap-2">
      <div className={`${bar} h-6 w-20`} />
      <div className={`${bar} h-6 w-20`} />
    </div>
  );
}

export function HomeProgress({ overview, isOffline }: HomeProgressProps) {
  const { tripReadiness, units } = overview;

  return (
    <section aria-labelledby="trip-readiness-heading" className="mt-6">
      <Card className="min-w-0">
        <CardHeader>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <CardTitle id="trip-readiness-heading">Trip readiness</CardTitle>
            <span className="text-lg font-medium tabular-nums">
              {tripReadiness.hasScenarios ? `${tripReadiness.percent}%` : '—'}
            </span>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <CardDescription className="tabular-nums">
              {tripReadiness.hasScenarios
                ? `${tripReadiness.known} / ${tripReadiness.total} known`
                : 'No scenario cards yet'}
            </CardDescription>
            {isOffline && (
              <p role="status" className="text-xs text-muted-foreground">
                Offline — showing saved progress.
              </p>
            )}
          </div>
          <div
            role="progressbar"
            aria-label="Trip readiness"
            aria-valuenow={tripReadiness.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full bg-emerald-600/100 transition-[width] duration-300 dark:bg-green-400/85"
              style={{ width: `${tripReadiness.percent}%` }}
            />
          </div>
        </CardHeader>
        <CardContent className="min-w-0 border-t pt-6">
          {units.length === 0 ? (
            <p className="text-sm text-muted-foreground">No units available yet.</p>
          ) : (
            <ul className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
              {units.map((unit) => (
                <li key={unit.id} className="min-w-0">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 break-words font-medium">{unit.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {unit.known} / {unit.total}
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`${unit.title} progress`}
                    aria-valuenow={unit.percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-muted"
                  >
                    <div
                      className="h-full rounded-full bg-emerald-600/100 transition-[width] duration-300 dark:bg-green-400/80"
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
    <div role="status" aria-busy="true" className="mt-6">
      <span className="sr-only">Loading your progress</span>
      <Card aria-hidden="true" className="min-w-0">
        <CardHeader>
          <div className="flex items-baseline justify-between gap-2">
            <div className={`${bar} h-5 w-32`} />
            <div className={`${bar} h-5 w-10`} />
          </div>
          <div className={`${bar} h-4 w-24`} />
          <div className={`${bar} mt-2 h-2 w-full rounded-full`} />
        </CardHeader>
        <CardContent className="border-t pt-6">
          <div className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <div key={index}>
                <div className="flex justify-between gap-3">
                  <div className={`${bar} h-4 w-32`} />
                  <div className={`${bar} h-4 w-12`} />
                </div>
                <div className={`${bar} mt-1.5 h-1.5 w-full rounded-full`} />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
