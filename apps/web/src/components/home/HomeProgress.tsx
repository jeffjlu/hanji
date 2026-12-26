import { Check } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import type { HomeProgressOverview } from '@/lib/home-progress';

type HomeProgressProps = {
  overview: HomeProgressOverview;
  isOffline: boolean;
};

const UNIT_TITLE_OVERRIDES: Record<string, string> = {
  'basics-and-greetings': 'Basics and greetings',
  directions: 'Directions',
  'food-and-ordering': 'Food and ordering',
  'health-and-emergencies': 'Health and emergencies',
  lodging: 'Lodging',
  'numbers-prices-time': 'Numbers, prices and time',
  'shopping-and-money': 'Shopping and money',
  transit: 'Transit',
};

function formatUnitTitle(slug: string, fallbackTitle: string): string {
  const override = UNIT_TITLE_OVERRIDES[slug];
  if (override) return override;
  const trimmed = fallbackTitle.trim();
  if (!trimmed) return fallbackTitle;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
}

const formatStreakChip = (streak: number | null) => {
  if (streak === null) return '—';
  return `${streak}d streak`;
};

export function HomeProgressChips({ overview }: Pick<HomeProgressProps, 'overview'>) {
  const { level, xp, streak } = overview;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums">
      <span className="font-medium text-foreground">
        Lv. {level}
        {xp !== null && (
          <span className="font-normal text-muted-foreground"> &middot; {xp} XP</span>
        )}
      </span>
      <span aria-hidden="true" className="text-muted-foreground/50">
        |
      </span>
      <span
        className="font-medium text-foreground"
        title={streak === null ? 'Syncs when online' : undefined}
      >
        {formatStreakChip(streak)}
      </span>
    </div>
  );
}

export function HomeProgressChipsSkeleton() {
  const bar = 'rounded-sm bg-muted motion-safe:animate-pulse';
  return (
    <div aria-hidden="true" className="flex items-center gap-3">
      <div className={`${bar} h-4 w-20`} />
      <div className={`${bar} h-4 w-16`} />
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
            className="mt-2 h-2 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-700"
          >
            <div
              className="h-full rounded-full bg-emerald-700 transition-[width] duration-300 dark:bg-emerald-400"
              style={{ width: `${tripReadiness.percent}%` }}
            />
          </div>
        </CardHeader>
        <CardContent className="min-w-0 border-t pt-6">
          {units.length === 0 ? (
            <p className="text-sm text-muted-foreground">No units available yet.</p>
          ) : (
            <ul className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
              {units.map((unit) => {
                const title = formatUnitTitle(unit.slug, unit.title);
                const isComplete = unit.total > 0 && unit.known >= unit.total;
                return (
                  <li key={unit.id} className="min-w-0">
                    <div className="flex items-baseline justify-between gap-3 text-sm leading-5">
                      <span className="min-w-0 break-words font-medium">{title}</span>
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs leading-5 text-muted-foreground tabular-nums">
                        {isComplete && (
                          <>
                            <Check
                              aria-hidden="true"
                              className="size-3.5 shrink-0 text-emerald-700 dark:text-emerald-400"
                            />
                            <span className="sr-only">Complete:</span>
                          </>
                        )}
                        {unit.known} / {unit.total}
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-label={`${title} progress`}
                      aria-valuenow={unit.percent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-700"
                    >
                      <div
                        className="h-full rounded-full bg-emerald-700 transition-[width] duration-300 dark:bg-emerald-400"
                        style={{ width: `${unit.percent}%` }}
                      />
                    </div>
                  </li>
                );
              })}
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
