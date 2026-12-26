import { type ReviewEventIn } from '@hanji/schemas';
import { dedupeAndSort } from '../fsrs/replay.js';
import { localDay } from '../time/local-day.js';
import { MS_PER_DAY, STREAK_MIN_REVIEWS_PER_DAY } from './constants.js';

export type StreakSnapshot = {
  current: number;
  longest: number;
  todayReviews: number;
  lastStreakDay: string | null;
  streakDays: string[];
};

function parseCalendarDayUtc(day: string): number {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
}

function dayDiff(a: string, b: string): number {
  return Math.round((parseCalendarDayUtc(b) - parseCalendarDayUtc(a)) / MS_PER_DAY);
}

function shiftCalendarDay(day: string, deltaDays: number): string {
  return new Date(parseCalendarDayUtc(day) + deltaDays * MS_PER_DAY).toISOString().slice(0, 10);
}

/**
 * Computes current and longest daily streaks from review events.
 *
 * - Deduplicates by event ID (via `dedupeAndSort`) so replayed events never inflate counts.
 * - Attributes each review to the `localDay` in the `tz` recorded **on that event**,
 *   preserving streak continuity across time-zone changes.
 * - A day qualifies as a streak day when it has at least `minReviewsPerDay` reviews
 *   (default 10).
 * - If today is not yet a streak day, the current streak stays alive through yesterday.
 */
export function computeStreak(
  events: readonly ReviewEventIn[],
  now: Date,
  currentTz: string,
  minReviewsPerDay: number = STREAK_MIN_REVIEWS_PER_DAY
): StreakSnapshot {
  const deduped = dedupeAndSort(events);
  const countsByDay = new Map<string, number>();

  for (const event of deduped) {
    const day = localDay(new Date(event.reviewedAt), event.tz);
    countsByDay.set(day, (countsByDay.get(day) ?? 0) + 1);
  }

  const today = localDay(now, currentTz);
  const todayReviews = countsByDay.get(today) ?? 0;

  const streakDays = [...countsByDay.entries()]
    .filter(([, count]) => count >= minReviewsPerDay)
    .map(([day]) => day)
    .sort();

  if (streakDays.length === 0) {
    return {
      current: 0,
      longest: 0,
      todayReviews,
      lastStreakDay: null,
      streakDays: [],
    };
  }

  let longest = 1;
  let run = 1;
  for (let i = 1; i < streakDays.length; i += 1) {
    if (dayDiff(streakDays[i - 1]!, streakDays[i]!) === 1) {
      run += 1;
      if (run > longest) longest = run;
    } else {
      run = 1;
    }
  }

  const streakDaySet = new Set(streakDays);
  const yesterday = shiftCalendarDay(today, -1);
  const anchor = streakDaySet.has(today) ? today : streakDaySet.has(yesterday) ? yesterday : null;

  let current = 0;
  if (anchor !== null) {
    let cursor = anchor;
    while (streakDaySet.has(cursor)) {
      current += 1;
      cursor = shiftCalendarDay(cursor, -1);
    }
  }

  return {
    current,
    longest,
    todayReviews,
    lastStreakDay: streakDays[streakDays.length - 1]!,
    streakDays,
  };
}
