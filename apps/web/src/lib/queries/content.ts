import { useLiveQuery } from 'dexie-react-hooks';
import type { CardDto, UnitDto } from '@hanji/schemas';
import { NetworkError } from '@/lib/api/errors';
import { useStoreContext } from '@/lib/store/store-context';
import type { ContentSnapshot } from '@/lib/store';

export type ContentMap = {
  version: string;
  units: UnitDto[];
  /** Ordered by unit position, then card position. */
  cards: CardDto[];
  cardsById: Record<string, CardDto>;
};

export function toContentMap({ version, units, cards }: ContentSnapshot): ContentMap {
  return { version, units, cards, cardsById: Object.fromEntries(cards.map((c) => [c.id, c])) };
}

export type ContentQuery = {
  data: ContentMap | undefined;
  isError: boolean;
  error: Error | null;
  refetch: () => void;
};

export function useContent(): ContentQuery {
  const { store, contentSync } = useStoreContext();

  // `undefined` means still reading; `{ content: null }` means there is no local copy.
  const local = useLiveQuery(async () => {
    const snapshot = await store.readContent();
    return { content: snapshot ? toContentMap(snapshot) : null };
  }, [store]);

  const refetch = contentSync.retry;
  if (!local) return { data: undefined, isError: false, error: null, refetch };
  if (local.content) return { data: local.content, isError: false, error: null, refetch }; // stale beats an error

  if (contentSync.status === 'failed' && contentSync.error) {
    const error =
      contentSync.error instanceof NetworkError
        ? new Error('Connect once to download your lessons.')
        : contentSync.error;
    return { data: undefined, isError: true, error, refetch };
  }
  return { data: undefined, isError: false, error: null, refetch };
}
