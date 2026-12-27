import { MAX_OVERDUE_CARDS } from '@hanji/core';
import type { HomeSummary } from '@/lib/home-summary';

/** One plain sentence on why the session looks the way it does. Null when nothing needs saying. */
export function startNote(summary: HomeSummary): string | null {
  if (summary.canStart) {
    if (summary.notice === 'backlog') {
      return `More than ${MAX_OVERDUE_CARDS} reviews are overdue, so new cards are paused until you catch up.`;
    }
    if (summary.notice === 'cap') {
      return `You've reached today's limit of ${summary.newPerDay} new ${summary.newPerDay === 1 ? 'card' : 'cards'}. This session has reviews only.`;
    }
    return null;
  }

  switch (summary.emptyReason) {
    case 'no-content':
      return 'No lessons are loaded yet. Run pnpm db:seed to load the starter set.';
    case 'cap':
      return `You've reached today's limit of ${summary.newPerDay} new ${summary.newPerDay === 1 ? 'card' : 'cards'} and nothing is due. Come back tomorrow.`;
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
