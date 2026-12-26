import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  KNOWN_MIN_RETRIEVABILITY,
  KNOWN_MIN_STABILITY_DAYS,
  MAX_LEVEL,
  MS_PER_DAY,
  levelThreshold,
} from '@hanji/core';
import { AppHeader } from '@/components/layout/AppHeader';
import { StorageNotice } from '@/components/StorageNotice';
import { buttonVariants } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { useHomeProgress } from '@/lib/queries/home-progress';
import { useStudyData } from '@/lib/queries/study-data';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

type ForecastDay = {
  dayOffset: number;
  label: string;
  count: number;
};

const WEEKLY_TICK_OFFSETS = [0, 7, 14, 21, 29] as const;

function buildReviewForecast(
  userCards: readonly { state: string; due: string }[],
  now: Date
): ForecastDay[] {
  const startOfToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const counts = Array.from({ length: 30 }, () => 0);

  for (const card of userCards) {
    if (card.state === 'New') continue;
    const dueMs = Date.parse(card.due);
    if (Number.isNaN(dueMs)) continue;
    const diffDays = Math.floor((dueMs - startOfToday) / MS_PER_DAY);
    if (diffDays <= 0) {
      counts[0] = (counts[0] ?? 0) + 1;
    } else if (diffDays < 30) {
      counts[diffDays] = (counts[diffDays] ?? 0) + 1;
    }
  }

  return counts.map((count, dayOffset) => {
    const date = new Date(startOfToday + dayOffset * MS_PER_DAY);
    const label =
      dayOffset === 0
        ? 'Today'
        : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
    return { dayOffset, label, count };
  });
}

function formatStreak(days: number | null): string {
  if (days === null) return '—';
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

function formatLevelHint(level: number, knownCount: number): string {
  if (level >= MAX_LEVEL) return 'Max level';
  const nextThreshold = Math.ceil(levelThreshold(level + 1));
  const remaining = Math.max(0, nextThreshold - knownCount);
  return `${remaining} more known ${remaining === 1 ? 'card' : 'cards'} to level ${level + 1}`;
}

export default function StatsPage() {
  useDocumentTitle('Stats | Hanji');
  const progress = useHomeProgress();
  const study = useStudyData();
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [focusedDay, setFocusedDay] = useState(0);
  const [knownTooltipOpen, setKnownTooltipOpen] = useState(false);
  const barRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const forecast = useMemo(() => {
    if (study.status !== 'ready') return [];
    return buildReviewForecast(study.userCards, new Date());
  }, [study]);

  const totalScheduled = useMemo(() => forecast.reduce((sum, d) => sum + d.count, 0), [forecast]);

  const maxForecast = useMemo(
    () => forecast.reduce((max, d) => Math.max(max, d.count), 0),
    [forecast]
  );

  const activeDay = selectedDay === null ? null : (forecast[selectedDay] ?? null);

  const loading = progress.status === 'pending' || study.status === 'pending';
  const overview = progress.status === 'ready' ? progress.overview : null;

  function moveFocus(nextOffset: number) {
    const clamped = Math.max(0, Math.min(forecast.length - 1, nextOffset));
    setFocusedDay(clamped);
    setSelectedDay(clamped);
    barRefs.current[clamped]?.focus();
  }

  return (
    <div className="min-h-screen overflow-x-hidden">
      <AppHeader />
      <main className="mx-auto w-full max-w-4xl px-6 pt-8 pb-16 sm:pt-12">
        <StorageNotice />
        <h1 className="text-3xl font-light">Stats</h1>

        {loading && <StatsSkeleton />}

        {!loading && overview && (
          <>
            <dl className="mt-8 grid grid-cols-2 rounded-xl border sm:grid-cols-4">
              <div className="rounded-tl-xl border-r border-b p-4 sm:rounded-bl-xl sm:border-b-0 sm:p-5">
                <dt className="text-xs text-muted-foreground">Known cards</dt>
                <dd className="mt-1.5 text-2xl leading-none font-light tabular-nums">
                  {overview.knownCount}
                </dd>
                <div className="relative mt-2">
                  <button
                    type="button"
                    aria-expanded={knownTooltipOpen}
                    aria-describedby={knownTooltipOpen ? 'known-cards-tooltip' : undefined}
                    onMouseEnter={() => setKnownTooltipOpen(true)}
                    onMouseLeave={() => setKnownTooltipOpen(false)}
                    onFocus={() => setKnownTooltipOpen(true)}
                    onBlur={() => setKnownTooltipOpen(false)}
                    onClick={() => setKnownTooltipOpen((open) => !open)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setKnownTooltipOpen(false);
                    }}
                    className="rounded-sm text-left text-xs text-muted-foreground underline decoration-dotted underline-offset-2 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-foreground"
                  >
                    Likely to remember
                  </button>
                  {knownTooltipOpen && (
                    <div
                      id="known-cards-tooltip"
                      role="tooltip"
                      className="absolute left-0 top-full z-20 mt-1.5 w-52 rounded-md border bg-background px-2.5 py-2 text-xs text-foreground shadow-xs"
                    >
                      Cards in review that should last at least {KNOWN_MIN_STABILITY_DAYS} days,
                      with {Math.round(KNOWN_MIN_RETRIEVABILITY * 100)}% or higher estimated recall.
                    </div>
                  )}
                </div>
              </div>

              <div className="border-b p-4 sm:border-r sm:border-b-0 sm:p-5">
                <dt className="text-xs text-muted-foreground">Current streak</dt>
                <dd className="mt-1.5 text-2xl leading-none font-light tabular-nums">
                  {formatStreak(overview.streak)}
                </dd>
              </div>

              <div className="border-r p-4 sm:p-5">
                <dt className="text-xs text-muted-foreground">Level</dt>
                <dd className="mt-1.5 text-2xl leading-none font-light tabular-nums">
                  {overview.level}
                </dd>
                <p className="mt-2 text-xs text-muted-foreground tabular-nums">
                  {formatLevelHint(overview.level, overview.knownCount)}
                </p>
              </div>

              <div className="p-4 sm:p-5">
                <dt className="text-xs text-muted-foreground">Trip readiness</dt>
                <dd className="mt-1.5 text-2xl leading-none font-light tabular-nums">
                  {overview.tripReadiness.percent}%
                </dd>
                <p className="mt-2 text-xs text-muted-foreground">Across 8 travel-scenario units</p>
              </div>
            </dl>

            <Card className="mt-6">
              <CardContent className="p-4 sm:p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-sm font-medium">30-day review forecast</h2>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {activeDay
                      ? `${activeDay.label}: ${activeDay.count} ${
                          activeDay.count === 1 ? 'review' : 'reviews'
                        }`
                      : `${totalScheduled} scheduled`}
                  </span>
                </div>

                {totalScheduled === 0 ? (
                  <div className="mt-4 flex flex-col items-start gap-4">
                    <p className="text-sm text-muted-foreground">
                      Nothing scheduled in the next 30 days.
                    </p>
                    <Link
                      to="/app/session"
                      className={buttonVariants({ size: 'default', className: 'min-h-10 px-4' })}
                    >
                      Start a session
                    </Link>
                  </div>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <div className="min-w-[300px] px-1 pt-2">
                      <div
                        role="group"
                        aria-label={`Bar chart of scheduled reviews over the next 30 days. ${totalScheduled} total, peaking at ${maxForecast} in a single day. Use left and right arrow keys to move between days.`}
                        className="flex h-40 items-end gap-0.5 border-b border-border/80 sm:gap-1"
                      >
                        {forecast.map((day) => {
                          const heightPct =
                            maxForecast > 0
                              ? Math.max(day.count > 0 ? 6 : 0, (day.count / maxForecast) * 100)
                              : 0;
                          const isSelected = selectedDay === day.dayOffset;
                          const isFocusable = focusedDay === day.dayOffset;
                          return (
                            <button
                              key={day.dayOffset}
                              ref={(el) => {
                                barRefs.current[day.dayOffset] = el;
                              }}
                              type="button"
                              tabIndex={isFocusable ? 0 : -1}
                              aria-label={`${day.label}: ${day.count} ${
                                day.count === 1 ? 'review' : 'reviews'
                              }`}
                              aria-pressed={isSelected}
                              onMouseEnter={() => setSelectedDay(day.dayOffset)}
                              onMouseLeave={() => setSelectedDay(null)}
                              onFocus={() => {
                                setFocusedDay(day.dayOffset);
                                setSelectedDay(day.dayOffset);
                              }}
                              onBlur={() => setSelectedDay(null)}
                              onKeyDown={(e) => {
                                if (e.key === 'ArrowRight') {
                                  e.preventDefault();
                                  moveFocus(day.dayOffset + 1);
                                } else if (e.key === 'ArrowLeft') {
                                  e.preventDefault();
                                  moveFocus(day.dayOffset - 1);
                                } else if (e.key === 'Home') {
                                  e.preventDefault();
                                  moveFocus(0);
                                } else if (e.key === 'End') {
                                  e.preventDefault();
                                  moveFocus(forecast.length - 1);
                                }
                              }}
                              onClick={() => {
                                setFocusedDay(day.dayOffset);
                                setSelectedDay((prev) =>
                                  prev === day.dayOffset ? null : day.dayOffset
                                );
                              }}
                              className="group relative flex h-full flex-1 flex-col items-center justify-end rounded-t-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground"
                            >
                              {day.count > 0 && (
                                <span
                                  aria-hidden="true"
                                  className="mb-1 hidden text-[10px] leading-none text-muted-foreground tabular-nums sm:block"
                                >
                                  {day.count}
                                </span>
                              )}
                              <div
                                className={`w-full rounded-t-sm transition-colors ${
                                  day.count === 0
                                    ? 'h-0'
                                    : isSelected
                                      ? 'bg-foreground'
                                      : 'bg-foreground/80 group-hover:bg-foreground'
                                }`}
                                style={day.count > 0 ? { height: `${heightPct}%` } : undefined}
                              />
                            </button>
                          );
                        })}
                      </div>

                      <div
                        aria-hidden="true"
                        className="flex justify-between text-[11px] text-muted-foreground tabular-nums"
                      >
                        {WEEKLY_TICK_OFFSETS.map((offset) => (
                          <div key={offset} className="flex flex-col items-center gap-1">
                            <span className="h-1.5 w-px bg-border" />
                            <span>{forecast[offset]?.label}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <table className="sr-only">
                      <caption>Scheduled reviews for the next 30 days</caption>
                      <thead>
                        <tr>
                          <th scope="col">Date</th>
                          <th scope="col">Reviews</th>
                        </tr>
                      </thead>
                      <tbody>
                        {forecast.map((day) => (
                          <tr key={day.dayOffset}>
                            <td>{day.label}</td>
                            <td>{day.count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </main>
    </div>
  );
}

function StatsSkeleton() {
  const bar = 'rounded-sm bg-muted motion-safe:animate-pulse';
  return (
    <div role="status" aria-busy="true" className="mt-8">
      <span className="sr-only">Loading stats</span>
      <div
        aria-hidden="true"
        className="grid grid-cols-2 overflow-hidden rounded-xl border sm:grid-cols-4"
      >
        {[0, 1, 2, 3].map((n) => (
          <div
            key={n}
            className={`p-4 sm:p-5 ${n < 2 ? 'border-b sm:border-b-0' : ''} ${
              n % 2 === 0 ? 'border-r' : n === 1 ? 'sm:border-r' : ''
            }`}
          >
            <div className={`${bar} h-3 w-20`} />
            <div className={`${bar} mt-2 h-7 w-12`} />
          </div>
        ))}
      </div>
      <Card aria-hidden="true" className="mt-6">
        <CardContent className="p-4 sm:p-5">
          <div className={`${bar} h-4 w-40`} />
          <div className={`${bar} mt-4 h-40 w-full`} />
        </CardContent>
      </Card>
    </div>
  );
}
