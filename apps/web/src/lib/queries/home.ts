import { useMemo } from 'react';
import { DEFAULT_NEW_PER_DAY } from '@hanji/core';
import { summarizeHome, type HomeSummary } from '@/lib/home-summary';
import { toCardState } from '@/lib/session/start-session';
import { useTick } from '@/lib/useTick';
import { useStudyData } from './study-data';

export type HomeData =
  | { status: 'pending' }
  | { status: 'error'; message: string; retry: () => void }
  | { status: 'success'; summary: HomeSummary };

export function useHomeData(): HomeData {
  const data = useStudyData();
  const tick = useTick(60_000);
  const content = data.status === 'ready' ? data.content : undefined;
  const userCards = data.status === 'ready' ? data.userCards : undefined;

  const summary = useMemo(() => {
    if (!content || !userCards) return null;
    return summarizeHome({
      now: new Date(),
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      content: content.cards,
      userCards: userCards.map(toCardState),
      // A constant until Phase 4 adds the Settings screen.
      newPerDay: DEFAULT_NEW_PER_DAY,
    });
  }, [content, userCards, tick]);

  if (summary) return { status: 'success', summary };
  return data.status === 'error' ? data : { status: 'pending' };
}
