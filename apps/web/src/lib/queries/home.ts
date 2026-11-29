import { useMemo } from 'react';
import { DEFAULT_NEW_PER_DAY } from '@hanji/core';
import { summarizeHome, type HomeSummary } from '@/lib/home-summary';
import { useTick } from '@/lib/useTick';
import { useCardStates } from './card-states';
import { useContent } from './content';

export type HomeData =
  | { status: 'pending' }
  | { status: 'error'; message: string; retry: () => void }
  | { status: 'success'; summary: HomeSummary };

function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/**
 * Everything Home needs. Counts come from core's session builder; this hook
 * only loads the inputs and recomputes once a minute so "due" stays current.
 */
export function useHomeData(): HomeData {
  const content = useContent();
  const cardStates = useCardStates();
  const tick = useTick(60_000);

  const contentData = content.data;
  const cardStatesData = cardStates.data;

  const summary = useMemo(() => {
    if (!contentData || !cardStatesData) return null;
    return summarizeHome({
      now: new Date(),
      tz: deviceTimeZone(),
      content: contentData.cards,
      userCards: Object.values(cardStatesData.byCardId),
      // A constant until Phase 4 adds the Settings screen.
      newPerDay: DEFAULT_NEW_PER_DAY,
    });
  }, [contentData, cardStatesData, tick]);

  // Stale data beats an error screen: a failed background refetch keeps the last good view.
  if (summary) return { status: 'success', summary };

  if (content.isError || cardStates.isError) {
    const error = content.error ?? cardStates.error;
    return {
      status: 'error',
      message: error instanceof Error ? error.message : 'Something went wrong.',
      retry: () => {
        if (content.isError) void content.refetch();
        if (cardStates.isError) void cardStates.refetch();
      },
    };
  }

  return { status: 'pending' };
}
