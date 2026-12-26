import { MS_PER_DAY } from './constants.js';

export type ForecastDay = {
  dayOffset: number;
  label: string;
  count: number;
};

export type ForecastCardInput = {
  state: string;
  due: string;
};

export function buildReviewForecast(
  userCards: readonly ForecastCardInput[],
  now: Date,
  days = 30
): ForecastDay[] {
  const startOfToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const counts = Array.from({ length: days }, () => 0);

  for (const card of userCards) {
    if (card.state === 'New') continue;
    const dueMs = Date.parse(card.due);
    if (Number.isNaN(dueMs)) continue;
    const diffDays = Math.floor((dueMs - startOfToday) / MS_PER_DAY);
    if (diffDays <= 0) {
      counts[0] = (counts[0] ?? 0) + 1;
    } else if (diffDays < days) {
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
