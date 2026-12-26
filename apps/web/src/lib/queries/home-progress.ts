import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useQuery } from '@tanstack/react-query';
import { createScheduler, DEFAULT_RETENTION } from '@hanji/core';
import { buildHomeProgress, type HomeProgressOverview } from '@/lib/home-progress';
import { toCardState } from '@/lib/session/start-session';
import { useStore } from '@/lib/store/store-context';
import { useTick } from '@/lib/useTick';
import { useCurrentUser } from './auth';
import { useCachedProgress } from './progress';
import { useStudyData } from './study-data';

export type HomeProgressState =
  { status: 'pending' } | { status: 'ready'; overview: HomeProgressOverview };

export function useHomeProgress(): HomeProgressState {
  const store = useStore();
  const study = useStudyData();
  const cached = useCachedProgress();
  const { data: user } = useCurrentUser();
  const retention = user?.settings?.retention ?? DEFAULT_RETENTION;
  const tick = useTick(60_000);

  const cardUnitIds = useLiveQuery(() => store.readCardUnitIds(), [store]);
  const scheduler = useQuery({
    queryKey: ['progressScheduler', retention],
    queryFn: () => createScheduler(retention),
    staleTime: Infinity,
    networkMode: 'always',
  });

  const content = study.status === 'ready' ? study.content : undefined;
  const userCards = study.status === 'ready' ? study.userCards : undefined;

  const overview = useMemo(() => {
    if (!content || !userCards || !cardUnitIds || !scheduler.data || !cached.loaded) {
      return null;
    }
    return buildHomeProgress({
      now: new Date(),
      units: content.units,
      cards: content.cards,
      cardUnitIds,
      userCards: userCards.map(toCardState),
      scheduler: scheduler.data,
      cachedProgress: cached.progress,
    });
  }, [content, userCards, cardUnitIds, scheduler.data, cached.loaded, cached.progress, tick]);

  if (!overview) return { status: 'pending' };
  return { status: 'ready', overview };
}
